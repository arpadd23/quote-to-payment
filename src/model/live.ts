// A Model built on a transport and the prompts. Whatever comes back is checked like any
// outside input and rejected by throwing, so the engine's own fallbacks take over: an
// unclear Reading raised to the Approver, or the standard Wording as a Proposal.

import { READING_SCHEMA, REPLY_KINDS, WORDING_SCHEMA, readingPrompt, wordingPrompt } from './prompts';
import type { Transport, TransportCall } from './transport';
import { AnswerError } from './transport';
import type { Effort, Model, Reading, ReadingInputLike, Usage, Wording, WordingProblem, WordingRequest } from './types';

export interface LiveOptions {
  readingModel: string;
  wordingModel: string;
  effort: Effort;
  /** Room for adaptive thinking as well as the answer. Default 16000, the claude-api skill's non-streaming default. */
  maxTokens?: number;
}

/**
 * The claude-api skill says to use claude-opus-5-5 unless the Owner names another model,
 * and never to downgrade for cost on the Owner's behalf. `--model` overrides both.
 */
export const DEFAULT_LIVE_OPTIONS: LiveOptions = {
  readingModel: 'claude-opus-5-5',
  wordingModel: 'claude-opus-5-5',
  effort: 'medium',
};

export interface Answer<T> {
  value: T;
  usage: Usage;
  model: string;
}

export function validateReading(value: unknown): Reading {
  if (typeof value !== 'object' || value === null) throw new Error('The Reading is not an object');
  const { kind, asks } = value as Record<string, unknown>;
  if (typeof kind !== 'string' || !(REPLY_KINDS as readonly string[]).includes(kind)) {
    throw new Error(`The Reading has an unknown kind: ${String(kind).slice(0, 40)}`);
  }
  if (typeof asks !== 'string') throw new Error('The Reading has no asks sentence');
  return { kind: kind as Reading['kind'], asks };
}

export function validateWording(value: unknown): Wording {
  if (typeof value !== 'object' || value === null) throw new Error('The Wording is not an object');
  const { subject, body } = value as Record<string, unknown>;
  if (typeof subject !== 'string' || typeof body !== 'string') throw new Error('The Wording needs a subject and a body as text');
  return { subject, body };
}

/** A shape failure still cost tokens; it is reported as an AnswerError so the run can count them. */
function checked<T>(answer: { value: unknown; usage: Usage; model: string }, validate: (value: unknown) => T): Answer<T> {
  try {
    return { value: validate(answer.value), usage: answer.usage, model: answer.model };
  } catch (error) {
    throw new AnswerError(error instanceof Error ? error.message : String(error), answer.usage, answer.model);
  }
}

/** The call a Reading sends. */
export function readingCall(options: LiveOptions, input: ReadingInputLike): TransportCall {
  const prompt = readingPrompt(input);
  return {
    model: options.readingModel,
    system: prompt.system,
    user: prompt.user,
    schema: READING_SCHEMA,
    effort: options.effort,
    maxTokens: options.maxTokens ?? 16000,
  };
}

/** The call a Wording sends; with `rejected`, its second attempt. */
export function wordingCall(options: LiveOptions, request: WordingRequest, rejected?: WordingProblem): TransportCall {
  const prompt = wordingPrompt(request, rejected);
  return {
    model: options.wordingModel,
    system: prompt.system,
    user: prompt.user,
    schema: WORDING_SCHEMA,
    effort: options.effort,
    maxTokens: options.maxTokens ?? 16000,
  };
}

export async function askReading(transport: Transport, options: LiveOptions, input: ReadingInputLike): Promise<Answer<Reading>> {
  return checked(await transport.send(readingCall(options, input)), validateReading);
}

export async function askWording(
  transport: Transport,
  options: LiveOptions,
  request: WordingRequest,
  rejected?: WordingProblem,
): Promise<Answer<Wording>> {
  return checked(await transport.send(wordingCall(options, request, rejected)), validateWording);
}

/** A live Model: one model call per Reading and per Wording, no retry beyond the transport's. */
export function liveModel(transport: Transport, options: LiveOptions = DEFAULT_LIVE_OPTIONS): Model {
  return {
    read: async (input) => (await askReading(transport, options, input)).value,
    word: async (request) => (await askWording(transport, options, request)).value,
  };
}
