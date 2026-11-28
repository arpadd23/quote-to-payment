import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { checkWording } from '../core/index';
import type { Model, Wording, WordingRequest } from '../core/index';
import { cast } from '../demo/cast';
import { castLabels } from '../demo/cast-labels';
import { startDemo } from '../demo/driver';
import { playToTheEnd } from '../demo/test-play';
import { COMMITTED_RECORDINGS, demoModel } from '../model/index';
import { emptyRecording, parseRecording } from '../model/recorded';
import type { Recording } from '../model/recorded';
import { Footer } from './components/Closing';
import type { Language } from './model';
import { chooseModel, pageChoice, type DemoModelChoice } from './model-source';
import { strings } from './strings';

const reply = cast.quotes[0]!.replies[0]!;
const quoteTitle = cast.quotes[0]!.title;

/** A small recording, as `npm run record` would write one, with one Reading in it. */
function fakeRecording(language: Language): Recording {
  const base = emptyRecording(language);
  return {
    ...base,
    meta: {
      ...base.meta,
      source: 'recorded',
      transport: 'fake',
      recordedOn: '2026-12-01',
      models: { reading: 'model-a', wording: 'model-a' },
      costUsd: 0.37,
    },
    readings: [{ request: { replyText: reply.text, quoteTitle, language }, reading: { kind: 'unclear', asks: 'Recorded.' } }],
    wordings: [],
  };
}

function footerText(lang: Language, source: ReturnType<typeof chooseModel>['source']): string {
  const html = renderToStaticMarkup(createElement(Footer, { locale: { lang }, source, portfolioUrl: 'https://example.test/' }));
  return html.replace(/<[^>]+>/g, '').replaceAll(String.fromCharCode(160), ' ');
}

/** Plays the three weeks on `model`, deciding as the Cast every day or never, and returns the Ledger. */
async function playedOn(model: Model, decide: boolean) {
  const demo = await startDemo({ model, language: 'hu' });
  if (decide) await demo.decideAsCast();
  await playToTheEnd(demo, decide ? () => demo.decideAsCast() : undefined);
  return demo.engine.ledger();
}

