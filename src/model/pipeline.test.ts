// The whole recording pipeline once, with a scripted fake standing in for a model: the run
// produces a recording, and the recorded Model drives the full demo without a single failed
// Reading or Wording for the requests that were recorded.

import { describe, expect, it } from 'vitest';
import { checkWording } from '../core/index';
import type { Entry } from '../core/index';
import { cast } from '../demo/cast';
import { DEMO_LAST_DAY, startDemo } from '../demo/driver';
import { playToTheEnd } from '../demo/test-play';
import { EVAL_REPLIES_HU } from './eval-replies.hu';
import { parseRecording, readingKey, recordedModel, wordingKey } from './recorded';
import { buildRecording, castJobs, evalJobs, measure, newJournal, renderReport, runJobs } from './run';
import type { Jobs } from './run';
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
    expect(measured.wordings).toMatchObject({ requests: 155, firstTime: 154, afterRetry: 1, leftOut: 0 });
    expect(renderReport(measured)).toContain('| Cast | 33 | 33 | 100.0% |');
  });
});
