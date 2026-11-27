// The bounded wait the tests share (coding standards, rule 7). Test-only: nothing in
// production imports it. Pure TypeScript, so the core's purity check passes it.

/**
 * The bound for a wait whose every turn plays one Demo day: a year of days. The demo plays
 * three weeks, and no test moves the Demo day by more than about six weeks in one wait.
 */
export const DAY_TURNS = 365;

/** What a bounded wait waits for, and how it moves things on. */
export interface Wait {
  /** What the wait is for, as it reads after "waiting for:" in the failure. */
  readonly waitingFor: string;
  /** The most turns the wait takes before it gives up. */
  readonly turns: number;
  /** Whether the wait is over. Checked before every turn and after the last. */
  readonly until: () => boolean;
  /** One turn: what moves things on until `until` holds. Awaited before the next check. */
  readonly step: () => unknown;
}

/**
 * Runs `step` until `until` holds, at most `turns` times. Throws, naming what it waited for and
 * the bound, when `until` still does not hold after the last turn.
 */
export async function boundedWait({ waitingFor, turns, until, step }: Wait): Promise<void> {
  // NaN or Infinity would never be reached, and the wait would run on unbounded.
  if (!Number.isInteger(turns) || turns < 1) throw new Error(`a bounded wait needs a whole number of turns from 1, got ${turns}`);
  for (let turn = 0; !until(); turn++) {
    if (turn === turns) throw new Error(`gave up after ${turns} turns waiting for: ${waitingFor}`);
    await step();
  }
}
