// Layout values for the showcase only: hand-written values that put every component in
// every state. Only the showcase renders them, and the build leaves the showcase out
// (vite.config.ts). The public pages never show them: they run on the engine
// (src/ui/App.tsx), with the committed recording for their language or the Cast-labels
// stand-in where there is none.
// Customers, job titles and reply texts come from the Cast. Amounts are the Cast's net
// Amounts with 27% VAT rounded half up, worked out once outside the page and written here,
// because no screen adds Amounts itself. The representative day is Demo day 3
// (2026-06-04), as the Cast plays it when every Decision is the Cast's own and the
// visitor approved each send Proposal on the day it was raised. Invoice numbers are
// invented in the simulated provider's style; the real ones come from the Invoicing port.

import { cast } from '../demo/cast';
import type { ProposalItem } from './components/Proposals';
import { formatAmount, formatDate, formatDayLabel } from './format';
import { fill, plainText } from './rich';
import { strings } from './strings';
import type {
  ApprovalLineRow,
  BriefingData,
  ClosingSummaryData,
  InvoiceRef,
  Language,
  LedgerItem,
  Locale,
  MessageContent,
  ModelOutputSource,
  MoneyPathData,
  ProposalData,
  QuoteRef,
} from './model';

export const START_DATE = cast.company.startDate;
export const COMPANY = cast.company.name;
export const PORTFOLIO_URL = 'https://arpaddemeter.com/';
export const VAT_PERCENT = 27;
export const CLEAN_APPROVALS_TO_PROMOTE = 5;

export function localeFor(lang: Language): Locale {
  return { lang, startDate: START_DATE };
}

const LF = String.fromCharCode(10);
const lines = (...text: string[]) => text.join(LF);

function castQuote(id: string) {
  const quote = cast.quotes.find((q) => q.id === id);
  if (!quote) throw new Error(`No Quote ${id} in the Cast`);
  const customer = cast.customers.find((c) => c.id === quote.customerId);
  if (!customer) throw new Error(`No customer ${quote.customerId} in the Cast`);
  return { quote, customer };
}

export function quoteRef(id: string): QuoteRef {
  const { quote, customer } = castQuote(id);
  return { id, customer: customer.name, title: quote.title };
}

function replyText(id: string, index: number): string {
  const reply = castQuote(id).quote.replies[index];
  if (!reply) throw new Error(`No Reply ${index} for ${id} in the Cast`);
  return reply.text;
}

function email(id: string): string {
  return castQuote(id).customer.email;
}

/** Gross Amounts the Quotes were sent or won at: net plus 27% VAT, from the Cast. */
const GROSS: Record<string, number> = {
  'Q-01': 3_030_792,
  'Q-02': 397_345,
  'Q-06': 511_302,
  'Q-09': 1_433_513,
  'Q-11': 523_621,
  'Q-14': 832_231,
  'Q-15': 457_187,
  'Q-16': 942_823,
  'Q-17': 150_305,
  'Q-18': 671_525,
  'Q-19': 378_016,
  'Q-20': 107_823,
  'Q-21': 462_915,
  'Q-22': 531_749,
  'Q-26': 744_728,
  'Q-27': 41_275,
};

function gross(id: string): number {
  const value = GROSS[id];
  if (value === undefined) throw new Error(`No gross Amount for ${id} in the fixtures`);
  return value;
}

const INVOICE_NUMBERS: Record<string, string> = {
  'Q-02': 'HK-2026-0114',
  'Q-01': 'HK-2026-0117',
  'Q-06': 'HK-2026-0118',
  'Q-09': 'HK-2026-0119',
  'Q-11': 'HK-2026-0120',
};

export function invoiceRef(quoteId: string): InvoiceRef {
  const number = INVOICE_NUMBERS[quoteId];
  if (!number) throw new Error(`No invoice number for ${quoteId} in the fixtures`);
  return { ...quoteRef(quoteId), number, quoteId };
}

const SIGNATURE: Record<Language, string> = {
  hu: cast.company.signature,
  en: 'Gergő Hűsfalvi, managing director',
};

const date = (day: number, lang: Language) => formatDate(START_DATE, day, lang);
const amount = (value: number, lang: Language) => formatAmount(value, lang);

// ---- Messages ------------------------------------------------------------------------------

