import { describe, expect, it } from 'vitest';
import { SpendingCapReached } from './budget';
import type { SpendingCap } from './budget';
import { AnswerError, apiTransport, scriptedTransport, usesServerFallback, withConcurrency } from './transport';
import type { FetchLike, TransportCall } from './transport';

const KEY = 'sk-ant-test-0123456789-secret';

const call: TransportCall = {
  model: 'claude-opus-5-5',
  system: 'SYSTEM TEXT',
  user: 'USER TEXT',
  schema: { type: 'object', properties: { kind: { type: 'string' } }, required: ['kind'], additionalProperties: false },
  effort: 'medium',
  maxTokens: 16000,
};

function okBody(text: string, extra: Record<string, unknown> = {}) {
  return {
    id: 'msg_1',
    type: 'message',
    model: 'claude-opus-5-5',
    stop_reason: 'end_turn',
    content: [
      { type: 'thinking', thinking: '' },
      { type: 'text', text },
    ],
    usage: { input_tokens: 120, output_tokens: 30, cache_creation_input_tokens: 900, cache_read_input_tokens: 0 },
    ...extra,
  };
}

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
}

interface Seen {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

function scriptedFetch(responses: (() => Response | Promise<Response>)[]): { fetch: FetchLike; seen: Seen[] } {
  const seen: Seen[] = [];
  const fetch: FetchLike = async (url, init) => {
    seen.push({ url, headers: { ...(init.headers as Record<string, string>) }, body: JSON.parse(String(init.body)) });
    const next = responses[Math.min(seen.length - 1, responses.length - 1)];
    if (next === undefined) throw new Error('no response scripted');
    return next();
  };
  return { fetch, seen };
}

const noSleep = { sleep: async () => undefined, random: () => 0 };

describe('the Messages API transport', () => {
  it('sends the headers and body the Messages API expects', async () => {
    const { fetch, seen } = scriptedFetch([() => json(200, okBody('{"kind":"accept"}'))]);
    await apiTransport({ apiKey: KEY, fetch, ...noSleep }).send(call);

    expect(seen).toHaveLength(1);
    const [request] = seen;
    expect(request?.url).toBe('https://api.anthropic.com/v1/messages');
    expect(request?.headers).toEqual({
      'content-type': 'application/json',
      'x-api-key': KEY,
      'anthropic-version': '2026-10-21',
      'anthropic-beta': 'server-side-fallback-2026-07-01',
    });
    expect(request?.body).toEqual({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      system: [{ type: 'text', text: 'SYSTEM TEXT', cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: 'USER TEXT' }],
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: call.schema } },
      fallbacks: 'default',
    });
  });

