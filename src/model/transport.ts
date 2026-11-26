// How a prompt reaches a model and an answer comes back. One small interface with three
// implementations: the Messages API over fetch (here), the Claude Code command line
// (cli-transport.ts, for the run script only) and a scripted fake for tests.
//
// This file has no Node-only import: fetch, Response and AbortController are web APIs. The
// key is passed in by the caller, who reads it from the environment; it is sent in one
// header and scrubbed from every error message and log line this file makes.

import type { SpendingCap } from './budget';
import type { JsonSchema } from './prompts';
import type { Effort, Usage } from './types';

export interface TransportCall {
  model: string;
  system: string;
  user: string;
  schema: JsonSchema;
  effort: Effort;
  maxTokens: number;
}

export interface TransportAnswer {
  /** The model's answer, parsed from JSON. Not validated: that is the caller's job. */
  value: unknown;
  usage: Usage;
  /** The model that produced the answer; a server-side fallback can make it differ from the one asked. */
  model: string;
}

export interface Transport {
  readonly name: 'api' | 'cli' | 'fake';
  send(call: TransportCall): Promise<TransportAnswer>;
}

/** The model answered and was billed, but the answer cannot be used (refused, cut off, not JSON). */
export class AnswerError extends Error {
  constructor(
    message: string,
    readonly usage: Usage,
    readonly model: string,
  ) {
    super(message);
    this.name = 'AnswerError';
  }
}

/** The call did not produce an answer: a network failure, a timeout, or an API error status. */
export class TransportError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'TransportError';
  }
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface ApiTransportOptions {
  apiKey: string;
  fetch?: FetchLike;
  baseUrl?: string;
  /** Retries after the first attempt, for rate limits, overloads, server errors, network errors and timeouts. Default 4. */
  maxRetries?: number;
  /** Per attempt. Default 120 seconds. */
  timeoutMs?: number;
  /** Server-side refusal fallback (`fallbacks: "default"`) for the models that have one (usesServerFallback). Default true. */
  fallbacks?: boolean;
  /** Checked before every attempt, retries included: an attempt the cap refuses is not sent. */
  cap?: SpendingCap;
  sleep?: (ms: number) => Promise<void>;
  /** Jitter source, 0 to 1. */
  random?: () => number;
  log?: (line: string) => void;
}

const API_VERSION = '2026-10-21';
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';
const RETRY_STATUSES = new Set([429, 500, 502, 503, 504, 529]);
const BASE_BACKOFF_MS = 1000;
const MAX_BACKOFF_MS = 30_000;
const MAX_RETRY_AFTER_MS = 60_000;

/**
 * The models a request carries the server-side fallback for. The claude-api skill, SKILL.md,
 * section "Claude Fable 5.2", bullet on `refusal`: "When you write `claude-fable-5-2`,
 * `claude-fable-5-1`, `claude-opus-5-5`, `claude-opus-5`, or `claude-sonnet-5-5` code, include
 * the server-side `fallbacks` parameter by default (for `claude-sonnet-5-5`, prefer the
 * `"default"` form ...)"; it is not available on Bedrock, Vertex AI or Foundry, nor on the
 * Batches API, none of which this transport uses. And shared/model-migration.md, "Migrating to
 * Claude Haiku 5.5" -> "Safeguards - refusals are new, and there is no server-side fallback":
 * "There is no server-side fallback for Claude Haiku 5.5 - don't add the `fallbacks` parameter
 * to its requests: with `fallbacks: "default"` a declined request stays declined, and a list of
 * fallback models returns a 400." So every other model gets neither the field nor the beta.
 */
const SERVER_FALLBACK_MODELS: ReadonlySet<string> = new Set(['claude-fable-5-2', 'claude-fable-5-1', 'claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5']);

export function usesServerFallback(model: string): boolean {
  return SERVER_FALLBACK_MODELS.has(model);
}