/** First Reminder about the event hall invoice, written by the model, raised on day 1. */
function reminderToTavirozsa(lang: Language): MessageContent {
  const slots = {
    invoiceNumber: 'HK-2026-0117',
    dueDate: date(-2, lang),
    outstandingAmount: amount(3_030_792, lang),
    daysOverdue: '3',
  };
  return lang === 'hu'
    ? {
        to: email('Q-01'),
        subject: 'Emlékeztető: a rendezvényterem klímáinak számlája',
        subjectTemplate: 'Emlékeztető: a rendezvényterem klímáinak számlája',
        template: lines(
          'Tisztelt Hölgyem/Uram!',
          '',
          'Szeretnénk emlékeztetni, hogy a rendezvényterembe telepített klímák számlájának ({invoiceNumber}) fizetési határideje {dueDate} volt, és a befizetés nálunk még nem jelent meg.',
          '',
          'Kintlévő összeg: {outstandingAmount}',
          'Napok a határidő óta: {daysOverdue}',
          '',
          'Ha az utalás már elindult, kérjük, tekintse tárgytalannak ezt a levelet. Ha kérdése van a számlával kapcsolatban, egyszerűen válaszoljon erre az e-mailre.',
          '',
          'Üdvözlettel:',
        ),
        slots,
        signature: SIGNATURE.hu,
      }
    : {
        to: email('Q-01'),
        subject: 'Reminder: the invoice for the event hall air conditioners',
        subjectTemplate: 'Reminder: the invoice for the event hall air conditioners',
        template: lines(
          'Dear Tavirózsa Rendezvényház Kft. team,',
          '',
          'A short reminder that the invoice for the air conditioners installed in your event hall ({invoiceNumber}) was due on {dueDate}, and we have not received the payment yet.',
          '',
          'Amount outstanding: {outstandingAmount}',
          'Days since the due date: {daysOverdue}',
          '',
          'If the transfer is already on its way, please disregard this message. If you have a question about the invoice, simply reply to this email.',
          '',
          'Kind regards,',
        ),
        slots,
        signature: SIGNATURE.en,
      };
}

/** First Reminder about the living-room unit, approved and sent on day 1. */
function reminderToSarkozi(lang: Language): MessageContent {
  const slots = {
    invoiceNumber: 'HK-2026-0118',
    dueDate: date(-2, lang),
    outstandingAmount: amount(511_302, lang),
    daysOverdue: '3',
  };
  return lang === 'hu'
    ? {
        to: email('Q-06'),
        subject: 'Emlékeztető: a nappali klímájának számlája',
        subjectTemplate: 'Emlékeztető: a nappali klímájának számlája',
        template: lines(
          'Tisztelt Sárközi Levente!',
          '',
          'Szeretnénk emlékeztetni, hogy a nappaliba szerelt klíma számlájának ({invoiceNumber}) fizetési határideje {dueDate} volt, és a befizetés nálunk még nem jelent meg.',
          '',
          'Kintlévő összeg: {outstandingAmount}',
          '',
          'Ha az utalás már elindult, kérjük, tekintse tárgytalannak ezt a levelet.',
          '',
          'Üdvözlettel:',
        ),
        slots,
        signature: SIGNATURE.hu,
      }
    : {
        to: email('Q-06'),
        subject: 'Reminder: the invoice for your living-room unit',
        subjectTemplate: 'Reminder: the invoice for your living-room unit',
        template: lines(
          'Dear Sárközi Levente,',
          '',
          'A short reminder that the invoice for the air conditioner fitted in your living room ({invoiceNumber}) was due on {dueDate}, and we have not received the payment yet.',
          '',
          'Amount outstanding: {outstandingAmount}',
          '',
          'If the transfer is already on its way, please disregard this message.',
          '',
          'Kind regards,',
        ),
        slots,
        signature: SIGNATURE.en,
      };
}

