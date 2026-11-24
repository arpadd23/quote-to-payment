import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { cast } from '../demo/cast';
import { castLabels } from '../demo/cast-labels';
import { demoModel } from '../model/index';
import { emptyRecording } from '../model/recorded';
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
  const html = renderToStaticMarkup(createElement(Footer, { locale: { lang, startDate: cast.company.startDate }, source, portfolioUrl: 'https://example.test/' }));
  return html.replace(/<[^>]+>/g, '').replaceAll(String.fromCharCode(160), ' ');
}

describe('the model the page runs on', () => {
  it('with today’s committed recording, is the Cast-labels stand-in, and the footer says no recording exists', async () => {
    for (const lang of ['hu', 'en'] as const) {
      const choice = chooseModel(lang);
      expect(choice.source).toEqual({ kind: 'cast-labels' });
      // The stand-in answers with the Cast's own label.
      await expect(choice.model.read({ replyText: reply.text, quoteTitle, language: lang })).resolves.toMatchObject({ kind: reply.kind });
      expect(footerText(lang, choice.source)).toContain(strings[lang].footer.sourceCastLabels);
    }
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
