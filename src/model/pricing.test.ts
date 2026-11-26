import { describe, expect, it } from 'vitest';
import { PRICES, callCostUsd, ratesFor } from './pricing';
import type { Usage } from './types';

const usage = (inputTokens: number, outputTokens: number, cacheCreationInputTokens = 0, cacheReadInputTokens = 0): Usage => ({
  inputTokens,
  outputTokens,
  cacheCreationInputTokens,
  cacheReadInputTokens,
});

describe('the price of one call', () => {
  it('holds both Haiku 5.5 rate cards from the claude-api skill', () => {
    const haiku = PRICES['claude-haiku-5-5']!;
    expect(ratesFor(haiku, 100_000)).toMatchObject({ input: 0.1, output: 0.5, cacheWrite: 0.125, cacheRead: 0.01 });
    expect(ratesFor(haiku, 100_001)).toMatchObject({ input: 0.5, output: 2.5, cacheWrite: 0.625, cacheRead: 0.05 });
  });

  it('bills a Haiku 5.5 prompt of 100K tokens or fewer on the lower card, counting cached tokens as prompt', () => {
    // 60K input + 40K cache read = 100K prompt tokens: the lower card.
    expect(callCostUsd(usage(60_000, 1_000, 0, 40_000), PRICES['claude-haiku-5-5']!)).toBeCloseTo((60_000 * 0.1 + 1_000 * 0.5 + 40_000 * 0.01) / 1e6, 12);
    // One more cache-write token makes it a longer prompt: the higher card for every token of the call.
    expect(callCostUsd(usage(60_000, 1_000, 1, 40_000), PRICES['claude-haiku-5-5']!)).toBeCloseTo(
      (60_000 * 0.5 + 1_000 * 2.5 + 1 * 0.625 + 40_000 * 0.05) / 1e6,
      12,
    );
  });

  it('uses the one card of a model that has no long-prompt card', () => {
    expect(callCostUsd(usage(500_000, 100_000), PRICES['claude-opus-5-5']!)).toBeCloseTo((500_000 * 4 + 100_000 * 20) / 1e6, 12);
  });
});
