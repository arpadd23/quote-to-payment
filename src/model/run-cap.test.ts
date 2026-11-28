// The spending cap at the level of a recording session: what `npm run record` does before,
// during and after the calls, with fake transports only.

import { describe, expect, it } from 'vitest';
import { cast } from '../demo/cast';
import { reservationUsd, spendingCap, withSpendingCap } from './budget';
import type { SpendingCap } from './budget';
import { wordingCall, readingCall } from './live';
import { PRICES_SOURCE } from './pricing';
import { capVerdict, castJobs, dryRunLines, journalSpentUsd, limitJobs, newJournal, parseArgs, recordSession, runJobs, usageByModel, worstCaseBound } from './run';
import type { Jobs, Journal, RunArgs, RunSettings } from './run';
import type { Transport, TransportCall } from './transport';
import type { Usage } from './types';

const NL = String.fromCharCode(10);
const HAIKU = 'claude-haiku-5-5';

const usage = (inputTokens: number, outputTokens: number, cacheCreationInputTokens = 0, cacheReadInputTokens = 0): Usage => ({
  inputTokens,
  outputTokens,
  cacheCreationInputTokens,
  cacheReadInputTokens,
});

const settings: RunSettings = { language: 'hu', transport: 'fake', readingModel: HAIKU, wordingModel: HAIKU, effort: 'medium' };
const options = { readingModel: HAIKU, wordingModel: HAIKU, effort: 'medium' as const };

function args(extra: Partial<RunArgs> = {}): RunArgs {
  return { transport: 'api', language: 'hu', readingModel: HAIKU, wordingModel: HAIKU, effort: 'medium', dryRun: false, fresh: false, concurrency: 1, ...extra };
}

const nudge = { subject: 'Ajánlatunk', body: `Tisztelt Ügyfelünk!${NL}${NL}Ajánlat kelte: {quoteDate}${NL}Bruttó összeg: {grossAmount}` };
const reminder = {
  subject: 'Fizetési emlékeztető',
  body: `Tisztelt Ügyfelünk!${NL}${NL}Számlaszám: {invoiceNumber}${NL}Fizetési határidő: {dueDate}${NL}Késedelmes napok száma: {daysOverdue}${NL}Még fizetendő: {outstandingAmount}`,
};

/** Answers every call with a valid answer; `wording` can be replaced to make the guard reject. */
function answerOf(call: TransportCall, wording?: { subject: string; body: string }): unknown {
  if ('kind' in (call.schema['properties'] as object)) return { kind: 'accept', asks: 'Az ügyfél elfogadta.' };
  return wording ?? (call.user.includes('{invoiceNumber}') ? reminder : nudge);
}

interface FakeLog {
  calls: TransportCall[];
  /** At the moment each call reached the fake: what the cap counts as spent plus in flight, this call included. */
  committedAtSend: number[];
  mostInFlight: number;
}

/** A fake API behind the cap: each call answers after a tick with a fixed usage and model. */
function fakeApi(cap: SpendingCap, answerUsage: Usage, model?: string, wording?: { subject: string; body: string }): { transport: Transport; log: FakeLog } {
  const log: FakeLog = { calls: [], committedAtSend: [], mostInFlight: 0 };
  let inFlight = 0;
  const inner: Transport = {
    name: 'fake',
    async send(call) {
      log.calls.push(call);
      const state = cap.state();
      log.committedAtSend.push(state.spentUsd + state.inFlightUsd);
      inFlight++;
      log.mostInFlight = Math.max(log.mostInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 1));
      inFlight--;
      return { value: answerOf(call, wording), usage: answerUsage, model: model ?? call.model };
    },
  };
  return { transport: withSpendingCap(inner, cap), log };
}

const small: Jobs = limitJobs(castJobs(cast, 'hu'), 10);
const fresh = () => newJournal(settings, '2026-12-01T09:00:00.000Z');