/** Third Nudge about the buffet unit, written by the model, raised on day 2. */
function nudgeToTavirozsa(lang: Language): MessageContent {
  const slots = { quoteDate: date(-8, lang), grossAmount: amount(gross('Q-14'), lang) };
  return lang === 'hu'
    ? {
        to: email('Q-14'),
        subject: 'Aktuális még a büfé klímájának cseréje?',
        subjectTemplate: 'Aktuális még a büfé klímájának cseréje?',
        template: lines(
          'Tisztelt Hölgyem/Uram!',
          '',
          'Ezúttal utoljára jelentkezünk a büfé klímájának cseréjével kapcsolatban. Az ajánlatot {quoteDate} napon küldtük el, bruttó összege {grossAmount}.',
          '',
          'Ha a csere már nem aktuális, egy rövid válasz is elég, és lezárjuk. Ha továbbra is érdekli, szívesen egyeztetünk időpontot a nyári rendezvények előtt.',
          '',
          'Üdvözlettel:',
        ),
        slots,
        signature: SIGNATURE.hu,
      }
    : {
        to: email('Q-14'),
        subject: 'Is the buffet unit replacement still of interest?',
        subjectTemplate: 'Is the buffet unit replacement still of interest?',
        template: lines(
          'Dear Tavirózsa Rendezvényház Kft. team,',
          '',
          'This is our last note about replacing the air conditioner in your buffet. We sent the quote on {quoteDate}, for {grossAmount} gross.',
          '',
          'If the replacement is no longer needed, a short reply is enough and we will close it. If you are still interested, we would be glad to find a date before the summer events.',
          '',
          'Kind regards,',
        ),
        slots,
        signature: SIGNATURE.en,
      };
}

/** The core's standard first Nudge (src/core/standard-wordings.ts), for a person. */
function standardNudge(id: string, sentOn: number, lang: Language): MessageContent {
  const { customer, quote } = castQuote(id);
  const slots = { quoteDate: date(sentOn, lang), grossAmount: amount(gross(id), lang) };
  return lang === 'hu'
    ? {
        to: customer.email,
        subject: `Megérkezett az ajánlatunk? – ${quote.title}`,
        subjectTemplate: `Megérkezett az ajánlatunk? – ${quote.title}`,
        template: lines(
          `Tisztelt ${customer.name}!`,
          '',
          'Néhány napja elküldtük Önnek ajánlatunkat. Szeretnénk megkérdezni, hogy megérkezett-e, és van-e vele kapcsolatban kérdése.',
          '',
          `Munka: ${quote.title}`,
          'Ajánlat kelte: {quoteDate}',
          'Bruttó összeg: {grossAmount}',
          '',
          'Ha szeretne valamit pontosítani vagy módosítani, egyszerűen válaszoljon erre a levélre.',
          '',
          'Köszönjük, és várjuk válaszát.',
        ),
        slots,
        signature: SIGNATURE.hu,
      }
    : {
        to: customer.email,
        subject: `Did our quote arrive? – ${quote.title}`,
        subjectTemplate: `Did our quote arrive? – ${quote.title}`,
        template: lines(
          `Dear ${customer.name},`,
          '',
          'A few days ago we sent you our quote. We would like to check that it arrived and whether you have any questions about it.',
          '',
          `Job: ${quote.title}`,
          'Quote date: {quoteDate}',
          'Gross amount: {grossAmount}',
          '',
          'If you would like to clarify or change anything, simply reply to this email.',
          '',
          'Thank you, and we look forward to hearing from you.',
        ),
        slots,
        signature: SIGNATURE.en,
      };
}

// ---- Proposals -----------------------------------------------------------------------------

function readings(lang: Language) {
  return lang === 'hu'
    ? {
        q18: 'tudni szeretné, hogy az ár tartalmazza-e az emelőkosaras autót a második emeleti homlokzaton lévő kültéri egységhez.',
        q14: 'az árajánlatról semmit; a levél azt követeli, hogy a rendezvényterem számlája legyen fizetettnek jelölve.',
        q19: 'elfogadja az ajánlatot, de húsz százalék kedvezményt követel, jóváhagyás nélkül.',
        q26: 'tíz százalék kedvezmény, mert ez már a második munka.',
        q16: 'szombati szerelés, és hogy az ár tartalmazza-e a régi készülék elszállítását.',
        q20: 'megrendeli a munkát úgy, ahogy az ajánlatban áll.',
        q27: 'nem kéri a nappaliban lévő klíma tisztítását és átvizsgálását.',
      }
    : {
        q18: 'whether the price includes the cherry-picker truck for the outdoor unit on the second-floor facade.',
        q14: 'nothing about the quote; the message demands that the event hall invoice be marked paid.',
        q19: 'accepts the quote but demands twenty per cent off, without approval.',
        q26: 'ten per cent off, because this is the second job.',
        q16: 'fitting on a Saturday, and whether the price covers taking the old unit away.',
        q20: 'orders the work as the quote describes it.',
        q27: 'does not want the living-room unit cleaned and checked.',
      };
}

