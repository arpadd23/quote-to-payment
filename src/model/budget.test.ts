import { describe, expect, it } from 'vitest';
import { INPUT_OVERHEAD_TOKENS, SpendingCapReached, inputBoundTokens, spendingCap, withSpendingCap, worstCaseUsd } from './budget';
import { PRICES } from './pricing';
import type { Price } from './pricing';
import { AnswerError, TransportError, scriptedTransport } from './transport';
import type { Transport, TransportCall } from './transport';
import type { Usage } from './types';

const usage = (inputTokens: number, outputTokens: number, cacheCreationInputTokens = 0, cacheReadInputTokens = 0): Usage => ({
  inputTokens,
  outputTokens,
  cacheCreationInputTokens,
  cacheReadInputTokens,
});

// 'ab' is 2 bytes, 'é' is 2 bytes in UTF-8, the schema {} is 2 bytes.
const call: TransportCall = { model: 'm', system: 'ab', user: 'é', schema: {}, effort: 'medium', maxTokens: 1000 };
const m: Price = { input: 1, output: 10, cacheWrite: 2, cacheRead: 0.1 };
const prices: Record<string, Price> = { m, cheap: { input: 0, output: 1, cacheWrite: 0, cacheRead: 0 } };
const never = () => false;

describe('the worst case of one request', () => {
  it('is max_tokens at the output price plus the byte bound of the input at the dearest input-side price', () => {
    expect(INPUT_OVERHEAD_TOKENS).toBe(4096);
    expect(inputBoundTokens(call)).toBe(2 + 2 + 2 + 4096);
    // 4102 tokens at $2/M (cache write beats input) + 1000 tokens at $10/M
    expect(worstCaseUsd(call, m)).toBeCloseTo(0.008204 + 0.01, 12);
  });

  it('for Haiku 5.5 at max_tokens 16000 is $0.008 of output plus the input bound at the cache-write price', () => {
    const haiku: TransportCall = { model: 'claude-haiku-5-5', system: 'x'.repeat(1000), user: 'y'.repeat(500), schema: {}, effort: 'medium', maxTokens: 16000 };
    // 16000 x $0.50/M + (1000 + 500 + 2 + 4096) x $0.125/M
    expect(worstCaseUsd(haiku, PRICES['claude-haiku-5-5']!)).toBeCloseTo(0.008 + 0.00069975, 12);
  });

  it('uses the long-prompt card when the input bound could pass the length the lower card holds for', () => {
    const tiered: Price = { ...m, longPrompt: { aboveTokens: 4000, input: 5, output: 50, cacheWrite: 6, cacheRead: 0.5 } };
    // 4102 > 4000: 4102 x $6/M + 1000 x $50/M
    expect(worstCaseUsd(call, tiered)).toBeCloseTo(0.024612 + 0.05, 12);
    expect(worstCaseUsd(call, { ...tiered, longPrompt: { ...tiered.longPrompt!, aboveTokens: 100_000 } })).toBeCloseTo(0.018204, 12);
  });
});

