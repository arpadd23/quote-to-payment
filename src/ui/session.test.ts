// The running demo without a browser: the commands a visitor can give, what the page state
// says after each, and that nothing they do leaves the page stuck.

import { describe, expect, it } from 'vitest';
import { REQUIRED_DETAILS, without } from '../core/test-fakes';
import { boundedWait } from '../core/test-wait';
import { castLabels } from '../demo/cast-labels';
import { startDemo, type Demo } from '../demo/driver';
import { refusalSentence } from './ledger-sentences';
import { plainText } from './rich';
import { createSession, type Session, type SessionOptions } from './session';
import { strings } from './strings';

function options(overrides: Partial<SessionOptions> = {}): SessionOptions {
  return {
    lang: 'hu',
    start: () => startDemo({ model: castLabels(), language: 'hu' }),
    source: { kind: 'cast-labels' },
    wait: () => Promise.resolve(),
    ...overrides,
  };
}

async function started(overrides: Partial<SessionOptions> = {}): Promise<Session> {
  const session = createSession(options(overrides));
  await session.start();
  return session;
}

function page(session: Session) {
  const value = session.state().page;
  if (!value) throw new Error('no page yet');
  return value;
}

function waitingIds(session: Session) {
  return page(session).proposals.map((p) => p.id);
}

/**
 * The bound for waiting on autoplay's pause, one microtask per turn. Before it pauses, autoplay
 * decides and plays a day, and each await on the way takes a microtask: a few dozen turns
 * today, so the bound leaves room for a day that awaits far more. Spinning through it takes
 * milliseconds.
 */
const RELEASE_TURNS = 10_000;

/**
 * Waits, one microtask at a time, until autoplay pauses: it has called `wait` and pushed the
 * release that lets it go on. Vitest's timeout never fires during a microtask spin, so only
 * the bound stops a pause that never comes.
 */
function untilAutoplayPauses(releases: readonly (() => void)[]): Promise<void> {
  return boundedWait({
    waitingFor: 'autoplay to pause and hand over its release',
    turns: RELEASE_TURNS,
    until: () => releases.length > 0,
    step: () => Promise.resolve(),
  });
}

