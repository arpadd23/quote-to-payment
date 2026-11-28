// A recording session whose journal cannot be saved, or that meets an unexpected error once
// sending has begun: it stops sending, lets the calls in flight finish, and still says what
// the run cost. Fake transports and a fake save only; no file is written.

import { describe, expect, it } from 'vitest';
import { cast } from '../demo/cast';
import { withSpendingCap } from './budget';
import type { SpendingCap } from './budget';
import { castJobs, limitJobs, newJournal, pendingJobs, recordSession, runJobs } from './run';
import type { Jobs, Journal, RunArgs, RunSettings, SessionInput } from './run';
import type { Transport, TransportCall } from './transport';
import type { Usage } from './types';

const NL = String.fromCharCode(10);
const HAIKU = 'claude-haiku-5-5';

const usage = (inputTokens: number, outputTokens: number): Usage => ({ inputTokens, outputTokens, cacheCreationInputTokens: 0, cacheReadInputTokens: 0 });
const settings: RunSettings = { language: 'hu', transport: 'fake', readingModel: HAIKU, wordingModel: HAIKU, effort: 'medium' };
const options = { readingModel: HAIKU, wordingModel: HAIKU, effort: 'medium' as const };

function args(extra: Partial<RunArgs> = {}): RunArgs {
  return { transport: 'api', language: 'hu', readingModel: HAIKU, wordingModel: HAIKU, effort: 'medium', dryRun: false, fresh: false, concurrency: 2, maxUsd: 1, ...extra };
}

const nudge = { subject: 'Ajánlatunk', body: `Tisztelt Ügyfelünk!${NL}${NL}Ajánlat kelte: {quoteDate}${NL}Bruttó összeg: {grossAmount}` };
const reminder = {
  subject: 'Fizetési emlékeztető',
  body: `Tisztelt Ügyfelünk!${NL}${NL}Számlaszám: {invoiceNumber}${NL}Fizetési határidő: {dueDate}${NL}Késedelmes napok száma: {daysOverdue}${NL}Még fizetendő: {outstandingAmount}`,
};

function answerOf(call: TransportCall): unknown {
  if ('kind' in (call.schema['properties'] as object)) return { kind: 'accept', asks: 'Az ügyfél elfogadta.' };
  return call.user.includes('{invoiceNumber}') ? reminder : nudge;
}

/** What the fake API saw; `broken` is set by the test's save or log the moment it fails. */
interface Seen {
  sent: number;
  sentAfterBreak: number;
  broken: boolean;
}

/** A fake API behind the cap: every call answers after a tick with a valid answer, or with `fail(index)` when given. */
function fakeApi(cap: SpendingCap, seen: Seen, answerUsage: Usage, fail?: (index: number) => Error | undefined): Transport {
  const inner: Transport = {
    name: 'fake',
    async send(call) {
      const index = seen.sent++;
      if (seen.broken) seen.sentAfterBreak++;
      await new Promise((resolve) => setTimeout(resolve, 1));
      const error = fail?.(index);
      if (error !== undefined) throw error;
      return { value: answerOf(call), usage: answerUsage, model: call.model };
    },
  };
  return withSpendingCap(inner, cap);
}

const twenty: Jobs = limitJobs(castJobs(cast, 'hu'), 10);
const total = (jobs: Jobs) => jobs.readings.length + jobs.wordings.length;
const answered = (journal: Journal) => Object.keys(journal.readings).length + Object.keys(journal.wordings).length;
const fresh = () => newJournal(settings, '2026-12-01T09:00:00.000Z');

interface Setup {
  args?: RunArgs;
  jobs?: Jobs;
  answerUsage?: Usage;
  /** Throws, or not, for the n-th save (1-based); `final` is the save after every call has settled. */
  save: (n: number, journal: Journal) => void;
  fail?: (index: number) => Error | undefined;
  log?: SessionInput['log'];
}

function session(setup: Setup) {
  const seen: Seen = { sent: 0, sentAfterBreak: 0, broken: false };
  const saves: Journal[] = [];
  const run = recordSession({
    args: setup.args ?? args(),
    jobs: setup.jobs ?? twenty,
    journal: fresh(),
    connect: (cap) => fakeApi(cap, seen, setup.answerUsage ?? usage(100, 20), setup.fail),
    save: (journal) => {
      saves.push(structuredClone(journal));
      try {
        setup.save(saves.length, journal);
      } catch (error) {
        seen.broken = true;
        throw error;
      }
    },
    elapsedMs: () => 1000,
    ...(setup.log === undefined ? {} : { log: setup.log }),
  });
  return { run, seen, saves };
}

const locked = (message = "EPERM: operation not permitted, rename 'journal.hu.json.tmp' -> 'journal.hu.json'") =>
  Object.assign(new Error(message), { code: 'EPERM' });