describe('the spending cap', () => {
  it('lets a request through only while spent plus in flight plus its reservation fits', () => {
    const cap = spendingCap({ capUsd: 0.04, prices, fallsBack: never });
    const a = cap.reserve(call);
    const b = cap.reserve(call);
    expect(cap.state()).toMatchObject({ spentUsd: 0, sent: 2 });
    expect(cap.state().inFlightUsd).toBeCloseTo(2 * 0.018204, 12);
    expect(() => cap.reserve(call)).toThrow(SpendingCapReached);
    expect(cap.state().stopped).toMatch(/cap/);
    cap.release(a);
    cap.release(b);
    // Once the cap has refused a request, it sends nothing more, even with room again.
    expect(() => cap.reserve(call)).toThrow(SpendingCapReached);
    expect(cap.state().sent).toBe(2);
  });

  it('lets a request through that fits the cap exactly', () => {
    const cap = spendingCap({ capUsd: 0.018204, prices, fallsBack: never });
    expect(() => cap.reserve(call)).not.toThrow();
  });

  it('replaces a reservation with the cost the usage gives at the price of the model that answered', () => {
    const cap = spendingCap({ capUsd: 1, prices, fallsBack: never });
    const r = cap.reserve(call);
    cap.settle(r, { model: 'cheap', usage: usage(0, 2000) });
    expect(cap.state()).toMatchObject({ inFlightUsd: 0, unitemisedUsd: 0 });
    expect(cap.state().spentUsd).toBeCloseTo(0.002, 12);
  });

  it('counts what was spent before this invocation', () => {
    const cap = spendingCap({ capUsd: 0.03, alreadySpentUsd: 0.015, prices, fallsBack: never });
    expect(() => cap.reserve(call)).toThrow(SpendingCapReached);
    expect(cap.state().spentUsd).toBe(0.015);
    expect(cap.state().sent).toBe(0);
  });

  it('keeps the whole reservation as spent when the outcome is unknown, and frees it when the API refused the request', () => {
    const cap = spendingCap({ capUsd: 1, prices, fallsBack: never });
    cap.hold(cap.reserve(call));
    cap.release(cap.reserve(call));
    expect(cap.state().spentUsd).toBeCloseTo(0.018204, 12);
    expect(cap.state().unitemisedUsd).toBeCloseTo(0.018204, 12);
    expect(cap.state().inFlightUsd).toBe(0);
  });

  it('stops sending when a response comes from a model with no price', () => {
    const cap = spendingCap({ capUsd: 1, prices, fallsBack: never });
    const r = cap.reserve(call);
    cap.settle(r, { model: 'claude-mystery-9', usage: usage(10, 10) });
    expect(cap.state().stopped).toMatch(/claude-mystery-9/);
    expect(() => cap.reserve(call)).toThrow(SpendingCapReached);
  });

  it('refuses a request for a model with no price', () => {
    const cap = spendingCap({ capUsd: 1, prices, fallsBack: never });
    expect(() => cap.reserve({ ...call, model: 'nobody' })).toThrow(/nobody/);
  });

  it('reserves the dearest fallback on top when the request can be rerun on another model, and charges at least that when it was', () => {
    const cap = spendingCap({ capUsd: 1, prices, fallsBack: (model) => model === 'cheap' });
    // cheap: 1000 output tokens at $1/M; a fallback could land on m: 0.018204.
    const r = cap.reserve({ ...call, model: 'cheap' });
    expect(cap.state().inFlightUsd).toBeCloseTo(0.001 + 0.018204, 12);
    cap.settle(r, { model: 'm', usage: usage(0, 100), fallbackRan: true });
    expect(cap.state().spentUsd).toBeCloseTo(0.019204, 12);
    expect(cap.state().unitemisedUsd).toBeCloseTo(0.019204 - 0.001, 12);
  });
});

describe('a transport behind the cap', () => {
  it('reserves before each send, settles from the answer, and settles an unusable answer from its usage', async () => {
    const cap = spendingCap({ capUsd: 1, prices, fallsBack: never });
    const fake = scriptedTransport((_call, index) => (index === 0 ? { ok: true } : new AnswerError('refused', usage(0, 3000), 'cheap')), usage(0, 1000));
    const capped = withSpendingCap(fake, cap);
    await capped.send({ ...call, model: 'cheap' });
    await expect(capped.send({ ...call, model: 'cheap' })).rejects.toThrow('refused');
    expect(cap.state().spentUsd).toBeCloseTo(0.004, 12);
    expect(cap.state().inFlightUsd).toBe(0);
  });

  it('frees the reservation of a call the API answered with an error status, and holds one whose outcome is unknown', async () => {
    const cap = spendingCap({ capUsd: 1, prices, fallsBack: never });
    const failing = (error: Error): Transport => ({ name: 'fake', send: () => Promise.reject(error) });
    await expect(withSpendingCap(failing(new TransportError('400', 400)), cap).send(call)).rejects.toThrow('400');
    expect(cap.state().spentUsd).toBe(0);
    await expect(withSpendingCap(failing(new TransportError('timed out')), cap).send(call)).rejects.toThrow('timed out');
    expect(cap.state().spentUsd).toBeCloseTo(0.018204, 12);
  });

  it('sends nothing once the cap is reached', async () => {
    const cap = spendingCap({ capUsd: 0.0005, prices, fallsBack: never });
    const fake = scriptedTransport(() => ({ ok: true }));
    await expect(withSpendingCap(fake, cap).send({ ...call, model: 'cheap' })).rejects.toThrow(SpendingCapReached);
    expect(fake.calls).toHaveLength(0);
  });
});
