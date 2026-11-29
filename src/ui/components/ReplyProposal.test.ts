// The reply card. Its buttons are exactly the verdicts the core accepts for the Quote as it
// stands, in the core's order. For a Reply the model read as accept (ADR 0004) or as decline
// (ADR 0005) it waits for the Approver like any other reply, and the card says why. Rendered to
// HTML and read as text.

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

describe('the reply card for an accept or a decline', () => {
  const decline = (overrides: Partial<ReplyProposalData> = {}) =>
    reply({ reading: { kind: 'decline', asks: 'Nem kéri a munkát.' }, verdicts: ['lose', 'win', 'keep-open'], ...overrides });
  /** A button's label as the notes quote it, with each language's own quotation marks. */
  const quoted = (lang: Language, label: string) => (lang === 'hu' ? `„${label}”` : `“${label}”`);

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

  it.each(LANGS)('%s: on an open Quote, a decline says the AI read it as a refusal and a person must confirm it', (lang) => {
    const t = strings[lang].proposals.reply;
    const text = cardText(lang, decline());
    expect(text).toContain(t.headingDecline);
    expect(text).not.toContain(t.heading);
    expect(text).toContain(t.declineNote);
    expect(text).not.toContain(t.declineNoteLabel);
    expect(text).not.toContain(t.acceptNote);
  });

  it.each(LANGS)('%s: a decline from the hand-written label says a person must confirm without claiming the AI read it', (lang) => {
    const t = strings[lang].proposals.reply;
    const text = cardText(lang, decline({ readingSource: 'cast-labels' }));
    expect(text).toContain(t.headingDecline);
    expect(text).toContain(t.declineNoteLabel);
    expect(text).not.toContain(t.declineNote);
  });

  it.each(LANGS)('%s: the copy names the AI and the person, in plain words, and the card’s own button that confirms the Reading', (lang) => {
    const t = strings[lang].proposals.reply;
    if (lang === 'hu') {
      expect(t.acceptNote).toMatch(/mesterséges intelligencia elfogadásnak olvasta/);
      expect(t.acceptNote).toMatch(/egy ember megerősíti/);
      expect(t.acceptNoteLabel).toMatch(/egy embernek kell megerősítenie/);
      expect(t.declineNote).toMatch(/mesterséges intelligencia elutasításnak olvasta/);
      expect(t.declineNote).toMatch(/egy ember megerősíti/);
      expect(t.declineNoteLabel).toMatch(/egy embernek kell megerősítenie/);
    } else {
      expect(t.acceptNote).toMatch(/The AI read this reply as an acceptance/);
      expect(t.acceptNote).toMatch(/a person at the company confirms it/);
      expect(t.acceptNoteLabel).toMatch(/a person at the company has to confirm it/);
      expect(t.declineNote).toMatch(/The AI read this reply as a refusal/);
      expect(t.declineNote).toMatch(/a person at the company confirms it/);
      expect(t.declineNoteLabel).toMatch(/a person at the company has to confirm it/);
    }
    // The button each note points to is the card's own: win for an accept, lose for a decline.
    expect(t.acceptNote).toContain(quoted(lang, t.win));
    expect(t.acceptNoteLabel).toContain(quoted(lang, t.win));
    expect(t.declineNote).toContain(quoted(lang, t.lose));
    expect(t.declineNoteLabel).toContain(quoted(lang, t.lose));
  });

  it.each(LANGS)('%s: a question keeps the usual heading and neither note', (lang) => {
    const t = strings[lang].proposals.reply;
    const text = cardText(lang, reply({ reading: { kind: 'question', asks: 'Mikor jönnek?' } }));
    expect(text).toContain(t.heading);
    for (const other of [t.acceptNote, t.headingAccept, t.declineNote, t.headingDecline]) expect(text).not.toContain(other);
  });

  it.each(LANGS)('%s: an accept or a decline about a Quote already closed keeps the usual heading and says the Quote is closed', (lang) => {
    const t = strings[lang].proposals.reply;
    for (const kind of ['accept', 'decline'] as const) {
      const text = cardText(lang, reply({ reading: { kind, asks: '' }, quote: { ...reply().quote, status: 'expired' }, verdicts: ['win', 'noted'] }));
      expect(text, kind).toContain(t.heading);
      expect(text, kind).toContain(t.quoteClosed.expired);
      expect(text, kind).not.toContain(t.acceptNote);
      expect(text, kind).not.toContain(t.declineNote);
    }
  });
});
