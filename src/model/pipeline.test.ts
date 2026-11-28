// The whole recording pipeline, with a scripted fake standing in for a model: the run
// produces a recording, and the recorded Model drives the engine. Once for the full demo
// without a single failed Reading or Wording; once for a Wording the guard rejected twice
// and a Wording call that failed, which replay as they would have gone live.

import { describe, expect, it } from 'vitest';
import { checkWording } from '../core/index';
import type { Customer, Entry } from '../core/index';
import { advanceTo, customer, quote, setup } from '../core/test-fakes';
import { cast } from '../demo/cast';
import { DEMO_LAST_DAY, startDemo } from '../demo/driver';
import { playToTheEnd } from '../demo/test-play';
import { EVAL_REPLIES_HU } from './eval-replies.hu';
import { parseRecording, readingKey, recordedModel, wordingKey, wordingRequestOf } from './recorded';
import { buildRecording, castJobs, evalJobs, measure, newJournal, renderReport, runJobs } from './run';
import type { Jobs, WordingJob } from './run';
import { scriptedTransport, withConcurrency } from './transport';

const NL = String.fromCharCode(10);

/** Reads like a model that has learned the Cast: its own label, and a plain Wording per purpose. One Wording fails the guard once. */
function fakeModel(jobs: Jobs) {
  let tripped = false;
  return scriptedTransport((call) => {
    if ('kind' in (call.schema['properties'] as object)) {
      const job = jobs.readings.find((candidate) => call.user.includes(candidate.input.replyText));
      return { kind: job?.label ?? 'unclear', asks: 'Az ügyfél válaszolt az ajánlatra.' };
    }
    if (call.user.includes('{invoiceNumber}')) {
      return {
        subject: 'Fizetési emlékeztető',
        body: ['Tisztelt Ügyfelünk!', '', 'Az alábbi számlánk fizetési határideje {daysOverdue} napja lejárt.', '', 'Számlaszám: {invoiceNumber}', 'Fizetési határidő: {dueDate}', 'Még fizetendő: {outstandingAmount}', '', 'Köszönjük!'].join(NL),
      };
    }
    const retried = call.user.includes('elutasította');
    if (!tripped && !retried) {
      tripped = true;
      return { subject: 'Három napja küldtük', body: 'Tisztelt Ügyfelünk!' };
    }
    return {
      subject: 'Ajánlatunkról',
      body: ['Tisztelt Ügyfelünk!', '', 'Szeretnénk érdeklődni, megérkezett-e ajánlatunk.', '', 'Ajánlat kelte: {quoteDate}', 'Bruttó összeg: {grossAmount}', '', 'Köszönjük, és várjuk válaszát.'].join(NL),
    };
  });
}

describe('the recording pipeline, end to end with a fake model', () => {
  it('records the Cast, and the recording drives the whole demo with no failed Reading or Wording', async () => {
    const castSide = castJobs(cast, 'hu');
    const jobs: Jobs = { readings: [...castSide.readings, ...evalJobs(EVAL_REPLIES_HU, 'hu')], wordings: castSide.wordings };
    const fake = fakeModel(jobs);

    const journal = await runJobs({
      jobs,
      journal: newJournal({ language: 'hu', transport: 'fake', readingModel: 'claude-opus-5-5', wordingModel: 'claude-opus-5-5', effort: 'medium' }, '2026-12-01T09:00:00.000Z'),
      transport: withConcurrency(fake, 4),
      options: { readingModel: 'claude-opus-5-5', wordingModel: 'claude-opus-5-5', effort: 'medium' },
      save: () => undefined,
      elapsedMs: () => 90_000,
    });
    const recording = parseRecording(JSON.parse(JSON.stringify(buildRecording(journal, castSide))));
    expect(recording.readings).toHaveLength(33);
    expect(recording.wordings).toHaveLength(155);
    expect(fake.calls).toHaveLength(33 + EVAL_REPLIES_HU.length + 155 + 1);

    for (const entry of recording.wordings) expect(checkWording(entry.wording, entry.request), wordingKey(entry.request)).toEqual({ ok: true });

    const asked = { readings: new Set<string>(), wordings: new Set<string>() };
    const replay = recordedModel(recording);
    const demo = await startDemo({
      language: 'hu',
      model: {
        read: (input) => (asked.readings.add(readingKey(input)), replay.read(input)),
        word: (request) => (asked.wordings.add(wordingKey(request)), replay.word(request)),
      },
    });
    await demo.decideAsCast();
    await playToTheEnd(demo, () => demo.decideAsCast());

    const entries: readonly Entry[] = demo.engine.ledger();
    expect(demo.engine.view().day).toBe(DEMO_LAST_DAY);
    expect(entries.filter((entry) => entry.type === 'model-failed' || entry.type === 'reading-failed')).toEqual([]);
    expect(entries.filter((entry) => entry.type === 'wording-rejected')).toEqual([]);
    expect(asked.readings.size).toBe(33);
    expect(asked.wordings.size).toBeGreaterThan(20);

    const measured = measure(journal, jobs);
    expect(measured.readings.cast.accuracy).toBe(1);
    expect(measured.wordings).toMatchObject({ requests: 155, firstTime: 154, afterRetry: 1, rejectedTwice: 0 });
    expect(renderReport(measured)).toContain('| Cast | 33 | 33 | 100.0% |');
  });
});

