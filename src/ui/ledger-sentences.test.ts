import { describe, expect, it } from 'vitest';
import { ledgerSentence, refusalSentence } from './ledger-sentences';
import type { InvoiceRef, LedgerItem, LedgerItemType, Locale, MessageContent, QuoteRef } from './model';
import { plainText, type Part } from './rich';

const NBSP = String.fromCharCode(160);
const hu: Locale = { lang: 'hu', startDate: '2026-06-01' };
const en: Locale = { lang: 'en', startDate: '2026-06-01' };

const quote: QuoteRef = {
  id: 'Q-16',
  customer: 'Mosolyív Fogászat Kft.',
  title: 'a váróterem és a recepció klímájának cseréje',
};
const invoice: InvoiceRef = {
  number: 'HK-2026-00031',
  quoteId: 'Q-09',
  customer: 'Kakukkfű Bisztró Kft.',
  title: 'a vendégtér két régi klímájának cseréje',
};
const message: MessageContent = { to: 'a@b.example', subject: 's', subjectTemplate: 's', template: 't', slots: {}, signature: 'x' };
const base = { seq: 1, day: 3 };

function say(item: LedgerItem, locale: Locale): string {
  return plainText(ledgerSentence(item, locale)).split(NBSP).join(' ');
}

function monoParts(parts: Part[]): string[] {
  return parts.flatMap((part) => (typeof part === 'string' ? [] : [part.mono.split(NBSP).join(' ')]));
}

