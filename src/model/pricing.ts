// What a run cost, computed from token counts and published prices. The prices are the
// ones the claude-api skill states (its "Current Models (cached: 2026-11-03)" table, and
// for Opus 5.5 also the cache prices under "Migrating to Claude Opus 5.5" in
// shared/model-migration.md). A recording keeps the prices it was costed with, so the
// figure stays explainable after prices change.

import type { Usage } from './types';

/** US dollars per million tokens. */
export interface Price {
  input: number;
  output: number;
  /** A five-minute cache write. */
  cacheWrite: number;
  cacheRead: number;
  /** Where a figure was not stated and was derived from the general cache multipliers (1.25x write, 0.1x read). */
  derived?: string;
}

export const PRICES_SOURCE =
  'claude-api skill, Current Models table (cached 2026-11-03) and shared/model-migration.md, Migrating to Claude Opus 5.5 (Pricing)';

export const PRICES: Readonly<Record<string, Price>> = {
  'claude-opus-5-5': { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1, derived: 'cache write at 1.25x input' },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheWrite: 0.125, cacheRead: 0.01, derived: 'cache write 1.25x, read 0.1x input; prompts up to 100K tokens' },
  // Possible server-side fallback targets for a refused Opus 5.5 call.
  'claude-opus-5': { input: 5, output: 25, cacheWrite: 6.25, cacheRead: 0.5, derived: 'cache write 1.25x, read 0.1x input' },
  'claude-opus-4-8': { input: 5, output: 25, cacheWrite: 6.25, cacheRead: 0.5, derived: 'cache write 1.25x, read 0.1x input' },
};

/** The cost of one model's usage in dollars, or undefined when the price is unknown. */
export function costOf(usage: Usage, price: Price | undefined): number | undefined {
  if (price === undefined) return undefined;
  const perToken = (perMillion: number, tokens: number) => (perMillion * tokens) / 1_000_000;
  return (
    perToken(price.input, usage.inputTokens) +
    perToken(price.output, usage.outputTokens) +
    perToken(price.cacheWrite, usage.cacheCreationInputTokens) +
    perToken(price.cacheRead, usage.cacheReadInputTokens)
  );
}

/** The total over several models; undefined if any model with tokens has no price. */
export function totalCost(byModel: Readonly<Record<string, Usage>>, prices: Readonly<Record<string, Price>>): number | undefined {
  let total = 0;
  for (const [model, usage] of Object.entries(byModel)) {
    const cost = costOf(usage, prices[model]);
    if (cost === undefined) return undefined;
    total += cost;
  }
  return total;
}