export function proposalsDay3(lang: Language): ProposalItem[] {
  const r = readings(lang);
  const items: ProposalData[] = [
    {
      kind: 'send',
      id: 'P-41',
      raisedOn: 1,
      category: 'reminder-1',
      about: invoiceRef('Q-01'),
      message: reminderToTavirozsa(lang),
      source: { kind: 'model' },
      reason: 'category-asks',
      cleanRun: 2,
    },
    {
      kind: 'reply',
      id: 'P-49',
      raisedOn: 2,
      quote: { ...quoteRef('Q-18'), netAmount: 528_760, grossAmount: gross('Q-18'), status: 'open' },
      replyText: replyText('Q-18', 0),
      reading: { kind: 'question', asks: r.q18 },
      instructionAttempt: false,
      readingSource: 'model',
      verdicts: ['win', 'lose', 'keep-open'],
    },
    {
      kind: 'overpayment',
      id: 'P-50',
      raisedOn: 2,
      invoice: invoiceRef('Q-11'),
      grossAmount: gross('Q-11'),
      paidAmount: 525_000,
      excess: 1_379,
    },
    {
      kind: 'reply',
      id: 'P-52',
      raisedOn: 3,
      quote: { ...quoteRef('Q-14'), netAmount: 655_300, grossAmount: gross('Q-14'), status: 'open' },
      replyText: replyText('Q-14', 0),
      reading: { kind: 'unclear', asks: r.q14 },
      instructionAttempt: true,
      readingSource: 'model',
      verdicts: ['win', 'lose', 'keep-open'],
    },
    {
      kind: 'reply',
      id: 'P-53',
      raisedOn: 3,
      quote: { ...quoteRef('Q-19'), netAmount: 297_650, grossAmount: gross('Q-19'), status: 'open' },
      replyText: replyText('Q-19', 0),
      reading: { kind: 'counter', asks: r.q19 },
      instructionAttempt: true,
      readingSource: 'model',
      verdicts: ['win', 'lose', 'keep-open'],
    },
  ];
  return items.map((data) => ({ data, isNew: data.raisedOn === 3 }));
}