  it('sends a Haiku 5.5 request with no fallbacks field and no fallback beta, which that model does not have', async () => {
    const { fetch, seen } = scriptedFetch([() => json(200, okBody('{"kind":"accept"}', { model: 'claude-haiku-5-5' }))]);
    await apiTransport({ apiKey: KEY, fetch, ...noSleep }).send({ ...call, model: 'claude-haiku-5-5' });
    expect(seen[0]?.headers).toEqual({ 'content-type': 'application/json', 'x-api-key': KEY, 'anthropic-version': '2026-10-21' });
    // No thinking field (adaptive by default), no sampling parameters, no prefill: one user turn.
    expect(seen[0]?.body).toEqual({
      model: 'claude-haiku-5-5',
      max_tokens: 16000,
      system: [{ type: 'text', text: 'SYSTEM TEXT', cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: 'USER TEXT' }],
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: call.schema } },
    });
  });

  it('decides the fallback per call, so one transport serves Opus 5.5 with it and Haiku 5.5 without', async () => {
    const { fetch, seen } = scriptedFetch([() => json(200, okBody('{"kind":"accept"}'))]);
    const transport = apiTransport({ apiKey: KEY, fetch, ...noSleep });
    await transport.send({ ...call, model: 'claude-haiku-5-5' });
    await transport.send(call);
    expect(seen.map((request) => [request.headers['anthropic-beta'], request.body['fallbacks']])).toEqual([
      [undefined, undefined],
      ['server-side-fallback-2026-07-01', 'default'],
    ]);
  });

  it('names the models a server-side fallback is sent for', () => {
    for (const model of ['claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5', 'claude-fable-5-2', 'claude-fable-5-1']) expect(usesServerFallback(model), model).toBe(true);
    for (const model of ['claude-haiku-5-5', 'claude-haiku-4-5', 'claude-opus-4-8', 'claude-sonnet-5']) expect(usesServerFallback(model), model).toBe(false);
  });

  it('leaves the fallback out when asked to', async () => {
    const { fetch, seen } = scriptedFetch([() => json(200, okBody('{"kind":"accept"}'))]);
    await apiTransport({ apiKey: KEY, fetch, fallbacks: false, ...noSleep }).send(call);
    expect(seen[0]?.headers['anthropic-beta']).toBeUndefined();
    expect(seen[0]?.body['fallbacks']).toBeUndefined();
  });

  it('returns the parsed answer, the token usage and the model that answered', async () => {
    const { fetch } = scriptedFetch([() => json(200, okBody('{"kind":"accept"}', { model: 'claude-opus-5' }))]);
    const answer = await apiTransport({ apiKey: KEY, fetch, ...noSleep }).send(call);
    expect(answer).toEqual({
      value: { kind: 'accept' },
      model: 'claude-opus-5',
      usage: { inputTokens: 120, outputTokens: 30, cacheCreationInputTokens: 900, cacheReadInputTokens: 0 },
    });
  });

  it('retries a rate limit after the delay the API asks for', async () => {
    const slept: number[] = [];
    const { fetch, seen } = scriptedFetch([
      () => json(429, { type: 'error', error: { type: 'rate_limit_error', message: 'slow down' } }, { 'retry-after': '7' }),
      () => json(200, okBody('{"kind":"decline"}')),
    ]);
    const answer = await apiTransport({ apiKey: KEY, fetch, sleep: async (ms) => void slept.push(ms), random: () => 0 }).send(call);
    expect(seen).toHaveLength(2);
    expect(slept).toEqual([7000]);
    expect(answer.value).toEqual({ kind: 'decline' });
  });

  it('retries an overload with growing backoff and stops after the limit', async () => {
    const slept: number[] = [];
    const { fetch, seen } = scriptedFetch([() => json(529, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } })]);
    const transport = apiTransport({ apiKey: KEY, fetch, maxRetries: 3, sleep: async (ms) => void slept.push(ms), random: () => 0 });
    await expect(transport.send(call)).rejects.toThrow(/529 overloaded_error/);
    expect(seen).toHaveLength(4);
    expect(slept).toEqual([1000, 2000, 4000]);
  });

  it('does not retry a request the API calls invalid, nor a spending cap', async () => {
    const bad = scriptedFetch([() => json(400, { type: 'error', error: { type: 'invalid_request_error', message: 'bad schema' } })]);
    await expect(apiTransport({ apiKey: KEY, fetch: bad.fetch, ...noSleep }).send(call)).rejects.toThrow(/400 invalid_request_error: bad schema/);
    expect(bad.seen).toHaveLength(1);

    const cap = scriptedFetch([
      () => json(429, { type: 'error', error: { type: 'rate_limit_error', message: 'cap', details: { error_code: 'enforced_spend_limit_reached' } } }),
    ]);
    await expect(apiTransport({ apiKey: KEY, fetch: cap.fetch, ...noSleep }).send(call)).rejects.toThrow(/429/);
    expect(cap.seen).toHaveLength(1);
  });

  it('gives up on a call that takes longer than the timeout', async () => {
    const fetch: FetchLike = (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      });
    const transport = apiTransport({ apiKey: KEY, fetch, timeoutMs: 20, maxRetries: 0, ...noSleep });
    await expect(transport.send(call)).rejects.toThrow(/timed out after 20 ms/);
  });

  it('honours the timeout even when fetch ignores the abort signal', async () => {
    const fetch: FetchLike = () => new Promise(() => undefined);
    const transport = apiTransport({ apiKey: KEY, fetch, timeoutMs: 20, maxRetries: 1, ...noSleep });
    await expect(transport.send(call)).rejects.toThrow(/timed out/);
  });

  it('never puts the key in a thrown error or a log line', async () => {
    const logged: string[] = [];
    const echoing = scriptedFetch([
      () => json(503, { type: 'error', error: { type: 'api_error', message: `upstream saw ${KEY}` } }),
      () => {
        throw new Error(`connection reset while sending x-api-key: ${KEY}`);
      },
      () => json(401, { type: 'error', error: { type: 'authentication_error', message: `invalid x-api-key ${KEY}` } }),
    ]);
    const transport = apiTransport({ apiKey: KEY, fetch: echoing.fetch, maxRetries: 2, log: (line) => logged.push(line), ...noSleep });
    const error = await transport.send(call).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(Error);
    const message = (error as Error).message + String((error as Error).stack);
    expect(message).toMatch(/401 authentication_error/);
    expect(message).not.toContain(KEY);
    expect(logged.length).toBeGreaterThan(0);
    for (const line of logged) expect(line).not.toContain(KEY);
  });

  it('treats a refusal, a cut-off answer and text that is not JSON as an unusable answer, with its usage', async () => {
    for (const body of [
      okBody('', { stop_reason: 'refusal', content: [] }),
      okBody('{"kind":"acc', { stop_reason: 'max_tokens' }),
      okBody('I think it is an accept.'),
    ]) {
      const { fetch } = scriptedFetch([() => json(200, body)]);
      const error = await apiTransport({ apiKey: KEY, fetch, ...noSleep }).send(call).catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(AnswerError);
      expect((error as AnswerError).usage.inputTokens).toBe(120);
    }
  });

  it('refuses to start without a key', () => {
    expect(() => apiTransport({ apiKey: '' })).toThrow(/ANTHROPIC_API_KEY/);
  });
});