export function apiTransport(options: ApiTransportOptions): Transport {
  const key = options.apiKey;
  if (key.trim() === '') throw new Error('ANTHROPIC_API_KEY is empty: the Messages API transport needs a key.');
  const fetchImpl: FetchLike = options.fetch ?? ((url, init) => fetch(url, init));
  const url = `${options.baseUrl ?? 'https://api.anthropic.com'}/v1/messages`;
  const maxRetries = options.maxRetries ?? 4;
  const timeoutMs = options.timeoutMs ?? 120_000;
  const fallbacks = options.fallbacks ?? true;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const random = options.random ?? Math.random;
  const scrub = (text: string) => text.split(key).join('[redacted]');
  const log = (line: string) => options.log?.(scrub(line));

  async function attempt(call: TransportCall): Promise<{ status: number; headers: Headers; body: unknown }> {
    const fallback = fallbacks && usesServerFallback(call.model);
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'x-api-key': key,
      'anthropic-version': API_VERSION,
      ...(fallback ? { 'anthropic-beta': FALLBACK_BETA } : {}),
    };
    const body = {
      model: call.model,
      max_tokens: call.maxTokens,
      // The system prompt is the stable prefix; marking it lets every later call of the same job read it from cache.
      system: [{ type: 'text', text: call.system, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: call.user }],
      // Thinking is left out on purpose: on Opus 5.5 and Haiku 5.5 it is adaptive by default, and
      // effort is the control. No sampling parameters (a 400 on API version 2026-10-21) and no
      // prefill: the request ends with the user turn.
      output_config: { effort: call.effort, format: { type: 'json_schema', schema: call.schema } },
      ...(fallback ? { fallbacks: 'default' } : {}),
    };
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = () => new TransportError(`The Messages API call timed out after ${timeoutMs} ms`);
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(timedOut());
        controller.abort();
      }, timeoutMs);
    });
    // Only one of the racers wins; the loser's rejection must not surface as unhandled.
    timeout.catch(() => undefined);
    try {
      const response = await Promise.race([
        fetchImpl(url, { method: 'POST', headers: { ...headers }, body: JSON.stringify(body), signal: controller.signal }),
        timeout,
      ]);
      const text = await Promise.race([response.text(), timeout]);
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = undefined;
      }
      return { status: response.status, headers: response.headers, body: parsed };
    } catch (error) {
      if (error instanceof TransportError) throw error;
      if (controller.signal.aborted) throw timedOut();
      // A new error with a scrubbed message and no `cause`: the original may quote the request.
      throw new TransportError(`The Messages API could not be reached: ${scrub(errorText(error))}`);
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    name: 'api',
    async send(call) {
      for (let retry = 0; ; retry++) {
        // Throws SpendingCapReached, and so sends nothing, when the cap has no room for this attempt.
        const reservation = options.cap?.reserve(call);
        let outcome: { status: number; headers: Headers; body: unknown } | undefined;
        let failure: TransportError | undefined;
        try {
          outcome = await attempt(call);
        } catch (error) {
          failure = error instanceof TransportError ? error : new TransportError(scrub(errorText(error)));
        }

        if (outcome !== undefined && outcome.status >= 200 && outcome.status < 300) {
          if (reservation !== undefined) {
            const billed = billedOf(outcome.body, call.model);
            // A success body that is not JSON tells nothing about what was billed: the whole reservation counts.
            if (billed === undefined) options.cap?.hold(reservation);
            else options.cap?.settle(reservation, billed);
          }
          return answerOf(outcome.body, call.model);
        }
        // An error status is not billed; a network failure or a timeout may have been.
        if (reservation !== undefined) {
          if (outcome === undefined) options.cap?.hold(reservation);
          else options.cap?.release(reservation);
        }

        const retryable = failure !== undefined || (outcome !== undefined && shouldRetry(outcome));
        const message = failure?.message ?? scrub(apiErrorText(outcome));
        if (!retryable || retry >= maxRetries) {
          throw new TransportError(message, outcome?.status);
        }
        const delay = retryDelay(outcome, retry, random);
        log(`${message}; retrying in ${delay} ms (retry ${retry + 1} of ${maxRetries})`);
        await sleep(delay);
      }
    },
  };
}

function shouldRetry(outcome: { status: number; headers: Headers; body: unknown }): boolean {
  if (outcome.headers.get('x-should-retry') === 'false') return false;
  if (!RETRY_STATUSES.has(outcome.status)) return false;
  // A spending cap is a 429 that retrying cannot fix until access resumes.
  return errorField(outcome.body, 'details', 'error_code') !== 'enforced_spend_limit_reached';
}

function retryDelay(outcome: { headers: Headers } | undefined, retry: number, random: () => number): number {
  const after = Number(outcome?.headers.get('retry-after'));
  if (Number.isFinite(after) && after > 0) return Math.min(after * 1000, MAX_RETRY_AFTER_MS);
  const backoff = Math.min(BASE_BACKOFF_MS * 2 ** retry, MAX_BACKOFF_MS);
  return Math.round(backoff * (1 + random() * 0.25));
}