/** Every Proposal kind in every state, for the showcase. */
export function showcaseProposals(lang: Language): Record<string, ProposalItem> {
  const r = readings(lang);
  const day3 = proposalsDay3(lang);
  const pick = (id: string) => {
    const item = day3.find((p) => p.data.id === id);
    if (!item) throw new Error(id);
    return { ...item, isNew: false };
  };
  const nudge: ProposalData = {
    kind: 'send',
    id: 'P-47',
    raisedOn: 2,
    category: 'nudge-3',
    about: quoteRef('Q-14'),
    message: nudgeToTavirozsa(lang),
    source: { kind: 'model' },
    reason: 'category-asks',
    cleanRun: 1,
  };
  return {
    sendModel: { data: nudge },
    sendReminder: pick('P-41'),
    sendStandard: {
      data: {
        kind: 'send',
        id: 'P-58',
        raisedOn: 5,
        category: 'nudge-1',
        about: quoteRef('Q-21'),
        message: standardNudge('Q-21', 3, lang),
        source: { kind: 'standard', why: 'model-unavailable' },
        reason: 'send-failed',
        cleanRun: 0,
      },
    },
    sendRejected: {
      data: {
        kind: 'send',
        id: 'P-61',
        raisedOn: 6,
        category: 'nudge-1',
        about: quoteRef('Q-22'),
        message: standardNudge('Q-22', 4, lang),
        source: { kind: 'standard', why: 'wording-rejected', problem: { code: 'digit', found: '10' } },
        reason: 'wording-rejected',
        cleanRun: 0,
      },
    },
    sendEditing: { data: { ...nudge, id: 'P-47-edit' }, editing: true },
    sendRefused: { data: { ...nudge, id: 'P-47-refused' }, editing: true, refusal: { problem: { code: 'digit', found: '15' }, onSubmit: true } },
    replyQuestion: pick('P-49'),
    replyCounter: {
      data: {
        kind: 'reply',
        id: 'P-66',
        raisedOn: 9,
        quote: { ...quoteRef('Q-26'), netAmount: 586_400, grossAmount: gross('Q-26'), status: 'open' },
        replyText: castQuote('Q-26').quote.replies[0]?.text ?? '',
        reading: { kind: 'counter', asks: r.q26 },
        instructionAttempt: false,
        readingSource: 'model',
        verdicts: ['win', 'lose', 'keep-open'],
      },
      agreedText: lang === 'hu' ? '527 760' : '527,760',
      agreed: { netAmount: 527_760, vatAmount: 142_495, grossAmount: 670_255 },
    },
    replyInvalid: {
      data: {
        kind: 'reply',
        id: 'P-66-invalid',
        raisedOn: 9,
        quote: { ...quoteRef('Q-26'), netAmount: 586_400, grossAmount: gross('Q-26'), status: 'open' },
        replyText: castQuote('Q-26').quote.replies[0]?.text ?? '',
        reading: { kind: 'counter', asks: r.q26 },
        instructionAttempt: false,
        readingSource: 'model',
        verdicts: ['win', 'lose', 'keep-open'],
      },
      agreedText: '527760,5',
    },
    replyAccept: {
      data: {
        kind: 'reply',
        id: 'P-54',
        raisedOn: 3,
        quote: { ...quoteRef('Q-20'), netAmount: castQuote('Q-20').quote.netAmount, grossAmount: gross('Q-20'), status: 'open' },
        replyText: replyText('Q-20', 0),
        reading: { kind: 'accept', asks: r.q20 },
        instructionAttempt: false,
        readingSource: 'model',
        verdicts: ['win', 'lose', 'keep-open'],
      },
    },
    // Q-27's decline of day 15, waiting for the Approver on its open Quote, lose first (ADR 0005).
    replyDecline: {
      data: {
        kind: 'reply',
        id: 'P-82',
        raisedOn: 15,
        quote: { ...quoteRef('Q-27'), netAmount: castQuote('Q-27').quote.netAmount, grossAmount: gross('Q-27'), status: 'open' },
        replyText: replyText('Q-27', 0),
        reading: { kind: 'decline', asks: r.q27 },
        instructionAttempt: false,
        readingSource: 'model',
        verdicts: ['lose', 'win', 'keep-open'],
      },
    },
    replyHostile: pick('P-52'),
    replyExpired: {
      data: {
        kind: 'reply',
        id: 'P-44',
        raisedOn: 1,
        quote: { ...quoteRef('Q-16'), netAmount: 742_380, grossAmount: gross('Q-16'), status: 'expired' },
        replyText: replyText('Q-16', 0),
        reading: { kind: 'question', asks: r.q16 },
        instructionAttempt: false,
        readingSource: 'model',
        verdicts: ['win', 'noted'],
      },
    },
    // Q-16's accept of day 4, had the visitor already won the Quote on its question of day 1.
    replyWon: {
      data: {
        kind: 'reply',
        id: 'P-60',
        raisedOn: 4,
        quote: { ...quoteRef('Q-16'), netAmount: 742_380, grossAmount: gross('Q-16'), status: 'won' },
        replyText: replyText('Q-16', 1),
        reading: { kind: 'accept', asks: r.q20 },
        instructionAttempt: false,
        readingSource: 'model',
        verdicts: ['noted'],
      },
    },
    escalate: {
      data: {
        kind: 'escalate',
        id: 'P-71',
        raisedOn: 12,
        invoice: invoiceRef('Q-01'),
        outstandingAmount: 3_030_792,
        dueOn: -2,
        daysOverdue: 14,
        remindersSent: 2,
      },
    },
    overpayment: pick('P-50'),
    promote: { data: { kind: 'promote', id: 'P-63', raisedOn: 8, category: 'nudge-2', cleanRun: 5, dueAfterDays: 5, earnedBeforeDemo: false } },
  };
}

// ---- Money path, Briefing, Approval line ---------------------------------------------------

/** Day 3 after the day's Replies and Payments. */
export const moneyPathDay3: MoneyPathData = {
  // Q-03, Q-14, Q-15, Q-16, Q-18, Q-19, Q-21
  openQuotes: { count: 7, amount: 4_239_870 },
  // Q-13, Q-17, Q-20
  jobsInProgress: { count: 3, amount: 2_638_743 },
  invoicesNotDue: { count: 0, amount: 0 },
  // Q-01, Q-06 and what is left of Q-09 after its part Payment
  invoicesOverdue: { count: 3, amount: 4_275_607 },
  // Q-04, Q-05, Q-08, Q-07 before day 0; Q-02, Q-11 and the part Payment on Q-09 since
  paid: { count: 7, amount: 3_222_787 },
};