// One case per Ledger item type, with the sentence expected in each language.
const cases: { item: LedgerItem; hu: string; en: string }[] = [
  {
    item: { ...base, type: 'ledger-opened', alone: [] },
    hu: 'Megnyílt a főkönyv. Kezdetben minden üzenet jóváhagyást kér.',
    en: 'The ledger opened. At first every message asks first.',
  },
  {
    item: { ...base, type: 'day-started' },
    hu: 'Reggeli futás: a rendszer átnézte, mi esedékes.',
    en: 'Morning run: the system checked what is due.',
  },
  {
    item: { ...base, type: 'quote-sent', quote, grossAmount: 942_823 },
    hu: 'Árajánlat ment ki Mosolyív Fogászat Kft. részére: a váróterem és a recepció klímájának cseréje, bruttó 942 823 Ft.',
    en: 'Quote sent to Mosolyív Fogászat Kft.: a váróterem és a recepció klímájának cseréje, HUF 942,823 gross.',
  },
  {
    item: { ...base, type: 'quote-expired', quote },
    hu: 'Lejárt egy árajánlat: a váróterem és a recepció klímájának cseréje (Mosolyív Fogászat Kft.).',
    en: 'A quote expired: a váróterem és a recepció klímájának cseréje (Mosolyív Fogászat Kft.).',
  },
  {
    item: { ...base, type: 'quote-lost', quote },
    hu: 'Elveszett egy árajánlat: a váróterem és a recepció klímájának cseréje (Mosolyív Fogászat Kft.).',
    en: 'A quote was lost: a váróterem és a recepció klímájának cseréje (Mosolyív Fogászat Kft.).',
  },
  {
    item: { ...base, type: 'reading-failed', quote },
    hu: 'A válasz fajtáját nem sikerült megállapítani, ezért a rendszer nem egyértelműnek vette: a váróterem és a recepció klímájának cseréje (Mosolyív Fogászat Kft.).',
    en: 'The kind of reply could not be told, so the system treated it as unclear: a váróterem és a recepció klímájának cseréje (Mosolyív Fogászat Kft.).',
  },
  {
    item: { ...base, type: 'reply-received', quote, kind: 'question', readingSource: 'model' },
    hu: 'Válasz érkezett Mosolyív Fogászat Kft. részéről: a váróterem és a recepció klímájának cseréje. A modell szerint: kérdés.',
    en: 'Reply from Mosolyív Fogászat Kft. about a váróterem és a recepció klímájának cseréje. The model reads it as: question.',
  },
  {
    item: { ...base, type: 'quote-won', quote, grossAmount: 942_823 },
    hu: 'Megnyert árajánlat, munka nyílt: a váróterem és a recepció klímájának cseréje (Mosolyív Fogászat Kft.), bruttó 942 823 Ft.',
    en: 'Quote won and a job opened: a váróterem és a recepció klímájának cseréje (Mosolyív Fogászat Kft.), HUF 942,823 gross.',
  },
  {
    item: { ...base, type: 'model-failed', category: 'nudge-1', about: quote },
    hu: 'A modell nem adott szöveget, ezért a beépített alapszöveg került be: első ajánlat-emlékeztető, Mosolyív Fogászat Kft.',
    en: 'The model gave no text, so the built-in standard text was used: first quote follow-up, Mosolyív Fogászat Kft.',
  },
  {
    item: { ...base, type: 'wording-rejected', category: 'reminder-2', about: invoice, problem: { code: 'percent', found: '10%' } },
    hu: 'A modell szövegét a rendszer visszadobta, mert a szövegben százalék áll („10%”), és az alapszöveggel kér jóváhagyást: második fizetési emlékeztető, Kakukkfű Bisztró Kft.',
    en: 'The system turned down the model’s text because the text contains a percentage (“10%”), and asks first with the standard text: second payment reminder, Kakukkfű Bisztró Kft.',
  },
  {
    item: { ...base, type: 'mail-failed', category: 'nudge-2', about: quote },
    hu: 'A levelet nem sikerült elküldeni, ezért jóváhagyásra vár: második ajánlat-emlékeztető, Mosolyív Fogászat Kft.',
    en: 'The message could not be sent, so it waits for your approval: second quote follow-up, Mosolyív Fogászat Kft.',
  },
  {
    item: { ...base, type: 'nudge-sent', category: 'nudge-2', quote, message },
    hu: 'Kiment Mosolyív Fogászat Kft. részére: második ajánlat-emlékeztető, a váróterem és a recepció klímájának cseréje.',
    en: 'Sent to Mosolyív Fogászat Kft.: second quote follow-up, a váróterem és a recepció klímájának cseréje.',
  },
  {
    item: { ...base, type: 'proposal-raised', proposal: { kind: 'send', category: 'nudge-3', about: quote } },
    hu: 'Javaslat vár rád: harmadik ajánlat-emlékeztető, Mosolyív Fogászat Kft.',
    en: 'Waiting for you: third quote follow-up to Mosolyív Fogászat Kft.',
  },
  {
    item: {
      ...base,
      type: 'proposal-decided',
      proposal: { kind: 'reply', quote },
      verdict: { kind: 'reply', verdict: 'win', agreedNetAmount: 527_760 },
    },
    hu: 'Megnyertnek jelölted, megegyezett nettó 527 760 Ft: a váróterem és a recepció klímájának cseréje (Mosolyív Fogászat Kft.).',
    en: 'You marked it won at an agreed HUF 527,760 net: a váróterem és a recepció klímájának cseréje (Mosolyív Fogászat Kft.).',
  },
  {
    item: { ...base, type: 'category-promoted', category: 'nudge-1' },
    hu: 'Ezentúl magától megy: első ajánlat-emlékeztető.',
    en: 'From now on it goes alone: first quote follow-up.',
  },
  {
    item: { ...base, type: 'category-demoted', category: 'reminder-1' },
    hu: 'Visszavetted, ismét jóváhagyást kér: első fizetési emlékeztető.',
    en: 'You took it back; it asks first again: first payment reminder.',
  },
  {
    item: {
      ...base,
      type: 'proposal-withdrawn',
      proposal: { kind: 'send', category: 'nudge-3', about: quote },
      reason: 'reply-received',
    },
    hu: 'Visszavont javaslat, mert válasz érkezett: harmadik ajánlat-emlékeztető, Mosolyív Fogászat Kft.',
    en: 'Proposal withdrawn because a reply arrived: third quote follow-up to Mosolyív Fogászat Kft.',
  },
  {
    item: { ...base, type: 'invoice-issued', invoice, grossAmount: 1_433_513, dueOn: 1 },
    hu: 'Elkészült a munka, számla készült: HK-2026-00031, Kakukkfű Bisztró Kft., bruttó 1 433 513 Ft, fizetési határidő 2026. június 2.',
    en: 'Job done and invoice issued: HK-2026-00031, Kakukkfű Bisztró Kft., HUF 1,433,513 gross, due 2 June 2026.',
  },
  {
    item: { ...base, type: 'reminder-sent', category: 'reminder-1', invoice, message },
    hu: 'Kiment Kakukkfű Bisztró Kft. részére: első fizetési emlékeztető, számla: HK-2026-00031.',
    en: 'Sent to Kakukkfű Bisztró Kft.: first payment reminder, invoice HK-2026-00031.',
  },
  {
    item: { ...base, type: 'payment-received', invoice, amount: 700_000, outstandingAfter: 733_513 },
    hu: 'Befizetés érkezett Kakukkfű Bisztró Kft. részéről: 700 000 Ft. A számlán (HK-2026-00031) még 733 513 Ft van hátra.',
    en: 'Payment from Kakukkfű Bisztró Kft.: HUF 700,000. Invoice HK-2026-00031 still has HUF 733,513 to pay.',
  },
  {
    item: { ...base, type: 'invoice-written-off', invoice, amount: 733_513 },
    hu: 'Leírt összeg: 733 513 Ft, számla: HK-2026-00031 (Kakukkfű Bisztró Kft.).',
    en: 'Written off: HUF 733,513, invoice HK-2026-00031 (Kakukkfű Bisztró Kft.).',
  },
];