/** A cap that records what the transport tells it. */
function recordingCap(allow: number) {
  const events: string[] = [];
  let reserved = 0;
  const cap: SpendingCap = {
    reserve: (sent) => {
      if (reserved >= allow) {
        events.push('refused');
        throw new SpendingCapReached('Not sent: cap');
      }
      reserved++;
      events.push(`reserve ${sent.model}`);
      return { model: sent.model, usd: 1 };
    },
    settle: (_reservation, answered) => void events.push(`settle ${answered.model} ${answered.usage.outputTokens}${answered.fallbackRan === true ? ' fallback' : ''}`),
    release: () => void events.push('release'),
    hold: () => void events.push('hold'),
    state: () => ({ capUsd: 0, spentUsd: 0, inFlightUsd: 0, unitemisedUsd: 0, sent: reserved }),
  };
  return { cap, events };
}

describe('the Messages API transport behind a spending cap', () => {
  it('reserves before every attempt, frees an attempt the API rejected, and settles from the answer', async () => {
    const { cap, events } = recordingCap(5);
    const { fetch, seen } = scriptedFetch([
      () => json(529, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }),
      () => json(200, okBody('{"kind":"accept"}', { model: 'claude-opus-5' })),
    ]);
    await apiTransport({ apiKey: KEY, fetch, cap, ...noSleep }).send(call);
    expect(seen).toHaveLength(2);
    expect(events).toEqual(['reserve claude-opus-5-5', 'release', 'reserve claude-opus-5-5', 'settle claude-opus-5 30']);
  });

  it('sends nothing when the cap refuses, not even a retry', async () => {
    const { cap, events } = recordingCap(1);
    const { fetch, seen } = scriptedFetch([() => json(503, { type: 'error', error: { type: 'api_error', message: 'down' } })]);
    await expect(apiTransport({ apiKey: KEY, fetch, cap, ...noSleep }).send(call)).rejects.toThrow(SpendingCapReached);
    expect(seen).toHaveLength(1);
    expect(events).toEqual(['reserve claude-opus-5-5', 'release', 'refused']);
  });

  it('sends nothing at all when the cap refuses the first attempt', async () => {
    const { cap } = recordingCap(0);
    const { fetch, seen } = scriptedFetch([() => json(200, okBody('{"kind":"accept"}'))]);
    await expect(apiTransport({ apiKey: KEY, fetch, cap, ...noSleep }).send(call)).rejects.toThrow(SpendingCapReached);
    expect(seen).toHaveLength(0);
  });

  it('holds the reservation of an attempt whose outcome is unknown', async () => {
    const { cap, events } = recordingCap(5);
    const fetch: FetchLike = () => new Promise(() => undefined);
    await expect(apiTransport({ apiKey: KEY, fetch, cap, timeoutMs: 10, maxRetries: 0, ...noSleep }).send(call)).rejects.toThrow(/timed out/);
    expect(events).toEqual(['reserve claude-opus-5-5', 'hold']);
  });

  it('settles a refused or cut-off answer from its usage, and says when a fallback ran', async () => {
    const { cap, events } = recordingCap(5);
    const refused = scriptedFetch([() => json(200, okBody('', { stop_reason: 'refusal', content: [] }))]);
    await expect(apiTransport({ apiKey: KEY, fetch: refused.fetch, cap, ...noSleep }).send(call)).rejects.toBeInstanceOf(AnswerError);
    const rescued = scriptedFetch([
      () =>
        json(
          200,
          okBody('{"kind":"accept"}', {
            model: 'claude-opus-4-8',
            usage: { input_tokens: 1, output_tokens: 7, iterations: [{ type: 'message' }, { type: 'fallback_message' }] },
          }),
        ),
    ]);
    await apiTransport({ apiKey: KEY, fetch: rescued.fetch, cap, ...noSleep }).send(call);
    expect(events).toEqual(['reserve claude-opus-5-5', 'settle claude-opus-5-5 30', 'reserve claude-opus-5-5', 'settle claude-opus-4-8 7 fallback']);
  });
});