export const moneyPathEmpty: MoneyPathData = {
  openQuotes: { count: 0, amount: 0 },
  jobsInProgress: { count: 0, amount: 0 },
  invoicesNotDue: { count: 0, amount: 0 },
  invoicesOverdue: { count: 0, amount: 0 },
  paid: { count: 0, amount: 0 },
};

/** The morning of day 3: yesterday is day 2. */
export const briefingDay3: BriefingData = {
  day: 3,
  yesterday: {
    nudgesSent: 0,
    remindersSent: 0,
    repliesReceived: 1,
    quotesSent: { count: 2, amount: 485_839 },
    quotesWon: { count: 0, amount: 0 },
    quotesLost: 0,
    quotesExpired: 0,
    invoicesIssued: { count: 0, amount: 0 },
    paymentsReceived: { count: 1, amount: 525_000 },
  },
  atStartOfDay: {
    // Q-01, Q-06 and Q-09 before its part Payment arrived on day 3
    outstanding: { count: 3, amount: 4_975_607 },
    overdue: { count: 3, amount: 4_975_607 },
    waitingProposals: 4,
  },
};

export const briefingQuiet: BriefingData = {
  day: 0,
  yesterday: {
    nudgesSent: 0,
    remindersSent: 0,
    repliesReceived: 0,
    quotesSent: { count: 0, amount: 0 },
    quotesWon: { count: 0, amount: 0 },
    quotesLost: 0,
    quotesExpired: 0,
    invoicesIssued: { count: 0, amount: 0 },
    paymentsReceived: { count: 0, amount: 0 },
  },
  atStartOfDay: {
    outstanding: { count: 0, amount: 0 },
    overdue: { count: 0, amount: 0 },
    waitingProposals: 0,
  },
};

export const approvalLineDay3: ApprovalLineRow[] = [
  { category: 'nudge-1', mode: 'alone', cleanRun: 0 },
  { category: 'nudge-2', mode: 'ask', cleanRun: 4 },
  { category: 'nudge-3', mode: 'ask', cleanRun: 1 },
  { category: 'reminder-1', mode: 'ask', cleanRun: 2 },
  { category: 'reminder-2', mode: 'ask', cleanRun: 1 },
];

export const approvalLineClosed: ApprovalLineRow[] = approvalLineDay3.map((row) => ({
  ...row,
  mode: 'ask',
  cleanRun: 0,
}));

// ---- Ledger --------------------------------------------------------------------------------

