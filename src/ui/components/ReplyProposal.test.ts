// The reply card. Its buttons are exactly the verdicts the core accepts for the Quote as it
// stands. For a Reply the model read as accept, since ADR 0004 it waits for the Approver like any
// other reply, and the card says why. Rendered to HTML and read as text.

import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Language, ReplyProposalData } from '../model';
import { strings } from '../strings';
import { ReplyProposal } from './Proposals';

const LANGS: Language[] = ['hu', 'en'];

function reply(overrides: Partial<ReplyProposalData> = {}): ReplyProposalData {
  return {
    kind: 'reply',
    id: 'P-1',
    raisedOn: 3,
    quote: { id: 'Q-20', customer: 'Minta Kft.', title: 'split klíma telepítése', netAmount: 100_000, grossAmount: 127_000, status: 'open' },
    replyText: 'Rendben, kérjük a munkát.',
    reading: { kind: 'accept', asks: 'Megrendeli a munkát.' },
    readingSource: 'model',
    instructionAttempt: false,
    verdicts: ['win', 'lose', 'keep-open'],
    ...overrides,
  };
}

function markup(lang: Language, data: ReplyProposalData): string {
  return renderToStaticMarkup(
    h(ReplyProposal, {
      locale: { lang, startDate: '2026-06-01' },
      data,
      busy: false,
      onDecide: () => undefined,
      vatPercent: 27,
      agreedText: '',
      onAgreedNetChange: () => undefined,
    }),
  );
}

/** The card's text, with the markup and the no-break spaces taken out. */
function cardText(lang: Language, data: ReplyProposalData): string {
  return markup(lang, data)
    .replace(/<[^>]+>/g, ' ')
    .replaceAll('&quot;', '"')
    .replaceAll(String.fromCharCode(160), ' ');
}

/** The card's buttons in order, each as its class and its text. */
function buttons(lang: Language, data: ReplyProposalData): [string, string][] {
  return [...markup(lang, data).matchAll(/<button[^>]*class="([^"]*)"[^>]*>([^<]*)<[/]button>/g)].map((m) => [m[1] ?? '', m[2] ?? '']);
}

describe('the reply card offers exactly the verdicts the core accepts', () => {
  // As the core's view gives them for each status (the table in docs/core-interface.md, "Replies").
  const CASES = [
    ['open', ['win', 'lose', 'keep-open']],
    ['expired', ['win', 'noted']],
    ['won', ['noted']],
    ['lost', ['noted']],
  ] as const;
  const NOTED = { hu: 'Tudomásul vettem', en: 'Noted' };

  for (const lang of LANGS) {
    const t = strings[lang].proposals.reply;
    const label = { win: t.win, lose: t.lose, 'keep-open': t.keepOpen, noted: NOTED[lang] };

    it.each(CASES)(`${lang}: for a Quote that is %s, one button per verdict in that order, the first primary and the rest quiet`, (status, verdicts) => {
      const data = reply({ quote: { ...reply().quote, status }, verdicts });
      expect(buttons(lang, data)).toEqual(verdicts.map((verdict, i) => [i === 0 ? 'btn btn--primary' : 'btn btn--quiet', label[verdict]]));
    });

    it.each(CASES)(`${lang}: for a Quote that is %s, the agreed net Amount field is there only with win`, (status, verdicts) => {
      const html = markup(lang, reply({ quote: { ...reply().quote, status }, verdicts }));
      const withWin = verdicts.some((verdict) => verdict === 'win');
      expect(html.includes('class="agreed"')).toBe(withWin);
      expect(html.includes(t.agreedLabel)).toBe(withWin);
    });
  }
});

describe('the reply card for an accept', () => {
  it.each(LANGS)('%s: on an open Quote, says the AI read it as an acceptance and a person must confirm, with the usual verdicts', (lang) => {
    const t = strings[lang].proposals.reply;
    const text = cardText(lang, reply());
    expect(text).toContain(t.headingAccept);
    expect(text).not.toContain(t.heading);
    expect(text).toContain(t.acceptNote);
    expect(text).not.toContain(t.acceptNoteLabel);
    for (const verdict of [t.win, t.lose, t.keepOpen]) expect(text).toContain(verdict);
  });

  it.each(LANGS)('%s: from the hand-written label, says a person must confirm without claiming the AI read it', (lang) => {
    const t = strings[lang].proposals.reply;
    const text = cardText(lang, reply({ readingSource: 'cast-labels' }));
    expect(text).toContain(t.headingAccept);
    expect(text).toContain(t.acceptNoteLabel);
    expect(text).not.toContain(t.acceptNote);
  });

  it.each(LANGS)('%s: the copy names the AI and the person, in plain words', (lang) => {
    const t = strings[lang].proposals.reply;
    if (lang === 'hu') {
      expect(t.acceptNote).toMatch(/mesterséges intelligencia elfogadásnak olvasta/);
      expect(t.acceptNote).toMatch(/egy ember megerősíti/);
      expect(t.acceptNoteLabel).toMatch(/egy embernek kell megerősítenie/);
    } else {
      expect(t.acceptNote).toMatch(/The AI read this reply as an acceptance/);
      expect(t.acceptNote).toMatch(/a person at the company confirms it/);
      expect(t.acceptNoteLabel).toMatch(/a person at the company has to confirm it/);
    }
    // The win button the note points to is the card's own.
    expect(t.acceptNote).toContain(t.win);
    expect(t.acceptNoteLabel).toContain(t.win);
  });

  it.each(LANGS)('%s: a question keeps the usual heading and no accept note', (lang) => {
    const t = strings[lang].proposals.reply;
    const text = cardText(lang, reply({ reading: { kind: 'question', asks: 'Mikor jönnek?' } }));
    expect(text).toContain(t.heading);
    expect(text).not.toContain(t.acceptNote);
    expect(text).not.toContain(t.headingAccept);
  });

  it.each(LANGS)('%s: an accept about a Quote already closed keeps the usual heading and says the Quote is closed', (lang) => {
    const t = strings[lang].proposals.reply;
    const text = cardText(lang, reply({ quote: { ...reply().quote, status: 'expired' }, verdicts: ['win', 'noted'] }));
    expect(text).toContain(t.heading);
    expect(text).toContain(t.quoteClosed.expired);
    expect(text).not.toContain(t.acceptNote);
  });
});