function session(input: { args: RunArgs; jobs?: Jobs; journal?: Journal; answerUsage?: Usage; model?: string; wording?: { subject: string; body: string } }) {
  const made: FakeLog[] = [];
  const caps: SpendingCap[] = [];
  const run = recordSession({
    args: input.args,
    jobs: input.jobs ?? small,
    journal: input.journal ?? fresh(),
    connect: (cap) => {
      caps.push(cap);
      const { transport, log } = fakeApi(cap, input.answerUsage ?? usage(100, 20), input.model, input.wording);
      made.push(log);
      return transport;
    },
    save: () => undefined,
    elapsedMs: () => 1000,
  });
  return { run, made, caps };
}

describe('--max-usd on the command line', () => {
  it('is required for every run that is not a dry run', () => {
    expect(() => parseArgs([])).toThrow(/--max-usd/);
    expect(() => parseArgs(['--model', HAIKU])).toThrow(/--max-usd/);
    expect(parseArgs(['--dry-run'])).toMatchObject({ dryRun: true });
    expect(parseArgs(['--dry-run']).maxUsd).toBeUndefined();
    expect(parseArgs(['--max-usd', '0.50'])).toMatchObject({ maxUsd: 0.5, dryRun: false });
    expect(parseArgs(['--dry-run', '--max-usd', '2'])).toMatchObject({ maxUsd: 2, dryRun: true });
  });

  it('takes only a positive amount of dollars', () => {
    for (const bad of ['0', '-1', 'lots', 'Infinity', '$1']) expect(() => parseArgs(['--max-usd', bad]), bad).toThrow(/--max-usd/);
  });
});