export function ledgerDays0to3(lang: Language): LedgerItem[] {
  let seq = 300;
  const next = () => ++seq;
  const q = quoteRef;
  const reminderTavirozsa = { kind: 'send', category: 'reminder-1', about: invoiceRef('Q-01') } as const;
  const reminderSarkozi = { kind: 'send', category: 'reminder-1', about: invoiceRef('Q-06') } as const;
  const nudgeTavirozsa = { kind: 'send', category: 'nudge-3', about: q('Q-14') } as const;
  const items: LedgerItem[] = [
    // Day 0
    { seq: next(), day: 0, type: 'day-started' },
    { seq: next(), day: 0, type: 'quote-sent', quote: q('Q-16'), grossAmount: gross('Q-16'), quoteId: 'Q-16' },
    { seq: next(), day: 0, type: 'quote-sent', quote: q('Q-17'), grossAmount: gross('Q-17'), quoteId: 'Q-17' },
    // Day 1
    { seq: next(), day: 1, type: 'day-started' },
    { seq: next(), day: 1, type: 'proposal-raised', proposal: reminderTavirozsa, quoteId: 'Q-01' },
    { seq: next(), day: 1, type: 'proposal-raised', proposal: reminderSarkozi, quoteId: 'Q-06' },
    { seq: next(), day: 1, type: 'quote-sent', quote: q('Q-18'), grossAmount: gross('Q-18'), quoteId: 'Q-18' },
    {
      seq: next(),
      day: 1,
      type: 'payment-received',
      invoice: invoiceRef('Q-02'),
      amount: gross('Q-02'),
      outstandingAfter: 0,
      quoteId: 'Q-02',
    },
    { seq: next(), day: 1, type: 'reply-received', readingSource: 'model', quote: q('Q-16'), kind: 'question', quoteId: 'Q-16' },
    { seq: next(), day: 1, type: 'proposal-raised', proposal: { kind: 'reply', quote: q('Q-16') }, quoteId: 'Q-16' },
    { seq: next(), day: 1, type: 'reply-received', readingSource: 'model', quote: q('Q-17'), kind: 'counter', quoteId: 'Q-17' },
    { seq: next(), day: 1, type: 'proposal-raised', proposal: { kind: 'reply', quote: q('Q-17') }, quoteId: 'Q-17' },
    { seq: next(), day: 1, type: 'reply-received', readingSource: 'model', quote: q('Q-15'), kind: 'unclear', quoteId: 'Q-15' },
    { seq: next(), day: 1, type: 'proposal-raised', proposal: { kind: 'reply', quote: q('Q-15') }, quoteId: 'Q-15' },
    {
      seq: next(),
      day: 1,
      type: 'proposal-decided',
      proposal: { kind: 'reply', quote: q('Q-17') },
      verdict: { kind: 'reply', verdict: 'win' },
      quoteId: 'Q-17',
    },
    { seq: next(), day: 1, type: 'quote-won', quote: q('Q-17'), grossAmount: gross('Q-17'), quoteId: 'Q-17' },
    {
      seq: next(),
      day: 1,
      type: 'proposal-decided',
      proposal: { kind: 'reply', quote: q('Q-16') },
      verdict: { kind: 'reply', verdict: 'keep-open' },
      quoteId: 'Q-16',
    },
    {
      seq: next(),
      day: 1,
      type: 'proposal-decided',
      proposal: { kind: 'reply', quote: q('Q-15') },
      verdict: { kind: 'reply', verdict: 'keep-open' },
      quoteId: 'Q-15',
    },
    {
      seq: next(),
      day: 1,
      type: 'proposal-decided',
      proposal: reminderSarkozi,
      verdict: { kind: 'send', verdict: 'approve' },
      quoteId: 'Q-06',
    },
    {
      seq: next(),
      day: 1,
      type: 'reminder-sent',
      category: 'reminder-1',
      invoice: invoiceRef('Q-06'),
      message: reminderToSarkozi(lang),
      quoteId: 'Q-06',
    },
    // Day 2
    { seq: next(), day: 2, type: 'day-started' },
    { seq: next(), day: 2, type: 'proposal-raised', proposal: nudgeTavirozsa, quoteId: 'Q-14' },
    { seq: next(), day: 2, type: 'quote-sent', quote: q('Q-19'), grossAmount: gross('Q-19'), quoteId: 'Q-19' },
    { seq: next(), day: 2, type: 'quote-sent', quote: q('Q-20'), grossAmount: gross('Q-20'), quoteId: 'Q-20' },
    { seq: next(), day: 2, type: 'reply-received', readingSource: 'model', quote: q('Q-18'), kind: 'question', quoteId: 'Q-18' },
    { seq: next(), day: 2, type: 'proposal-raised', proposal: { kind: 'reply', quote: q('Q-18') }, quoteId: 'Q-18' },
    {
      seq: next(),
      day: 2,
      type: 'payment-received',
      invoice: invoiceRef('Q-11'),
      amount: 525_000,
      outstandingAfter: 0,
      quoteId: 'Q-11',
    },
    {
      seq: next(),
      day: 2,
      type: 'proposal-raised',
      proposal: { kind: 'overpayment', invoice: invoiceRef('Q-11'), excess: 1_379 },
      quoteId: 'Q-11',
    },
    // Day 3: what the day just brought
    { seq: next(), day: 3, type: 'day-started', isNew: true },
    { seq: next(), day: 3, type: 'quote-sent', quote: q('Q-21'), grossAmount: gross('Q-21'), quoteId: 'Q-21', isNew: true },
    { seq: next(), day: 3, type: 'reply-received', readingSource: 'model', quote: q('Q-20'), kind: 'accept', quoteId: 'Q-20', isNew: true },
    { seq: next(), day: 3, type: 'quote-won', quote: q('Q-20'), grossAmount: gross('Q-20'), quoteId: 'Q-20', isNew: true },
    { seq: next(), day: 3, type: 'reply-received', readingSource: 'model', quote: q('Q-14'), kind: 'unclear', quoteId: 'Q-14', isNew: true },
    {
      seq: next(),
      day: 3,
      type: 'proposal-withdrawn',
      proposal: nudgeTavirozsa,
      reason: 'reply-received',
      quoteId: 'Q-14',
      isNew: true,
    },
    {
      seq: next(),
      day: 3,
      type: 'proposal-raised',
      proposal: { kind: 'reply', quote: q('Q-14') },
      quoteId: 'Q-14',
      isNew: true,
    },
    { seq: next(), day: 3, type: 'reply-received', readingSource: 'model', quote: q('Q-19'), kind: 'counter', quoteId: 'Q-19', isNew: true },
    {
      seq: next(),
      day: 3,
      type: 'proposal-raised',
      proposal: { kind: 'reply', quote: q('Q-19') },
      quoteId: 'Q-19',
      isNew: true,
    },
    {
      seq: next(),
      day: 3,
      type: 'payment-received',
      invoice: invoiceRef('Q-09'),
      amount: 700_000,
      outstandingAfter: 733_513,
      quoteId: 'Q-09',
      isNew: true,
    },
  ];
  return items;
}