describe('the model the page runs on', () => {
  it('with today’s committed recording, the Hungarian page replays the recorded model output, and the footer says so', async () => {
    const hu = chooseModel('hu');
    // The real run of 2026-11-26 (docs/measured.md).
    expect(hu.source).toEqual({ kind: 'recorded', recordedOn: '2026-11-26', model: 'claude-haiku-5-5', costUsd: expect.closeTo(0.1353, 4) });

    // The Reading is the recorded one, word for word; the Cast-labels stand-in answers with empty asks.
    const committed = parseRecording(COMMITTED_RECORDINGS['./recorded/hu.json']);
    const recorded = committed.readings.find((r) => r.request.replyText === reply.text && r.request.quoteTitle === quoteTitle);
    expect(recorded?.reading.asks).not.toBe('');
    await expect(hu.model.read({ replyText: reply.text, quoteTitle, language: 'hu' })).resolves.toEqual(recorded!.reading);
    // And a Wording is the model's, not the core's standard one: the stand-in writes none.
    const asked = committed.wordings[0]!;
    await expect(hu.model.word(asked.request)).resolves.toEqual(asked.wording);

    const footer = footerText('hu', hu.source);
    expect(footer).toContain('2026. november 26.');
    expect(footer).toContain('claude-haiku-5-5');
    expect(footer).toContain('0,14 USD');
    expect(footer).not.toContain(strings.hu.footer.sourceCastLabels);
  });

  it('with today’s committed recording, the page asks the recording for nothing it lacks over the three weeks, however the visitor decides', async () => {
    for (const decide of [true, false]) {
      const failed = (await playedOn(chooseModel('hu').model, decide)).filter((e) => e.type === 'reading-failed' || e.type === 'model-failed');
      expect(failed, `deciding as the Cast: ${decide}`).toEqual([]);
    }
  });

  it('with today’s committed recording, every recorded Wording the Wording check rejects is replayed as wording-rejected, and its step goes out only through a Proposal with the standard Wording, however the visitor decides', async () => {
    // The standard Wording's subject per step, before " – " and the job title.
    const standardSubject: Record<string, string> = {
      'nudge 1': 'Megérkezett az ajánlatunk?',
      'nudge 2': 'Érdeklődés ajánlatunkkal kapcsolatban',
      'nudge 3': 'Aktuális még az ajánlatunk?',
      'reminder 1': 'Fizetési emlékeztető: {invoiceNumber}',
      'reminder 2': 'Lejárt számla: {invoiceNumber}',
    };
    for (const decide of [true, false]) {
      const label = `deciding as the Cast: ${decide}`;
      // The recording, and a note of every Wording it handed out with the request it answered.
      const recorded = chooseModel('hu').model;
      const handedOut: { request: WordingRequest; wording: Wording }[] = [];
      const model: Model = {
        read: (input) => recorded.read(input),
        word: async (request) => {
          const wording = await recorded.word(request);
          handedOut.push({ request, wording });
          return wording;
        },
      };
      const ledger = await playedOn(model, decide);
      const failing = handedOut.filter(({ request, wording }) => !checkWording(wording, request).ok);
      const rejected = ledger.flatMap((e) => (e.type === 'wording-rejected' ? [e] : []));

      expect(failing.length, label).toBeGreaterThan(0);
      expect(rejected.map((e) => e.wording), label).toEqual(failing.map((f) => f.wording));
      expect(new Set(rejected.map((e) => e.problem.code)), label).toEqual(new Set(['earlier-message']));

      const stepOf = (purpose: string, about: string, step: number) => `${purpose} ${about} ${step}`;
      const sentStep = (sent: Extract<(typeof ledger)[number], { type: 'nudge-sent' | 'reminder-sent' }>) =>
        sent.type === 'nudge-sent' ? stepOf('nudge', sent.quoteId, sent.step) : stepOf('reminder', sent.invoiceId, sent.step);
      const proposals = new Map(ledger.flatMap((e) => (e.type === 'proposal-raised' && e.proposal.kind === 'send' ? [[e.proposal.id, e.proposal] as const] : [])));
      for (const [index, entry] of rejected.entries()) {
        const { request } = failing[index]!;
        const step = stepOf(entry.purpose, entry.about, entry.step);
        const proposed = [...proposals.values()].filter((p) => stepOf(p.purpose, p.about, p.step) === step);
        expect(proposed, `${label}, ${step}`).toEqual([
          expect.objectContaining({ reason: 'wording-rejected', wording: expect.objectContaining({ subject: `${standardSubject[`${entry.purpose} ${entry.step}`]} – ${request.jobTitle}` }) }),
        ]);
        // Sent, if at all, only right after the Approver's Decision on that Proposal.
        ledger.forEach((sent, at) => {
          if (sent.type !== 'nudge-sent' && sent.type !== 'reminder-sent') return;
          if (sentStep(sent) !== step) return;
          const before = ledger[at - 1];
          expect(before?.type === 'proposal-decided' && before.proposalId === proposed[0]?.id, `${label}, ${step} sent alone`).toBe(true);
          expect(sent.wording, `${label}, ${step}`).not.toEqual(entry.wording);
        });
      }
    }
  });

  it('with today’s committed recordings, the English page has none of its own: it is the Cast-labels stand-in, and the footer says so', async () => {
    const en = chooseModel('en');
    expect(en.source).toEqual({ kind: 'cast-labels' });
    // The stand-in answers with the Cast's own label.
    await expect(en.model.read({ replyText: reply.text, quoteTitle, language: 'en' })).resolves.toEqual({ kind: reply.kind, asks: '' });
    expect(footerText('en', en.source)).toContain(strings.en.footer.sourceCastLabels);
  });

  it('with a recording for the page’s language, replays it, and the footer carries its date, model and cost', async () => {
    const hu = chooseModel('hu', { './recorded/hu.json': fakeRecording('hu') });
    expect(hu.source).toEqual({ kind: 'recorded', recordedOn: '2026-12-01', model: 'model-a', costUsd: 0.37 });
    await expect(hu.model.read({ replyText: reply.text, quoteTitle, language: 'hu' })).resolves.toEqual({ kind: 'unclear', asks: 'Recorded.' });
    const huFooter = footerText('hu', hu.source);
    expect(huFooter).toContain('2026. december 1.');
    expect(huFooter).toContain('model-a');
    expect(huFooter).toContain('0,37 USD');
    expect(huFooter).not.toContain(strings.hu.footer.sourceCastLabels);

    const en = chooseModel('en', { './recorded/en.json': fakeRecording('en') });
    expect(footerText('en', en.source)).toContain('Recorded on 1 December 2026. Model: model-a. Cost of the run: $0.37.');
  });

  it('ignores a recording made for the other language', () => {
    expect(chooseModel('en', { './recorded/en.json': fakeRecording('hu') }).source).toEqual({ kind: 'cast-labels' });
  });

  it('turns a recording into what the footer says: date, model and cost', () => {
    const model = castLabels();
    const meta = { recordedOn: '2026-11-30', models: { reading: 'model-a', wording: 'model-b' }, costUsd: 0.37 };
    expect(pageChoice({ model, source: { kind: 'recorded', meta } }).source).toEqual({
      kind: 'recorded',
      recordedOn: '2026-11-30',
      model: 'model-a, model-b',
      costUsd: 0.37,
    });
    const same = { ...meta, models: { reading: 'model-a', wording: 'model-a' }, costUsd: null };
    expect(pageChoice({ model, source: { kind: 'recorded', meta: same } }).source).toMatchObject({ model: 'model-a', costUsd: null });
  });

  it('accepts what src/model’s demoModel returns', () => {
    expectTypeOf<ReturnType<typeof demoModel>>().toExtend<DemoModelChoice>();
  });
});