describe('a recording session under the cap', () => {
  it('refuses to start without a cap and sends nothing', async () => {
    const { run, made } = session({ args: args() });
    const outcome = await run;
    expect(outcome.exitCode).toBe(2);
    expect(outcome.lines.join(NL)).toMatch(/--max-usd/);
    expect(made).toHaveLength(0);
  });

  it('refuses to start, and sends nothing, when the estimate is above the cap', async () => {
    const { run, made } = session({ args: args({ maxUsd: 0.0001 }) });
    const outcome = await run;
    expect(outcome.exitCode).toBe(2);
    expect(outcome.lines.join(NL)).toMatch(/estimate/);
    expect(made).toHaveLength(0);
  });

  it('finishes under the cap and prints the actual cost from the usage figures and pricing.ts', async () => {
    const { run, made } = session({ args: args({ maxUsd: 1 }) });
    const outcome = await run;
    expect(outcome.exitCode).toBe(0);
    // 20 calls (10 Readings, 10 Wordings) of 100 input and 20 output tokens at $0.10 / $0.50 per MTok: 20 x $0.00002.
    expect(made[0]?.calls).toHaveLength(20);
    expect(outcome.lines).toEqual([`ACTUAL COST: $0.0004 of cap $1.00, from the API's usage figures priced with src/model/pricing.ts (${PRICES_SOURCE})`]);
  });

  for (const concurrency of [1, 8]) {
    it(`never lets the total pass the cap, and sends no call that could have passed it, at concurrency ${concurrency}`, async () => {
      // Each call: 2000 input and 8000 output tokens = $0.0002 + $0.004 = $0.0042 at Haiku 5.5 prices.
      const { run, made, caps } = session({ args: args({ maxUsd: 0.05, concurrency }), answerUsage: usage(2000, 8000) });
      const outcome = await run;
      const log = made[0]!;
      expect(outcome.exitCode).toBe(3);
      expect(log.calls.length).toBeGreaterThan(0);
      expect(log.calls.length).toBeLessThan(20);
      expect(log.calls.length * 0.0042).toBeLessThanOrEqual(0.05);
      for (const committed of log.committedAtSend) expect(committed).toBeLessThanOrEqual(0.05 + 1e-12);
      expect(caps[0]!.state().sent).toBe(log.calls.length);
      if (concurrency === 8) expect(log.mostInFlight).toBeGreaterThan(1);
      const stopped = outcome.lines.find((line) => line.startsWith('STOPPED AT SPENDING CAP:'));
      expect(stopped).toContain(`spent $${(log.calls.length * 0.0042).toFixed(4)} of cap $0.05`);
      expect(outcome.lines.find((line) => line.startsWith('ACTUAL COST:'))).toContain(`$${(log.calls.length * 0.0042).toFixed(4)} of cap $0.05`);
      // What was not sent is still pending, so a run with a higher cap picks it up; nothing unsent is journalled as failed.
      const answered = Object.keys(outcome.journal.readings).length + Object.keys(outcome.journal.wordings).length;
      expect(answered).toBeLessThanOrEqual(log.calls.length);
      expect(Object.values(outcome.journal.readings).every((entry) => entry.status === 'ok')).toBe(true);
    });
  }

  it("reserves a Wording's second attempt, and does not send it when it does not fit", async () => {
    const one: Jobs = { readings: [], wordings: small.wordings.slice(0, 1) };
    const job = one.wordings[0]!;
    const first = reservationUsd(wordingCall(options, job.request))!;
    // The guard rejects the digit; the first attempt then costs 15000 output tokens = $0.0075 plus $0.0001 input.
    const { run, made } = session({
      args: args({ maxUsd: first + 0.001 }),
      jobs: one,
      answerUsage: usage(1000, 15000),
      wording: { subject: 'Ajánlat', body: 'Tisztelt Ügyfelünk! 5 nap múlva lejár. {quoteDate} {grossAmount}' },
    });
    const outcome = await run;
    expect(made[0]?.calls).toHaveLength(1);
    expect(outcome.exitCode).toBe(3);
    const entry = outcome.journal.wordings[job.key];
    expect(entry?.status).toBe('failed');
    expect(entry?.attempts[0]).toMatchObject({ problem: { code: 'digit' }, usage: usage(1000, 15000) });
    expect(entry?.attempts[1]?.error).toMatch(/Not sent/);
  });

  it('sends the second attempt through the cap when there is room', async () => {
    const one: Jobs = { readings: [], wordings: small.wordings.slice(0, 1) };
    const { run, made, caps } = session({
      args: args({ maxUsd: 1 }),
      jobs: one,
      wording: { subject: 'Ajánlat', body: 'Tisztelt Ügyfelünk! 5 nap múlva lejár. {quoteDate} {grossAmount}' },
    });
    const outcome = await run;
    expect(made[0]?.calls).toHaveLength(2);
    expect(caps[0]!.state().sent).toBe(2);
    expect(outcome.journal.wordings[one.wordings[0]!.key]?.status).toBe('rejected-twice');
  });

  it('stops all further calls when a response comes from a model with no price', async () => {
    const { run, made } = session({ args: args({ maxUsd: 1 }), model: 'claude-mystery-9' });
    const outcome = await run;
    expect(made[0]?.calls).toHaveLength(1);
    expect(outcome.exitCode).toBe(3);
    expect(outcome.lines.find((line) => line.startsWith('STOPPED AT SPENDING CAP:'))).toContain('claude-mystery-9');
    expect(outcome.lines.find((line) => line.startsWith('ACTUAL COST:'))).toMatch(/unknown/);
  });

  it('counts the cost already in the journal toward the cap when it resumes', async () => {
    const journal = fresh();
    // $0.045 already spent: 90000 output tokens at $0.50 per MTok.
    journal.readings[small.readings[0]!.key] = { status: 'ok', reading: { kind: 'accept', asks: '' }, model: HAIKU, usage: usage(0, 90_000) };
    // One Reading left: its estimate fits beside the $0.045, its worst case ($0.008 of output alone) does not.
    const { run, made } = session({ args: args({ maxUsd: 0.05 }), jobs: { readings: small.readings.slice(0, 2), wordings: [] }, journal });
    const outcome = await run;
    expect(made[0]?.calls ?? []).toHaveLength(0);
    expect(outcome.exitCode).toBe(3);
    expect(outcome.lines.find((line) => line.startsWith('STOPPED AT SPENDING CAP:'))).toContain('spent $0.0450 of cap $0.05');
    expect(outcome.lines.find((line) => line.startsWith('ACTUAL COST:'))).toContain('$0.0450 of cap $0.05');
  });
});