describe('a session whose journal cannot be saved', () => {
  it('stops sending after the failed save, lets the calls in flight finish, tries once more at the end, and still prints the actual cost', async () => {
    const { run, seen, saves } = session({
      save: (n) => {
        if (n >= 3) throw locked();
      },
    });
    const outcome = await run;
    expect(outcome.exitCode).toBe(4);
    expect(outcome.journalSaved).toBe(false);
    // Nothing went out once the save had failed, and the run stopped well before the end.
    expect(seen.sentAfterBreak).toBe(0);
    expect(seen.sent).toBeLessThan(total(twenty));
    // Every call that was sent has its answer in the journal returned, in flight ones included.
    expect(answered(outcome.journal)).toBe(seen.sent);
    expect(answered(outcome.journal)).toBeGreaterThan(3);
    // Two good saves, the failed third, no save while the rest settled, one more at the end.
    expect(saves).toHaveLength(4);
    expect(answered(saves[3]!)).toBe(seen.sent);
    // What was never sent stays pending, so a resumed run asks it.
    expect(total(pendingJobs(twenty, outcome.journal))).toBe(total(twenty) - seen.sent);

    // $0.00002 a call (100 input and 20 output tokens at Haiku 5.5 prices), every sent call counted.
    const cost = outcome.lines.find((line) => line.startsWith('ACTUAL COST:'));
    expect(cost).toContain(`$${(seen.sent * 0.00002).toFixed(4)} of cap $1.00`);
    const failed = outcome.lines.find((line) => line.startsWith('JOURNAL SAVE FAILED:'));
    expect(failed).toContain("EPERM: operation not permitted, rename 'journal.hu.json.tmp' -> 'journal.hu.json'");
    expect(failed).toContain(`${seen.sent - 2} answers`);
    expect(failed).toMatch(/asked again/);
    expect(outcome.lines.indexOf(cost!)).toBe(0);
  });

  it('says the journal keeps every answer when the save at the end succeeds, and still exits 4', async () => {
    const { run, seen, saves } = session({
      save: (n) => {
        if (n === 2) throw locked();
      },
    });
    const outcome = await run;
    expect(outcome.exitCode).toBe(4);
    expect(outcome.journalSaved).toBe(true);
    expect(seen.sentAfterBreak).toBe(0);
    // One good save, the failed second, then only the save at the end, which has every answer.
    expect(saves).toHaveLength(3);
    expect(answered(saves[2]!)).toBe(seen.sent);
    expect(saves[2]!.sessions).toEqual([{ startedAt: '2026-12-01T09:00:00.000Z', durationMs: 1000 }]);
    const failed = outcome.lines.find((line) => line.startsWith('JOURNAL SAVE FAILED:'));
    expect(failed).toContain('EPERM: operation not permitted');
    expect(failed).toContain('keeps every answer');
    expect(failed).toContain(`${total(twenty) - seen.sent} requests were not answered`);
    expect(outcome.lines[0]).toMatch(/^ACTUAL COST: /);
  });

  it('keeps the spending cap: with the cap reached and the journal unsaved it prints both, sends nothing more, and exits 4', async () => {
    // Each call: 2000 input and 8000 output tokens = $0.0042; its reservation is about $0.009, so
    // at concurrency 8 the cap of $0.05 refuses the sixth call before any answer is back.
    const { run, seen, saves } = session({
      args: args({ maxUsd: 0.05, concurrency: 8 }),
      answerUsage: usage(2000, 8000),
      save: () => {
        throw locked();
      },
    });
    const outcome = await run;
    expect(outcome.exitCode).toBe(4);
    expect(outcome.journalSaved).toBe(false);
    expect(seen.sent).toBeGreaterThan(0);
    expect(seen.sent * 0.0042).toBeLessThanOrEqual(0.05);
    expect(seen.sentAfterBreak).toBe(0);
    expect(answered(outcome.journal)).toBe(seen.sent);
    // The first save failed; the rest settled without saving; one more try at the end.
    expect(saves).toHaveLength(2);
    expect(outcome.lines[0]).toContain(`ACTUAL COST: $${(seen.sent * 0.0042).toFixed(4)} of cap $0.05`);
    expect(outcome.lines.some((line) => line.startsWith('STOPPED AT SPENDING CAP:'))).toBe(true);
    expect(outcome.lines.find((line) => line.startsWith('JOURNAL SAVE FAILED:'))).toContain(`${seen.sent} answers since its last successful save`);
  });

  it('runJobs on its own still rejects with the save error, once the calls in flight have settled', async () => {
    const error = locked();
    let saves = 0;
    let settled = 0;
    const transport: Transport = {
      name: 'fake',
      async send(call) {
        await new Promise((resolve) => setTimeout(resolve, 1));
        settled++;
        return { value: answerOf(call), usage: usage(100, 20), model: call.model };
      },
    };
    const run = runJobs({
      jobs: twenty,
      journal: fresh(),
      transport,
      options,
      save: () => {
        saves++;
        throw error;
      },
      elapsedMs: () => 1,
    });
    await expect(run).rejects.toBe(error);
    // No limit: all twenty were sent at once, and all had answered before it rejected.
    expect(settled).toBe(total(twenty));
    expect(saves).toBe(2);
  });
});

describe('a session that meets an unexpected error after sending began', () => {
  it('stops sending, lets the calls in flight finish, and still prints the actual cost with the error', async () => {
    const broken = new Error('the log is broken');
    const harness = session({
      fail: (index) => (index === 2 ? new Error('connection reset') : undefined),
      // The log is called for the failed call, and throws.
      log: () => {
        harness.seen.broken = true;
        throw broken;
      },
      save: () => undefined,
    });
    const { run, seen: api } = harness;
    const outcome = await run;
    expect(api.broken).toBe(true);
    expect(outcome.exitCode).toBe(1);
    expect(outcome.error).toBe(broken);
    expect(outcome.journalSaved).toBe(true);
    expect(api.sentAfterBreak).toBe(0);
    expect(api.sent).toBeLessThan(total(twenty));
    // Every other call that was sent has its answer; the one whose log threw is not journalled.
    expect(answered(outcome.journal)).toBe(api.sent - 1);
    expect(outcome.lines[0]).toMatch(/^ACTUAL COST: /);
    expect(outcome.lines.find((line) => line.startsWith('RUN FAILED:'))).toContain('the log is broken');
  });
});