describe('a Wording the guard rejected twice, and a Wording call that failed, recorded and replayed', () => {
  const title = 'Split klíma telepítése';
  const rejectedFor = customer({ id: 'C-1', name: 'Kovács Péter' });
  const failedFor = customer({ id: 'C-2', name: 'Szabó Anna', email: 'szabo.anna@ugyfel.example' });
  /** Nudge step one for a Quote with `title`, as the engine asks for it. */
  const nudgeOne = (who: Customer, ref: string): WordingJob => {
    const request = wordingRequestOf({ purpose: 'nudge', step: 1, customer: { name: who.name, kind: who.kind }, jobTitle: title, language: 'hu' });
    return { key: wordingKey(request), ref, request };
  };
  /** A Nudge with a digit of its own, so the Wording check rejects it: a different one on the second attempt. */
  const withDigit = (days: string) => ({
    subject: 'Ajánlatunkról',
    body: [`Tisztelt ${rejectedFor.name}!`, '', `Ajánlatunk ${days} napig érvényes.`, '', 'Ajánlat kelte: {quoteDate}', 'Bruttó összeg: {grossAmount}'].join(NL),
  });
  const standardSubject = `Megérkezett az ajánlatunk? – ${title}`;

  it('replays the rejected Wording as a wording-rejected Proposal with the standard Wording, never alone though nudge-1 goes alone, and the failed call as model-failed, as live', async () => {
    const jobs: Jobs = { readings: [], wordings: [nudgeOne(rejectedFor, 'Q-1 nudge 1'), nudgeOne(failedFor, 'Q-2 nudge 1')] };
    const fake = scriptedTransport((call) => {
      if (call.user.includes(failedFor.name)) return new Error('overloaded');
      return withDigit(call.user.includes('elutasította') ? '30' : '14');
    });
    const journal = await runJobs({
      jobs,
      journal: newJournal({ language: 'hu', transport: 'fake', readingModel: 'claude-opus-5-5', wordingModel: 'claude-opus-5-5', effort: 'medium' }, '2026-12-01T09:00:00.000Z'),
      transport: fake,
      options: { readingModel: 'claude-opus-5-5', wordingModel: 'claude-opus-5-5', effort: 'medium' },
      save: () => undefined,
      elapsedMs: () => 1000,
    });
    const recording = parseRecording(JSON.parse(JSON.stringify(buildRecording(journal, jobs))));
    expect(fake.calls).toHaveLength(3);
    expect(recording.meta.counts).toEqual({ readings: 0, wordings: 1, wordingsLeftOut: 1, wordingsRejectedTwice: 1 });

    const { engine, mail } = setup({ model: recordedModel(recording), alone: ['nudge-1'] });
    await engine.sendQuote(quote('Q-1', { customer: rejectedFor, title }));
    await engine.sendQuote(quote('Q-2', { customer: failedFor, title }));
    await advanceTo(engine, 2);
    const ledger = engine.ledger();

    // The Wording rejected twice: the check rejects the recorded last attempt again, and the step waits for the Approver.
    expect(ledger.filter((entry) => entry.type === 'wording-rejected')).toEqual([
      expect.objectContaining({ purpose: 'nudge', about: 'Q-1', step: 1, wording: withDigit('30'), problem: { code: 'digit', found: '30' } }),
    ]);
    const proposals = engine.view().proposals.filter((proposal) => proposal.kind === 'send');
    expect(proposals).toEqual([expect.objectContaining({ about: 'Q-1', step: 1, status: 'waiting', reason: 'wording-rejected', wording: expect.objectContaining({ subject: standardSubject }) })]);
    expect(mail.sent.filter((message) => message.to === rejectedFor.email)).toEqual([]);

    // The failed call: model-failed and the standard Wording, and nudge-1 goes alone, as for any Model failure.
    expect(ledger.filter((entry) => entry.type === 'model-failed')).toEqual([expect.objectContaining({ purpose: 'nudge', about: 'Q-2', step: 1 })]);
    expect(mail.sent).toEqual([expect.objectContaining({ to: failedFor.email, subject: standardSubject })]);
  });
});