describe('what the journal has spent', () => {
  it('counts every call, the answers a later session replaced, and reservations with no usage figure', async () => {
    const one: Jobs = { readings: small.readings.slice(0, 1), wordings: [] };
    const key = one.readings[0]!.key;
    // A first session whose only call failed after it was billed (2000 output tokens = $0.001).
    const journal = fresh();
    journal.readings[key] = { status: 'failed', error: 'refused', model: HAIKU, usage: usage(0, 2000) };
    journal.unitemisedUsd = 0.01;
    expect(journalSpentUsd(journal)).toBeCloseTo(0.011, 12);

    const cap = spendingCap({ capUsd: 1, alreadySpentUsd: journalSpentUsd(journal)! });
    const { transport } = fakeApi(cap, usage(0, 4000));
    const second = await runJobs({ jobs: one, journal, transport, options, save: () => undefined, elapsedMs: () => 1, cap });
    expect(second.readings[key]?.status).toBe('ok');
    // The failed answer is kept: $0.001 + $0.002 + the $0.01 counted at its reservation.
    expect(journalSpentUsd(second)).toBeCloseTo(0.013, 12);
    expect(usageByModel(second)).toEqual({ [HAIKU]: usage(0, 6000) });
  });

  it('has no figure when a model in it has no price', () => {
    const journal = fresh();
    journal.readings['r'] = { status: 'ok', reading: { kind: 'accept', asks: '' }, model: 'claude-mystery-9', usage: usage(1, 1) };
    expect(journalSpentUsd(journal)).toBeUndefined();
  });
});

describe('the dry run', () => {
  it('bounds the whole run by every call at its worst, with a second attempt for every Wording', () => {
    const reading = small.readings[0]!;
    const wording = small.wordings[0]!;
    const readingOnly = worstCaseBound({ readings: [reading], wordings: [] }, options);
    expect(readingOnly.usd).toBeCloseTo(reservationUsd(readingCall(options, reading.input))!, 12);
    expect(readingOnly.calls).toBe(1);
    const wordingOnly = worstCaseBound({ readings: [], wordings: [wording] }, options);
    expect(wordingOnly.calls).toBe(2);
    expect(wordingOnly.usd!).toBeGreaterThan(2 * reservationUsd(wordingCall(options, wording.request))!);
    // At max_tokens 16000, each Haiku 5.5 call can cost at least $0.008 of output alone.
    expect(worstCaseBound(small, options).usd!).toBeGreaterThan(30 * 0.008);
  });

  it('says how the cap compares with the estimate and the worst case', () => {
    const base = { capUsd: 0.5, spentUsd: 0, estimateUsd: 0.1, boundUsd: 3, largestUsd: 0.01, concurrency: 4 };
    expect(capVerdict(base)).toBe(
      'Cap verdict: at the estimate the cap would not stop the run before the end ($0.1400 with 4 calls in flight, of $0.50); in the worst case ($3.00) it would.',
    );
    expect(capVerdict({ ...base, boundUsd: 0.4 })).toBe('Cap verdict: the cap cannot stop this run before the end: even the worst case ($0.40) fits under $0.50.');
    expect(capVerdict({ ...base, estimateUsd: 0.48 })).toBe(
      'Cap verdict: at the estimate the cap would stop the run before the end ($0.5200 with 4 calls in flight, of $0.50).',
    );
    expect(capVerdict({ ...base, spentUsd: 0.45, estimateUsd: 0.1 })).toBe(
      'Cap verdict: a live run would refuse to start: the estimate ($0.1000) plus what the journal has spent ($0.4500) is above the cap ($0.50).',
    );
  });

  it('prints the worst-case bound always, and the cap and its verdict with --max-usd', () => {
    const without = dryRunLines({ jobs: small, options, concurrency: 4, spentUsd: 0 });
    expect(without.some((line) => /^Worst-case upper bound \(cannot be exceeded\): \$\d+\.\d\d for 30 calls/.test(line))).toBe(true);
    expect(without.some((line) => line.startsWith('Cap verdict:'))).toBe(false);
    // 30 calls at about $0.009 each in the worst case is above $0.10; the estimate with 4 calls in flight is not.
    const withCap = dryRunLines({ jobs: small, options, concurrency: 4, spentUsd: 0, capUsd: 0.1 });
    expect(withCap).toContain('Spending cap (--max-usd): $0.10');
    expect(withCap.some((line) => line.startsWith('Cap verdict: at the estimate the cap would not stop the run before the end'))).toBe(true);
  });
});
