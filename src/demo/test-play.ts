// Playing the demo in tests: the bounded "play to the end" loop the demo's three-week runs
// share (coding standards, rule 7). Test-only: nothing in production imports it.

import { boundedWait, DAY_TURNS } from '../core/test-wait';
import type { Demo } from './driver';

/**
 * Plays `demo` one day at a time until it is over, running `eachDay` after every day. Bounded
 * by DAY_TURNS, not by the driver refusing to go past its last day.
 */
export async function playToTheEnd(demo: Demo, eachDay: () => Promise<void> = async () => undefined): Promise<void> {
  await boundedWait({
    waitingFor: 'the demo to be over',
    turns: DAY_TURNS,
    until: () => demo.isOver(),
    step: async () => {
      await demo.nextDay();
      await eachDay();
    },
  });
}
