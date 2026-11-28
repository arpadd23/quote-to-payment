import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { Model } from '../core/index';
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
    // The real run of 2026-11-28 (docs/measured.md).
    expect(hu.source).toEqual({ kind: 'recorded', recordedOn: '2026-11-28', model: 'claude-haiku-5-5', costUsd: expect.closeTo(0.1559, 4) });

    // The Reading is the recorded one, word for word; the Cast-labels stand-in answers with empty asks.
    const committed = parseRecording(COMMITTED_RECORDINGS['./recorded/hu.json']);
    const recorded = committed.readings.find((r) => r.request.replyText === reply.text && r.request.quoteTitle === quoteTitle);
    expect(recorded?.reading.asks).not.toBe('');
    await expect(hu.model.read({ replyText: reply.text, quoteTitle, language: 'hu' })).resolves.toEqual(recorded!.reading);
    // And a Wording is the model's, not the core's standard one: the stand-in writes none.
    const asked = committed.wordings[0]!;
    await expect(hu.model.word(asked.request)).resolves.toEqual(asked.wording);

    const footer = footerText('hu', hu.source);
    expect(footer).toContain('2026. november 28.');
    expect(footer).toContain('claude-haiku-5-5');
    expect(footer).toContain('0,16 USD');
    expect(footer).not.toContain(strings.hu.footer.sourceCastLabels);
  });

  it('with today’s committed recording, the page asks the recording for nothing it lacks over the three weeks, and the Wording check rejects none of the recorded Wordings it replays, however the visitor decides', async () => {
    for (const decide of [true, false]) {
      const label = `deciding as the Cast: ${decide}`;
      const ledger = await playedOn(chooseModel('hu').model, decide);
      expect(ledger.filter((e) => e.type === 'reading-failed' || e.type === 'model-failed'), label).toEqual([]);
      expect(ledger.filter((e) => e.type === 'wording-rejected'), label).toEqual([]);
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
