// Rule 7 of the coding standards: a wait loop in a test gives up after a fixed number of turns
// and fails that one test, instead of hanging the whole run.

import { describe, expect, it } from 'vitest';
import type { Engine } from './index';
import { advanceTo, setup } from './test-fakes';
import { boundedWait, DAY_TURNS } from './test-wait';

describe('a bounded wait', () => {
  it('gives up after its bound when the condition never comes, naming what it waited for and the bound', async () => {
    let steps = 0;
    const waiting = boundedWait({
      waitingFor: 'the Demo day to reach 12',
      turns: 5,
      until: () => false,
      step: () => {
        steps += 1;
        // A net for this test itself: a wait that ignored its bound fails here instead of hanging.
        if (steps > 10_000) throw new Error('the wait did not give up');
      },
    });
    await expect(waiting).rejects.toThrow('gave up after 5 turns waiting for: the Demo day to reach 12');
    expect(steps).toBe(5);
  });

  it('ends as soon as the condition holds, even on the last turn it may take, and awaits each turn before checking again', async () => {
    let released = 0;
    let steps = 0;
    await boundedWait({
      waitingFor: 'three releases',
      turns: 3,
      until: () => released === 3,
      step: async () => {
        steps += 1;
        await Promise.resolve();
        released += 1;
      },
    });
    expect(steps).toBe(3);
  });

  it('takes no turn when the condition already holds', async () => {
    let steps = 0;
    await boundedWait({
      waitingFor: 'nothing',
      turns: 1,
      until: () => true,
      step: () => {
        steps += 1;
      },
    });
    expect(steps).toBe(0);
  });

  it.each([Number.NaN, 0, -1, 2.5, Number.POSITIVE_INFINITY])('refuses %s turns, which would not bound it, before taking a turn', async (turns) => {
    let steps = 0;
    // The condition comes after ten turns, so a wait that ignored a broken bound would end, not hang.
    const waiting = boundedWait({
      waitingFor: 'ten turns',
      turns,
      until: () => steps === 10,
      step: () => {
        steps += 1;
      },
    });
    await expect(waiting).rejects.toThrow(`a bounded wait needs a whole number of turns from 1, got ${turns}`);
    expect(steps).toBe(0);
  });
});

describe('advanceTo, the Demo-day wait the tests share', () => {
  it('gives up when the Demo day never moves, naming the day it waited for, after DAY_TURNS days', async () => {
    const { engine } = setup();
    let advanced = 0;
    const stuck: Engine = {
      ...engine,
      advanceDay: async () => {
        advanced += 1;
        // A net for this test itself, a plain number so it holds whatever the bound is: an
        // unbounded advanceTo fails here instead of hanging the run.
        if (advanced > 10_000) throw new Error('advanceTo did not give up');
      },
    };
    await expect(advanceTo(stuck, 12)).rejects.toThrow(`gave up after ${DAY_TURNS} turns waiting for: the Demo day to reach 12`);
    expect(advanced).toBe(DAY_TURNS);
  });

  it('plays one day at a time up to the day, and nothing when the engine is already there', async () => {
    const { engine } = setup();
    await advanceTo(engine, 3);
    expect(engine.ledger().filter((entry) => entry.type === 'day-started').map((entry) => entry.day)).toEqual([1, 2, 3]);
    await advanceTo(engine, 2);
    expect(engine.view().day).toBe(3);
  });
});