function apiErrorText(outcome: { status: number; body: unknown } | undefined): string {
  if (outcome === undefined) return 'The Messages API gave no answer';
  const type = errorField(outcome.body, 'type');
  const message = errorField(outcome.body, 'message');
  return `The Messages API answered ${outcome.status}${typeof type === 'string' ? ` ${type}` : ''}${typeof message === 'string' ? `: ${message}` : ''}`;
}

function errorField(body: unknown, ...path: string[]): unknown {
  let value: unknown = (body as { error?: unknown } | undefined)?.error;
  for (const step of path) {
    if (typeof value !== 'object' || value === null) return undefined;
    value = (value as Record<string, unknown>)[step];
  }
  return value;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function usageOf(body: Record<string, unknown>): Usage {
  const usage = (body['usage'] ?? {}) as Record<string, unknown>;
  const count = (name: string) => (typeof usage[name] === 'number' ? (usage[name] as number) : 0);
  return {
    inputTokens: count('input_tokens'),
    outputTokens: count('output_tokens'),
    cacheCreationInputTokens: count('cache_creation_input_tokens'),
    cacheReadInputTokens: count('cache_read_input_tokens'),
  };
}

/**
 * What a successful body says was billed: the answering model, the top-level usage, and
 * whether a server-side fallback ran (a `fallback_message` entry in `usage.iterations`, per
 * shared/model-migration.md, refusal section: top-level usage then covers only the last attempt).
 */
function billedOf(raw: unknown, asked: string): { model: string; usage: Usage; fallbackRan: boolean } | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const body = raw as Record<string, unknown>;
  const iterations = ((body['usage'] ?? {}) as Record<string, unknown>)['iterations'];
  const fallbackRan = Array.isArray(iterations) && iterations.some((entry) => (entry as { type?: unknown } | null)?.type === 'fallback_message');
  return { model: typeof body['model'] === 'string' ? body['model'] : asked, usage: usageOf(body), fallbackRan };
}

/** Reads a successful Messages API body. Branches on stop_reason before touching content, as the claude-api skill requires. */
function answerOf(raw: unknown, asked: string): TransportAnswer {
  if (typeof raw !== 'object' || raw === null) throw new TransportError('The Messages API answered with something that is not JSON');
  const body = raw as Record<string, unknown>;
  const usage = usageOf(body);
  const model = typeof body['model'] === 'string' ? body['model'] : asked;
  const stop = body['stop_reason'];
  if (stop === 'refusal') throw new AnswerError('The model declined to answer (stop_reason refusal)', usage, model);
  if (stop === 'max_tokens') throw new AnswerError('The answer was cut off at max_tokens', usage, model);
  const content = Array.isArray(body['content']) ? (body['content'] as unknown[]) : [];
  const text = content
    .filter((block): block is { type: 'text'; text: string } => {
      const candidate = block as { type?: unknown; text?: unknown };
      return candidate.type === 'text' && typeof candidate.text === 'string';
    })
    .map((block) => block.text)
    .join('');
  try {
    return { value: JSON.parse(text), usage, model };
  } catch {
    throw new AnswerError('The answer is not JSON', usage, model);
  }
}

/** Wraps a transport so that at most `limit` calls are in flight at once. */
export function withConcurrency(transport: Transport, limit: number): Transport {
  if (!Number.isInteger(limit) || limit < 1) throw new Error(`The concurrency limit must be a whole number from 1, got ${limit}`);
  let running = 0;
  const waiting: (() => void)[] = [];
  const acquire = async () => {
    if (running >= limit) await new Promise<void>((resolve) => waiting.push(resolve));
    running++;
  };
  const release = () => {
    running--;
    waiting.shift()?.();
  };
  return {
    name: transport.name,
    async send(call) {
      await acquire();
      try {
        return await transport.send(call);
      } finally {
        release();
      }
    },
  };
}

export interface ScriptedTransport extends Transport {
  readonly calls: TransportCall[];
}

/**
 * A fake for tests: the script returns the parsed answer for each call, or an Error to fail
 * it. Every call reports the same small usage, so cost arithmetic has something to add up.
 */
export function scriptedTransport(
  script: (call: TransportCall, index: number) => unknown,
  usage: Usage = { inputTokens: 100, outputTokens: 20, cacheCreationInputTokens: 0, cacheReadInputTokens: 0 },
): ScriptedTransport {
  const calls: TransportCall[] = [];
  return {
    name: 'fake',
    calls,
    async send(call) {
      const index = calls.length;
      calls.push(call);
      const value = await script(call, index);
      if (value instanceof Error) throw value;
      return { value, usage, model: call.model };
    },
  };
}