describe('ledgerSentence', () => {
  it('has a case here for every Ledger item type', () => {
    const covered = new Set(cases.map((c) => c.item.type));
    const all: Record<LedgerItemType, true> = {
      'ledger-opened': true,
      'day-started': true,
      'quote-sent': true,
      'quote-expired': true,
      'quote-lost': true,
      'reading-failed': true,
      'reply-received': true,
      'quote-won': true,
      'model-failed': true,
      'wording-rejected': true,
      'nudge-sent': true,
      'proposal-raised': true,
      'proposal-decided': true,
      'category-promoted': true,
      'category-demoted': true,
      'proposal-withdrawn': true,
      'mail-failed': true,
      'invoice-written-off': true,
      'invoice-issued': true,
      'reminder-sent': true,
      'payment-received': true,
    };
    expect([...covered].sort()).toEqual(Object.keys(all).sort());
  });

  for (const c of cases) {
    it(`says ${c.item.type} in Hungarian`, () => expect(say(c.item, hu)).toBe(c.hu));
    it(`says ${c.item.type} in English`, () => expect(say(c.item, en)).toBe(c.en));
  }

  it('prints Amounts, dates and invoice numbers as mono parts, and nothing else', () => {
    const issued: LedgerItem = { ...base, type: 'invoice-issued', invoice, grossAmount: 1_433_513, dueOn: 1 };
    expect(monoParts(ledgerSentence(issued, hu))).toEqual(['HK-2026-00031', '1 433 513 Ft', '2026. június 2.']);
    const sent: LedgerItem = { ...base, type: 'nudge-sent', category: 'nudge-1', quote, message };
    expect(monoParts(ledgerSentence(sent, en))).toEqual([]);
  });

  it('names the Categories that go alone from the start', () => {
    const opened: LedgerItem = { ...base, type: 'ledger-opened', alone: ['nudge-1', 'reminder-1'] };
    expect(say(opened, hu)).toBe(
      'Megnyílt a főkönyv. Kezdettől magától megy: első ajánlat-emlékeztető, első fizetési emlékeztető.',
    );
  });

  it('says a Reading that is the Cast’s hand-written label as a label, not as a model’s', () => {
    const labelled: LedgerItem = { ...base, type: 'reply-received', quote, kind: 'counter', readingSource: 'cast-labels' };
    expect(say(labelled, hu)).toBe(
      'Válasz érkezett Mosolyív Fogászat Kft. részéről: a váróterem és a recepció klímájának cseréje. A demó címkéje szerint: ellenajánlat.',
    );
    expect(say(labelled, en)).toBe(
      'Reply from Mosolyív Fogászat Kft. about a váróterem és a recepció klímájának cseréje. Labelled in the demo data as: counter-offer.',
    );
  });

  it('says why a Proposal was withdrawn for every reason the core gives', () => {
    const withdrawn = (reason: Extract<LedgerItem, { type: 'proposal-withdrawn' }>['reason']): LedgerItem => ({
      ...base,
      type: 'proposal-withdrawn',
      proposal: { kind: 'send', category: 'reminder-1', about: invoice },
      reason,
    });
    expect(say(withdrawn('invoice-paid'), hu)).toBe(
      'Visszavont javaslat, mert a számlát kifizették: első fizetési emlékeztető, Kakukkfű Bisztró Kft.',
    );
    expect(say(withdrawn('escalation-raised'), en)).toBe(
      'Proposal withdrawn because the invoice now needs a collection decision: first payment reminder to Kakukkfű Bisztró Kft.',
    );
    expect(say(withdrawn('run-broken'), hu)).toBe(
      'Visszavont javaslat, mert megszakadt a szerkesztés nélküli jóváhagyások sora: első fizetési emlékeztető, Kakukkfű Bisztró Kft.',
    );
  });

  it('credits a Decision taken before the demo to the company’s owner, not to the visitor', () => {
    const before = { seq: 1, day: -3, beforeDemo: true };
    const decided: LedgerItem = {
      ...before,
      type: 'proposal-decided',
      proposal: { kind: 'send', category: 'nudge-1', about: quote },
      verdict: { kind: 'send', verdict: 'approve' },
    };
    expect(say(decided, hu)).toBe('A cég vezetője jóváhagyta: első ajánlat-emlékeztető, Mosolyív Fogászat Kft.');
    expect(say(decided, en)).toBe('The owner approved: first quote follow-up to Mosolyív Fogászat Kft.');
    const won: LedgerItem = {
      ...before,
      type: 'proposal-decided',
      proposal: { kind: 'reply', quote },
      verdict: { kind: 'reply', verdict: 'win', agreedNetAmount: 440_640 },
    };
    expect(say(won, hu)).toBe(
      'A cég vezetője megnyertnek jelölte, megegyezett nettó 440 640 Ft: a váróterem és a recepció klímájának cseréje (Mosolyív Fogászat Kft.).',
    );
    const noted: LedgerItem = { ...before, type: 'proposal-decided', proposal: { kind: 'reply', quote }, verdict: { kind: 'reply', verdict: 'noted' } };
    expect(say(noted, hu)).toBe('A cég vezetője tudomásul vette: a váróterem és a recepció klímájának cseréje (Mosolyív Fogászat Kft.).');
    expect(say(noted, en)).toBe('The owner noted it: a váróterem és a recepció klímájának cseréje (Mosolyív Fogászat Kft.).');
    const raised: LedgerItem = { ...before, type: 'proposal-raised', proposal: { kind: 'promote', category: 'nudge-2', cleanRun: 5 } };
    expect(say(raised, hu)).toBe('Javaslat került a cég vezetője elé: második ajánlat-emlékeztető mehet-e magától.');
    expect(say(raised, en)).toBe('A proposal went to the owner: whether the second quote follow-up may go alone.');
  });

  it('says a payment that settles the invoice in full', () => {
    const paid: LedgerItem = { ...base, type: 'payment-received', invoice, amount: 733_513, outstandingAfter: 0 };
    expect(say(paid, hu)).toBe(
      'Befizetés érkezett Kakukkfű Bisztró Kft. részéről: 733 513 Ft. A számla (HK-2026-00031) ki van egyenlítve.',
    );
    expect(say(paid, en)).toBe('Payment from Kakukkfű Bisztró Kft.: HUF 733,513. Invoice HK-2026-00031 is paid in full.');
  });

  describe('every verdict on every kind of Proposal', () => {
    const verdicts: { item: LedgerItem; hu: string; en: string }[] = [
      {
        item: {
          ...base,
          type: 'proposal-decided',
          proposal: { kind: 'send', category: 'nudge-1', about: quote },
          verdict: { kind: 'send', verdict: 'approve' },
        },
        hu: 'Jóváhagytad: első ajánlat-emlékeztető, Mosolyív Fogászat Kft.',
        en: 'You approved: first quote follow-up to Mosolyív Fogászat Kft.',
      },
      {
        item: {
          ...base,
          type: 'proposal-decided',
          proposal: { kind: 'send', category: 'nudge-1', about: quote },
          verdict: { kind: 'send', verdict: 'approve', edited: { subject: 'a', body: 'b' } },
        },
        hu: 'Szerkesztve hagytad jóvá: első ajánlat-emlékeztető, Mosolyív Fogászat Kft.',
        en: 'You approved with edits: first quote follow-up to Mosolyív Fogászat Kft.',
      },
      {
        item: {
          ...base,
          type: 'proposal-decided',
          proposal: { kind: 'send', category: 'reminder-1', about: invoice },
          verdict: { kind: 'send', verdict: 'reject' },
        },
        hu: 'Nem küldted el: első fizetési emlékeztető, Kakukkfű Bisztró Kft.',
        en: 'You chose not to send: first payment reminder to Kakukkfű Bisztró Kft.',
      },
      {
        item: {
          ...base,
          type: 'proposal-decided',
          proposal: { kind: 'reply', quote },
          verdict: { kind: 'reply', verdict: 'keep-open' },
        },
        hu: 'Nyitva hagytad: a váróterem és a recepció klímájának cseréje (Mosolyív Fogászat Kft.).',
        en: 'You kept it open: a váróterem és a recepció klímájának cseréje (Mosolyív Fogászat Kft.).',
      },
      {
        item: {
          ...base,
          type: 'proposal-decided',
          proposal: { kind: 'reply', quote },
          verdict: { kind: 'reply', verdict: 'lose' },
        },
        hu: 'Elveszettnek jelölted: a váróterem és a recepció klímájának cseréje (Mosolyív Fogászat Kft.).',
        en: 'You marked it lost: a váróterem és a recepció klímájának cseréje (Mosolyív Fogászat Kft.).',
      },
      {
        item: {
          ...base,
          type: 'proposal-decided',
          proposal: { kind: 'reply', quote },
          verdict: { kind: 'reply', verdict: 'noted' },
        },
        hu: 'Tudomásul vetted: a váróterem és a recepció klímájának cseréje (Mosolyív Fogászat Kft.).',
        en: 'Noted: a váróterem és a recepció klímájának cseréje (Mosolyív Fogászat Kft.).',
      },
      {
        item: {
          ...base,
          type: 'proposal-decided',
          proposal: { kind: 'escalate', invoice },
          verdict: { kind: 'escalate', verdict: 'hand-over' },
        },
        hu: 'Behajtásra adtad: HK-2026-00031 (Kakukkfű Bisztró Kft.).',
        en: 'You handed it over for collection: HK-2026-00031 (Kakukkfű Bisztró Kft.).',
      },
      {
        item: {
          ...base,
          type: 'proposal-decided',
          proposal: { kind: 'escalate', invoice },
          verdict: { kind: 'escalate', verdict: 'write-off' },
        },
        hu: 'Leírtad: HK-2026-00031 (Kakukkfű Bisztró Kft.).',
        en: 'You wrote it off: HK-2026-00031 (Kakukkfű Bisztró Kft.).',
      },
      {
        item: {
          ...base,
          type: 'proposal-decided',
          proposal: { kind: 'escalate', invoice },
          verdict: { kind: 'escalate', verdict: 'wait' },
        },
        hu: 'Még vársz vele: HK-2026-00031 (Kakukkfű Bisztró Kft.).',
        en: 'You chose to wait: HK-2026-00031 (Kakukkfű Bisztró Kft.).',
      },
      {
        item: {
          ...base,
          type: 'proposal-decided',
          proposal: { kind: 'overpayment', invoice, excess: 1_379 },
          verdict: { kind: 'overpayment', verdict: 'refund' },
        },
        hu: 'Visszautalod a többletet: 1 379 Ft (Kakukkfű Bisztró Kft.).',
        en: 'You will refund the excess: HUF 1,379 (Kakukkfű Bisztró Kft.).',
      },
      {
        item: {
          ...base,
          type: 'proposal-decided',
          proposal: { kind: 'overpayment', invoice, excess: 1_379 },
          verdict: { kind: 'overpayment', verdict: 'keep-as-credit' },
        },
        hu: 'Jóváírásként marad a többlet: 1 379 Ft (Kakukkfű Bisztró Kft.).',
        en: 'The excess stays as credit: HUF 1,379 (Kakukkfű Bisztró Kft.).',
      },
      {
        item: {
          ...base,
          type: 'proposal-decided',
          proposal: { kind: 'promote', category: 'nudge-2', cleanRun: 5 },
          verdict: { kind: 'promote', verdict: 'approve' },
        },
        hu: 'Mehet magától: második ajánlat-emlékeztető.',
        en: 'You let it go alone: second quote follow-up.',
      },
      {
        item: {
          ...base,
          type: 'proposal-decided',
          proposal: { kind: 'promote', category: 'nudge-2', cleanRun: 5 },
          verdict: { kind: 'promote', verdict: 'reject' },
        },
        hu: 'Maradjon jóváhagyásos: második ajánlat-emlékeztető.',
        en: 'You kept it asking first: second quote follow-up.',
      },
      {
        item: { ...base, type: 'proposal-raised', proposal: { kind: 'promote', category: 'nudge-2', cleanRun: 5 } },
        hu: 'Javaslat vár rád: második ajánlat-emlékeztető mehet-e magától.',
        en: 'Waiting for you: whether the second quote follow-up may go alone.',
      },
      {
        item: { ...base, type: 'proposal-raised', proposal: { kind: 'escalate', invoice } },
        hu: 'Javaslat vár rád: lejárt számla, HK-2026-00031 (Kakukkfű Bisztró Kft.).',
        en: 'Waiting for you: overdue invoice HK-2026-00031 (Kakukkfű Bisztró Kft.).',
      },
      {
        item: { ...base, type: 'proposal-raised', proposal: { kind: 'overpayment', invoice, excess: 1_379 } },
        hu: 'Javaslat vár rád: túlfizetés, 1 379 Ft (Kakukkfű Bisztró Kft.).',
        en: 'Waiting for you: an overpayment of HUF 1,379 (Kakukkfű Bisztró Kft.).',
      },
      {
        item: { ...base, type: 'proposal-raised', proposal: { kind: 'reply', quote } },
        hu: 'Javaslat vár rád: válasz Mosolyív Fogászat Kft. részéről, a váróterem és a recepció klímájának cseréje.',
        en: 'Waiting for you: the reply from Mosolyív Fogászat Kft. about a váróterem és a recepció klímájának cseréje.',
      },
    ];
    for (const c of verdicts) {
      it(`${c.item.type === 'proposal-decided' ? c.item.verdict.verdict : 'raised'} in Hungarian`, () =>
        expect(say(c.item, hu)).toBe(c.hu));
      it(`${c.item.type === 'proposal-decided' ? c.item.verdict.verdict : 'raised'} in English`, () =>
        expect(say(c.item, en)).toBe(c.en));
    }
  });

  it('says a Model Wording that left out a required slot was turned down, naming the slot', () => {
    const rejected: LedgerItem = { ...base, type: 'wording-rejected', category: 'reminder-1', about: invoice, problem: { code: 'missing-slot', found: '{outstandingAmount}' } };
    expect(say(rejected, hu)).toBe(
      'A modell szövegét a rendszer visszadobta, mert a szövegből kimaradt egy kötelező adatmező („{outstandingAmount}”), és az alapszöveggel kér jóváhagyást: első fizetési emlékeztető, Kakukkfű Bisztró Kft.',
    );
    expect(say(rejected, en)).toBe(
      'The system turned down the model’s text because the text leaves out a required data field (“{outstandingAmount}”), and asks first with the standard text: first payment reminder, Kakukkfű Bisztró Kft.',
    );
  });

  it('refuses an edit that left out a required slot with its own advice: start the edit again, not "type no braces"', () => {
    const problem = { code: 'missing-slot', found: '{outstandingAmount}' } as const;
    expect(plainText(refusalSentence(problem, hu))).toBe(
      'Így nem mehet ki: a szövegből kimaradt egy kötelező adatmező („{outstandingAmount}”). Ez az adat nem maradhat ki a levélből. Nyomd meg a Mégse gombot, és kezdd újra a szerkesztést.',
    );
    expect(plainText(refusalSentence(problem, en))).toBe(
      'This cannot go out: the text leaves out a required data field (“{outstandingAmount}”). This detail must stay in the message. Press Cancel and start the edit again.',
    );
  });

  it('says a Model Wording that claimed an earlier message was turned down, quoting the word', () => {
    const rejected: LedgerItem = { ...base, type: 'wording-rejected', category: 'nudge-2', about: quote, problem: { code: 'earlier-message', found: 'ismét' } };
    expect(say(rejected, hu)).toBe(
      'A modell szövegét a rendszer visszadobta, mert a szövegben korábbi levélre utaló szó áll („ismét”), és az alapszöveggel kér jóváhagyást: második ajánlat-emlékeztető, Mosolyív Fogászat Kft.',
    );
    expect(say(rejected, en)).toBe(
      'The system turned down the model’s text because the text refers to an earlier message (“ismét”), and asks first with the standard text: second quote follow-up, Mosolyív Fogászat Kft.',
    );
  });

  it('refuses an edit that claims an earlier message, saying why the claim may be untrue', () => {
    const problem = { code: 'earlier-message', found: 'előző levelünkben' } as const;
    expect(plainText(refusalSentence(problem, hu))).toBe(
      'Így nem mehet ki: a szövegben korábbi levélre utaló szó áll („előző levelünkben”). Nem biztos, hogy az ügyfél kapott korábbi levelet: egy kimaradt vagy elutasított lépés után ez lehet az első. Fogalmazd át, vagy töröld, és küldd újra.',
    );
    expect(plainText(refusalSentence(problem, en))).toBe(
      'This cannot go out: the text refers to an earlier message (“előző levelünkben”). The customer may not have had an earlier message: after a skipped or rejected step, this one may be the first. Reword it or remove it, then send again.',
    );
  });

  it('refuses an edit that mentions debt collection, saying that it needs a decision of its own', () => {
    const problem = { code: 'collection', found: 'bírósághoz' } as const;
    expect(plainText(refusalSentence(problem, hu))).toBe(
      'Így nem mehet ki: a szövegben késedelmi kamatra, jogi lépésre vagy behajtásra utaló szó áll („bírósághoz”). A rendszer nem számol fel késedelmi kamatot, jogi lépésről vagy behajtásról pedig csak külön döntés lehet. Fogalmazd át, vagy töröld, és küldd újra.',
    );
    expect(plainText(refusalSentence(problem, en))).toBe(
      'This cannot go out: the text contains a word for late interest, legal steps or debt collection (“bírósághoz”). The system charges no late interest, and legal steps or debt collection need a decision of their own. Reword it or remove it, then send again.',
    );
  });

  it('refuses a mistyped slot with the advice about braces, as before', () => {
    expect(plainText(refusalSentence({ code: 'slot-not-allowed', found: '{dueDate}' }, en))).toBe(
      'This cannot go out: the text contains a data field this message may not carry (“{dueDate}”). Code inserts the marked details; do not type curly braces into the text. Remove it, then send again.',
    );
  });

  it('refuses a verdict that does not fit the Proposal', () => {
    const wrong: LedgerItem = {
      ...base,
      type: 'proposal-decided',
      proposal: { kind: 'promote', category: 'nudge-2', cleanRun: 5 },
      verdict: { kind: 'escalate', verdict: 'wait' },
    };
    expect(() => ledgerSentence(wrong, hu)).toThrow();
  });
});