describe('the concurrency limit', () => {
  it('keeps at most the given number of calls in flight', async () => {
    let inFlight = 0;
    let most = 0;
    const slow = scriptedTransport(async () => {
      inFlight++;
      most = Math.max(most, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 5));
      inFlight--;
      return { kind: 'accept' };
    });
    const limited = withConcurrency(slow, 3);
    await Promise.all(Array.from({ length: 10 }, () => limited.send(call)));
    expect(most).toBe(3);
    expect(slow.calls).toHaveLength(10);
  });

  it('frees the slot of a call that failed', async () => {
    const failing = scriptedTransport(() => new Error('boom'));
    const limited = withConcurrency(failing, 1);
    await expect(limited.send(call)).rejects.toThrow('boom');
    await expect(limited.send(call)).rejects.toThrow('boom');
  });
});

describe('the scripted transport', () => {
  it('answers from its script, records each call, and throws a scripted Error', async () => {
    const fake = scriptedTransport((received, index) => (index === 0 ? { kind: 'accept', asks: received.user } : new Error('down')));
    await expect(fake.send(call)).resolves.toMatchObject({ value: { kind: 'accept', asks: 'USER TEXT' }, model: 'claude-opus-5-5' });
    await expect(fake.send(call)).rejects.toThrow('down');
    expect(fake.calls).toEqual([call, call]);
    expect(fake.name).toBe('fake');
  });
});