describe('the demo session', () => {
  it('starts on day 0 with the waiting Promotion, nothing marked new and nothing running', async () => {
    const session = await started();
    const state = session.state();
    expect(state.phase).toBe('ready');
    expect(state.busy).toBeNull();
    expect(page(session).day).toBe(0);
    expect(page(session).proposals.map((p) => p.kind)).toEqual(['promote']);
    expect(page(session).ledger.some((item) => item.isNew)).toBe(false);
    expect(page(session).newProposalIds).toEqual([]);
  });

  it('plays the next day, marks what it brought and says so', async () => {
    const session = await started();
    await session.nextDay();
    expect(page(session).day).toBe(1);
    expect(page(session).newProposalIds.length).toBeGreaterThan(0);
    expect(page(session).ledger.some((item) => item.isNew)).toBe(true);
    expect(session.state().announcement).toBe(`1. nap: ${page(session).newProposalIds.length} új javaslat vár rád.`);
  });

  it('ignores a second "next day" while the first is still running', async () => {
    const session = await started();
    await Promise.all([session.nextDay(), session.nextDay()]);
    expect(page(session).day).toBe(1);
  });

  it('records a Decision and drops the Proposal from the list', async () => {
    const session = await started();
    const [promote] = waitingIds(session);
    await session.decide(promote ?? '', { kind: 'promote', verdict: 'approve' });
    expect(waitingIds(session)).toEqual([]);
    expect(page(session).approvalLine.find((row) => row.category === 'nudge-2')?.mode).toBe('alone');
    expect(session.state().error).toBeUndefined();
  });

  it('refuses an edit the Number guard rejects, keeps the Proposal, and takes the corrected one', async () => {
    const session = await started();
    await session.nextDay();
    const send = page(session).proposals.find((p) => p.kind === 'send');
    if (send?.kind !== 'send') throw new Error('day 1 has a message to send');
    const subject = send.message.subjectTemplate;

    await session.decide(send.id, { kind: 'send', verdict: 'approve', edited: { subject, body: 'Kérjük, fizessen 3 napon belül. {outstandingAmount}' } });
    expect(waitingIds(session)).toContain(send.id);
    expect(session.state().refusals[send.id]).toEqual({ problem: { code: 'digit', found: '3' }, onSubmit: true });

    await session.decide(send.id, { kind: 'send', verdict: 'approve', edited: { subject, body: 'Kérjük, fizessen mihamarabb. {outstandingAmount}' + REQUIRED_DETAILS.reminder } });
    expect(waitingIds(session)).not.toContain(send.id);
    expect(session.state().refusals[send.id]).toBeUndefined();
  });

  it('refuses an edit that leaves out a required slot, keeps the Proposal and the Ledger, and says which slot in both languages', async () => {
    const session = await started();
    await session.nextDay();
    const send = page(session).proposals.find((p) => p.kind === 'send' && p.category.startsWith('reminder'));
    if (send?.kind !== 'send') throw new Error('day 1 has a Reminder to send');
    const before = page(session).ledger.length;
    const edited = without({ subject: 'Emlékeztető', body: 'Kérjük, rendezze.' + REQUIRED_DETAILS.reminder }, 'outstandingAmount');

    await session.decide(send.id, { kind: 'send', verdict: 'approve', edited });
    expect(waitingIds(session)).toContain(send.id);
    expect(page(session).ledger.length).toBe(before);
    const refusal = session.state().refusals[send.id];
    expect(refusal).toEqual({ problem: { code: 'missing-slot', found: '{outstandingAmount}' }, onSubmit: true });
    expect(plainText(refusalSentence(refusal!.problem, { lang: 'hu', startDate: '2026-06-01' }))).toContain('kimaradt egy kötelező adatmező („{outstandingAmount}”)');
    expect(plainText(refusalSentence(refusal!.problem, { lang: 'en', startDate: '2026-06-01' }))).toContain('leaves out a required data field (“{outstandingAmount}”)');
  });

  it('checks an edit as it is typed, without deciding anything', async () => {
    const session = await started();
    await session.nextDay();
    const send = page(session).proposals.find((p) => p.kind === 'send');
    if (send?.kind !== 'send') throw new Error('day 1 has a message to send');
    const before = page(session).ledger.length;

    session.checkEdit(send.id, { subject: 'Emlékeztető', body: 'Csak tíz napja késik. {outstandingAmount}' });
    expect(session.state().refusals[send.id]).toEqual({ problem: { code: 'number-word', found: 'tíz' }, onSubmit: false });
    session.checkEdit(send.id, { subject: 'Emlékeztető', body: 'Kérjük, rendezze. {outstandingAmount}' + REQUIRED_DETAILS.reminder });
    expect(session.state().refusals[send.id]).toBeUndefined();
    expect(page(session).ledger.length).toBe(before);
  });

  it('previews an agreed net Amount through the engine, and forgets one that is not an Amount', async () => {
    const session = await started();
    session.previewAgreed('P-x', 527_760);
    expect(session.state().agreed['P-x']).toEqual({ netAmount: 527_760, vatAmount: 142_495, grossAmount: 670_255 });
    session.previewAgreed('P-x', 0);
    expect(session.state().agreed['P-x']).toBeUndefined();
  });

  it('shows a command that throws as a calm message next to it, and carries on', async () => {
    const session = await started();
    const before = page(session);
    await session.decide('P-does-not-exist', { kind: 'promote', verdict: 'approve' });
    expect(session.state().error).toEqual({ target: 'P-does-not-exist', message: strings.hu.errors.command });
    expect(session.state().busy).toBeNull();
    expect(page(session).ledger).toEqual(before.ledger);

    await session.nextDay();
    expect(page(session).day).toBe(1);
    expect(session.state().error).toBeUndefined();
  });

  it('shows a day that fails as a calm message by the day controls, and the next try works', async () => {
    let fail = true;
    const session = await started({
      start: async () => {
        const demo = await startDemo({ model: castLabels(), language: 'hu' });
        const flaky: Demo = {
          ...demo,
          engine: demo.engine,
          outbox: demo.outbox,
          isOver: demo.isOver,
          decideAsCast: demo.decideAsCast,
          nextDay: async () => {
            if (fail) {
              fail = false;
              throw new Error('the mail server is down');
            }
            await demo.nextDay();
          },
        };
        return flaky;
      },
    });
    await session.nextDay();
    expect(session.state().error).toEqual({ target: 'day', message: strings.hu.errors.day });
    expect(page(session).day).toBe(0);
    await session.nextDay();
    expect(page(session).day).toBe(1);
  });

  it('starts again from day 0 with nothing carried over', async () => {
    const session = await started();
    await session.nextDay();
    await session.nextDay();
    const send = page(session).proposals.find((p) => p.kind === 'send');
    if (send) session.checkEdit(send.id, { subject: 's', body: '9 {outstandingAmount}' });
    const run = session.state().run;

    await session.restart();
    expect(page(session).day).toBe(0);
    expect(session.state().run).toBe(run + 1);
    expect(session.state().refusals).toEqual({});
    expect(page(session).proposals.map((p) => p.kind)).toEqual(['promote']);
  });

  it('plays by itself to the last day, deciding as the Cast would, then stops', async () => {
    const session = await started();
    session.togglePlay();
    expect(session.state().playing).toBe(true);
    await session.idle();
    expect(page(session).day).toBe(21);
    expect(page(session).finished).toBe(true);
    expect(page(session).closing).toBeDefined();
    expect(session.state().playing).toBe(false);
  });

  it('pauses the play after the day it is on, and resumes from there', async () => {
    const releases: (() => void)[] = [];
    const session = await started({ wait: () => new Promise<void>((resolve) => releases.push(resolve)) });
    const nextPause = () => untilAutoplayPauses(releases);
    /** Waits for autoplay's next pause, then lets it go on. */
    const step = async () => {
      await nextPause();
      releases.shift()?.();
    };

    session.togglePlay();
    await step(); // the Cast has decided day 0; day 1 plays
    await nextPause(); // and waits on day 1
    expect(page(session).day).toBe(1);
    session.togglePlay();
    expect(session.state().playing).toBe(false);
    await step();
    await session.idle();
    expect(page(session).day).toBe(1);

    session.togglePlay();
    await step();
    await nextPause();
    expect(page(session).day).toBe(2);
    session.togglePlay();
    await step();
    await session.idle();
    expect(page(session).day).toBe(2);
  });

  it('a restart stops a play that is running', async () => {
    const releases: (() => void)[] = [];
    const session = await started({ wait: () => new Promise<void>((resolve) => releases.push(resolve)) });
    session.togglePlay();
    await untilAutoplayPauses(releases);
    const restarting = session.restart();
    for (const release of releases.splice(0)) release();
    await restarting;
    await session.idle();
    expect(session.state().playing).toBe(false);
    expect(page(session).day).toBe(0);
  });

  it('a demo that cannot start says so and can be tried again', async () => {
    let tries = 0;
    const session = createSession(
      options({
        start: async () => {
          tries += 1;
          if (tries === 1) throw new Error('boom');
          return startDemo({ model: castLabels(), language: 'hu' });
        },
      }),
    );
    await session.start();
    expect(session.state().phase).toBe('failed');
    expect(session.state().error).toEqual({ target: 'start', message: strings.hu.errors.start });
    await session.restart();
    expect(session.state().phase).toBe('ready');
    expect(page(session).day).toBe(0);
  });
});