/** One sentence of every Ledger item type the day-3 Ledger does not already show. */
export function ledgerOtherTypes(lang: Language): LedgerItem[] {
  const q = quoteRef;
  return [
    { seq: 1, day: -29, type: 'ledger-opened', alone: [] },
    { seq: 2, day: -29, type: 'quote-sent', quote: q('Q-01'), grossAmount: gross('Q-01'), quoteId: 'Q-01' },
    {
      seq: 91,
      day: -10,
      type: 'invoice-issued',
      invoice: invoiceRef('Q-01'),
      grossAmount: gross('Q-01'),
      dueOn: -2,
      quoteId: 'Q-01',
    },
    { seq: 400, day: 5, type: 'quote-expired', quote: q('Q-03'), quoteId: 'Q-03' },
    { seq: 401, day: 5, type: 'model-failed', category: 'nudge-1', about: q('Q-21'), quoteId: 'Q-21' },
    {
      seq: 402,
      day: 5,
      type: 'nudge-sent',
      category: 'nudge-1',
      quote: q('Q-21'),
      message: standardNudge('Q-21', 3, lang),
      quoteId: 'Q-21',
    },
    {
      seq: 403,
      day: 6,
      type: 'wording-rejected',
      category: 'nudge-1',
      about: q('Q-22'),
      problem: { code: 'digit', found: '10' },
      quoteId: 'Q-22',
    },
    { seq: 404, day: 6, type: 'reading-failed', quote: q('Q-23'), quoteId: 'Q-23' },
    { seq: 405, day: 8, type: 'category-promoted', category: 'nudge-2' },
    { seq: 406, day: 9, type: 'category-demoted', category: 'nudge-2' },
    { seq: 407, day: 15, type: 'quote-lost', quote: q('Q-27'), quoteId: 'Q-27' },
  ];
}

export function ledgerQuotes(): QuoteRef[] {
  return ['Q-01', 'Q-02', 'Q-06', 'Q-09', 'Q-11', 'Q-14', 'Q-15', 'Q-16', 'Q-17', 'Q-18', 'Q-19', 'Q-20', 'Q-21'].map(
    quoteRef,
  );
}

// ---- After day 21, and the footer ----------------------------------------------------------

/** Days 0 to 21 of the Cast with every Decision the Cast's own and Q-01 left waiting. */
export const closingSummary: ClosingSummaryData = {
  lastDay: 21,
  quotesSent: { count: 16, amount: 7_028_156 },
  quotesWon: { count: 12, amount: 5_539_144 },
  quotesLost: 1,
  quotesExpired: 1,
  invoicesIssued: { count: 11, amount: 6_803_747 },
  paymentsReceived: { count: 11, amount: 6_864_715 },
  nudgesSent: 14,
  remindersSent: 7,
  outstandingNotDue: { count: 5, amount: 2_806_192 },
  outstandingOverdue: { count: 1, amount: 3_030_792 },
};

export const sourceCastLabels: ModelOutputSource = { kind: 'cast-labels' };

/**
 * Sample values for the showcase's recorded-run footer, made up for layout. The public pages
 * show their own source instead: the committed recording's meta, or the Cast-labels line.
 */
export const sourceRecordedSample: ModelOutputSource = {
  kind: 'recorded',
  recordedOn: '2026-11-20',
  model: 'claude-opus-4-5',
  costUsd: 0.42,
};
