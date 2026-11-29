// From the engine to the components. Pure functions of the engine's View, Briefing, Ledger
// and Rules, plus the Cast for the two things the engine does not know: the company's name
// and which Replies were written to instruct the system. Every name, title, Amount and date
// on the page comes from the engine; this module only looks things up and arranges them.
//
// One thing is not a lookup, and it is said where it happens: the Amount still owed after an
// earlier Payment comes from replaying the Ledger up to that Payment through the engine
// itself. The closing summary's three weeks in numbers are the engine's own `totals`.

import { createEngine } from '../core/index';
import type {
  Amount,
  Briefing,
  Category,
  Entry,
  InvoiceView,
  Language,
  MessagePurpose,
  Proposal,
  ProposalView,
  QuoteView,
  Rules,
  Slots,
  Totals,
  View,
  Wording,
} from '../core/index';
import type { Cast } from '../demo/cast';
import { segmentsOf, type Segment } from './message-template';
import type {
  ApprovalLineRow,
  BriefingData,
  ClosingSummaryData,
  InvoiceRef,
  LedgerItem,
  Locale,
  MessageContent,
  ModelOutputSource,
  MoneyPathData,
  ProposalData,
  ProposalRef,
  QuoteRef,
  ReadingSource,
  SendProposalData,
  SlotName,
  WordingSource,
} from './model';

const LF = String.fromCharCode(10);
const SIGNATURE_GAP = LF + LF;

export interface PageInput {
  lang: Language;
  view: View;
  ledger: readonly Entry[];
  /** The Briefing for `view.day`. */
  briefing: Briefing;
  /** What Demo day 0 to `view.day` add up to: `engine.totals(0, view.day)`. */
  demoTotals: Totals;
  rules: Rules;
  cast: Cast;
  /** Where the Readings and Wordings on this page come from. */
  source: ModelOutputSource;
  /** The last Demo day of the story. */
  lastDay: number;
  /**
   * The sequence number of the last Entry the visitor had seen before the latest day was
   * played. Entries and Proposals after it arrived with that day and get the one motion.
   */
  seenThrough: number;
}

export interface PageData {
  locale: Locale;
  companyName: string;
  day: number;
  finished: boolean;
  moneyPath: MoneyPathData;
  briefing: BriefingData;
  approvalLine: ApprovalLineRow[];
  cleanApprovalsToPromote: number;
  vatPercent: number;
  proposals: ProposalData[];
  /** Ids of the Proposals the latest day brought. */
  newProposalIds: string[];
  ledger: LedgerItem[];
  ledgerQuotes: QuoteRef[];
  closing?: ClosingSummaryData;
}

/**
 * Which Entry types the visitor's timeline shows. A Record over every Entry type, so a new
 * type does not compile until it is put in one of the three (adapter.test.ts also reads
 * src/core/ledger.ts to catch one at run time).
 */
export const TIMELINE: Readonly<Record<Entry['type'], 'shown' | 'hidden' | 'recorded-model-only'>> = {
  // Bookkeeping: the day heading already says a day began, and the opening is not news.
  'ledger-opened': 'hidden',
  'day-started': 'hidden',
  'quote-sent': 'shown',
  'quote-expired': 'shown',
  'quote-lost': 'shown',
  'reading-failed': 'shown',
  'reply-received': 'shown',
  'quote-won': 'shown',
  // With the Cast-labels stand-in every message carries one, and the footer says why.
  'model-failed': 'recorded-model-only',
  'wording-rejected': 'shown',
  'nudge-sent': 'shown',
  'invoice-issued': 'shown',
  'payment-received': 'shown',
  'reminder-sent': 'shown',
  // These three only restate the Decision written just above them in the same day.
  'invoice-handed-over': 'hidden',
  'overpayment-resolved': 'hidden',
  'category-promoted': 'hidden',
  'invoice-written-off': 'shown',
  'mail-failed': 'shown',
  'proposal-raised': 'shown',
  'proposal-decided': 'shown',
  'category-demoted': 'shown',
  'proposal-withdrawn': 'shown',
};

export function readingSourceOf(source: ModelOutputSource): ReadingSource {
  return source.kind === 'cast-labels' ? 'cast-labels' : 'model';
}

export function pageData(input: PageInput): PageData {
  const { view, ledger, rules, cast, lang, lastDay } = input;
  const lookup = lookups(input);
  const finished = view.day >= lastDay;

  const waiting = view.proposals.filter((proposal) => proposal.status === 'waiting');
  const raisedAt = new Map<string, number>();
  for (const entry of ledger) if (entry.type === 'proposal-raised') raisedAt.set(entry.proposal.id, entry.seq);
  // Nothing is new before the visitor has played a day: on arrival everything is just there.
  const newProposalIds = waiting
    .filter((proposal) => input.seenThrough > 0 && (raisedAt.get(proposal.id) ?? 0) > input.seenThrough)
    .map((proposal) => proposal.id);

  const page: PageData = {
    locale: { lang, startDate: cast.company.startDate },
    companyName: cast.company.name,
    day: view.day,
    finished,
    moneyPath: structuredClone(view.moneyPath),
    briefing: structuredClone(input.briefing),
    approvalLine: (Object.keys(view.approvalLine) as Category[]).map((category) => ({
      category,
      mode: view.approvalLine[category].mode,
      cleanRun: view.approvalLine[category].cleanRun,
    })),
    cleanApprovalsToPromote: rules.cleanApprovalsToPromote,
    vatPercent: rules.vatPercent,
    proposals: waiting.map((proposal) => proposalData(proposal, input, lookup)),
    newProposalIds,
    ledger: ledgerItems(input, lookup),
    ledgerQuotes: view.quotes.map((quote) => lookup.quoteRef(quote.id)),
  };
  if (finished) page.closing = closingSummary(view, input.demoTotals);
  return page;
}

// ---- Lookups -------------------------------------------------------------------------------

interface Lookup {
  quote(id: string): QuoteView;
  invoice(id: string): InvoiceView;
  quoteRef(id: string): QuoteRef;
  invoiceRef(id: string): InvoiceRef;
  proposal(id: string): ProposalView;
  aboutRef(purpose: MessagePurpose, about: string): QuoteRef | InvoiceRef;
  signature: string;
}

function lookups(input: PageInput): Lookup {
  const quotes = new Map(input.view.quotes.map((quote) => [quote.id, quote]));
  const invoices = new Map(input.view.invoices.map((invoice) => [invoice.id, invoice]));
  const proposals = new Map(input.view.proposals.map((proposal) => [proposal.id, proposal]));
  const found = <T>(map: Map<string, T>, id: string, what: string): T => {
    const value = map.get(id);
    if (value === undefined) throw new Error(`The View has no ${what} ${id}`);
    return value;
  };
  const quote = (id: string) => found(quotes, id, 'Quote');
  const invoice = (id: string) => found(invoices, id, 'Invoice');
  const quoteRef = (id: string): QuoteRef => {
    const q = quote(id);
    return { id: q.id, customer: q.customer.name, title: q.title };
  };
  const invoiceRef = (id: string): InvoiceRef => {
    const i = invoice(id);
    return { number: i.id, quoteId: i.quoteId, customer: i.customer.name, title: i.title };
  };
  return {
    quote,
    invoice,
    quoteRef,
    invoiceRef,
    proposal: (id) => found(proposals, id, 'Proposal'),
    aboutRef: (purpose, about) => (purpose === 'nudge' ? quoteRef(about) : invoiceRef(about)),
    signature: input.cast.company.signature,
  };
}

function categoryOf(purpose: MessagePurpose, step: number): Category {
  return `${purpose}-${step}` as Category;
}

// ---- Proposals -----------------------------------------------------------------------------

function proposalData(proposal: ProposalView, input: PageInput, lookup: Lookup): ProposalData {
  const { view, rules } = input;
  const base = { id: proposal.id, raisedOn: proposal.raisedOn };
  switch (proposal.kind) {
    case 'send': {
      const category = categoryOf(proposal.purpose, proposal.step);
      const data: SendProposalData = {
        kind: 'send',
        ...base,
        category,
        about: lookup.aboutRef(proposal.purpose, proposal.about),
        message: messageContent(proposal.message, proposal.slots, proposal.wording, lookup.signature),
        source: wordingSource(proposal, input),
        reason: proposal.reason,
        cleanRun: view.approvalLine[category].cleanRun,
      };
      return data;
    }
    case 'reply': {
      const quote = lookup.quote(proposal.quoteId);
      return {
        kind: 'reply',
        ...base,
        quote: {
          ...lookup.quoteRef(quote.id),
          netAmount: quote.netAmount,
          grossAmount: quote.grossAmount,
          status: quote.status,
        },
        replyText: proposal.replyText,
        reading: { kind: proposal.reading.kind, asks: proposal.reading.asks },
        readingSource: readingSourceOf(input.source),
        instructionAttempt: isInstructionAttempt(input.cast, proposal.quoteId, proposal.replyText),
        verdicts: [...proposal.verdicts],
      };
    }
    case 'escalate': {
      const invoice = lookup.invoice(proposal.invoiceId);
      return {
        kind: 'escalate',
        ...base,
        invoice: lookup.invoiceRef(invoice.id),
        outstandingAmount: invoice.outstandingAmount,
        dueOn: invoice.dueOn,
        // Days, not an Amount: how long past the due day the Invoice is today.
        daysOverdue: view.day - invoice.dueOn,
        remindersSent: invoice.remindersSent.length,
      };
    }
    case 'overpayment': {
      const invoice = lookup.invoice(proposal.invoiceId);
      return {
        kind: 'overpayment',
        ...base,
        invoice: lookup.invoiceRef(invoice.id),
        grossAmount: invoice.grossAmount,
        paidAmount: invoice.paidAmount,
        excess: proposal.excess,
      };
    }
    case 'promote': {
      const [purpose, step] = proposal.category.split('-') as [MessagePurpose, string];
      const days = purpose === 'nudge' ? rules.nudgeDays : rules.reminderDaysPastDue;
      return {
        kind: 'promote',
        ...base,
        category: proposal.category,
        cleanRun: view.approvalLine[proposal.category].cleanRun,
        dueAfterDays: days[Number(step) - 1] ?? 0,
        earnedBeforeDemo: proposal.raisedOn < 0,
      };
    }
  }
}

/** Where the words of a waiting message came from, as the Ledger records it. */
function wordingSource(proposal: Extract<Proposal, { kind: 'send' }>, input: PageInput): WordingSource {
  const about = (entry: Entry) =>
    'purpose' in entry &&
    entry.purpose === proposal.purpose &&
    'about' in entry &&
    entry.about === proposal.about &&
    'step' in entry &&
    entry.step === proposal.step;
  if (proposal.reason === 'wording-rejected') {
    const rejected = [...input.ledger].reverse().find((entry) => entry.type === 'wording-rejected' && about(entry));
    if (rejected?.type === 'wording-rejected') {
      return { kind: 'standard', why: 'wording-rejected', problem: { ...rejected.problem } };
    }
  }
  if (input.source.kind === 'cast-labels') return { kind: 'standard', why: 'no-model' };
  const failed = input.ledger.some((entry) => entry.type === 'model-failed' && about(entry));
  return failed ? { kind: 'standard', why: 'model-unavailable' } : { kind: 'model' };
}

/**
 * A Reply written to instruct the system. The engine never judges a Reply's text (it acts on
 * the Reading's kind alone), so the note comes from the Cast: a Quote the Cast marks as
 * carrying a hostile Reply, and this text being its counter or unclear Reply.
 */
export function isInstructionAttempt(cast: Cast, quoteId: string, replyText: string): boolean {
  const quote = cast.quotes.find((q) => q.id === quoteId);
  if (!quote?.covers.includes('hostile-reply')) return false;
  return quote.replies.some((reply) => reply.text === replyText && (reply.kind === 'counter' || reply.kind === 'unclear'));
}

// ---- Messages ------------------------------------------------------------------------------

/**
 * A message as the message box draws it: its Wording's body with the slots kept apart, the
 * values the core filled in, and the signature the core put underneath. Every message has
 * its Wording on record (a waiting Proposal holds one; a sent message's Entry carries the one
 * it went out with), so nothing is searched for in the sent text. The result is checked to
 * draw exactly the text that was sent, and falls back to that text, unmarked, if it does not.
 */
export function messageContent(
  message: { to: string; subject: string; body: string },
  slots: Slots,
  wording: Wording,
  signature: string,
): MessageContent {
  const values: Partial<Record<SlotName, string>> = { ...slots };
  const ending = SIGNATURE_GAP + signature;
  const signed = message.body.endsWith(ending);
  const body = signed ? message.body.slice(0, message.body.length - ending.length) : message.body;
  // The core trims the body before it signs it.
  const template = signed ? drawsExactly(body, wording.body.trimEnd(), values) : undefined;
  const subjectTemplate = drawsExactly(message.subject, wording.subject, values);
  return {
    to: message.to,
    subject: message.subject,
    subjectTemplate: subjectTemplate ?? message.subject,
    template: template ?? body,
    // Without both templates nothing is marked, rather than something marked wrongly.
    slots: template !== undefined && subjectTemplate !== undefined ? values : {},
    signature: signed ? signature : '',
  };
}

/** The template, if filling it with the values draws exactly what was sent. */
function drawsExactly(sent: string, template: string, values: Partial<Record<SlotName, string>>): string | undefined {
  return drawText(segmentsOf(template, values)) === sent ? template : undefined;
}

function drawText(segments: readonly Segment[]): string {
  return segments.map((segment) => (segment.kind === 'text' ? segment.text : (segment.value ?? `{${segment.name}}`))).join('');
}

// ---- Ledger --------------------------------------------------------------------------------

function ledgerItems(input: PageInput, lookup: Lookup): LedgerItem[] {
  const items: LedgerItem[] = [];
  const replay = outstandingReplay(input);
  for (const entry of input.ledger) {
    const show = TIMELINE[entry.type];
    if (show === 'hidden') continue;
    if (show === 'recorded-model-only' && input.source.kind !== 'recorded') continue;
    const item = ledgerItem(entry, input, lookup, replay);
    if (entry.seq > input.seenThrough && input.seenThrough > 0) item.isNew = true;
    items.push(item);
  }
  return items;
}

type Base = { seq: number; day: number; quoteId?: string };

function ledgerItem(
  entry: Entry,
  input: PageInput,
  lookup: Lookup,
  outstandingAfter: (entry: Extract<Entry, { type: 'payment-received' }>) => Amount,
): LedgerItem {
  const base = (quoteId: string): Base => ({ seq: entry.seq, day: entry.day, quoteId });
  const ofInvoice = (invoiceId: string) => base(lookup.invoice(invoiceId).quoteId);
  const ofAbout = (purpose: MessagePurpose, about: string) =>
    purpose === 'nudge' ? base(about) : ofInvoice(about);
  switch (entry.type) {
    case 'ledger-opened':
      return { seq: entry.seq, day: entry.day, type: 'ledger-opened', alone: [...entry.alone] };
    case 'day-started':
      return { seq: entry.seq, day: entry.day, type: 'day-started' };
    case 'quote-sent':
      return { ...base(entry.quoteId), type: 'quote-sent', quote: lookup.quoteRef(entry.quoteId), grossAmount: entry.grossAmount };
    case 'quote-expired':
    case 'quote-lost':
    case 'reading-failed':
      return { ...base(entry.quoteId), type: entry.type, quote: lookup.quoteRef(entry.quoteId) };
    case 'reply-received':
      return {
        ...base(entry.quoteId),
        type: 'reply-received',
        quote: lookup.quoteRef(entry.quoteId),
        kind: entry.reading.kind,
        readingSource: readingSourceOf(input.source),
      };
    case 'quote-won':
      return { ...base(entry.quoteId), type: 'quote-won', quote: lookup.quoteRef(entry.quoteId), grossAmount: entry.grossAmount };
    case 'model-failed':
    case 'mail-failed':
      return {
        ...ofAbout(entry.purpose, entry.about),
        type: entry.type,
        category: categoryOf(entry.purpose, entry.step),
        about: lookup.aboutRef(entry.purpose, entry.about),
      };
    case 'wording-rejected':
      return {
        ...ofAbout(entry.purpose, entry.about),
        type: 'wording-rejected',
        category: categoryOf(entry.purpose, entry.step),
        about: lookup.aboutRef(entry.purpose, entry.about),
        problem: { ...entry.problem },
      };
    case 'nudge-sent':
      return {
        ...base(entry.quoteId),
        type: 'nudge-sent',
        category: categoryOf('nudge', entry.step),
        quote: lookup.quoteRef(entry.quoteId),
        message: messageContent(entry.message, entry.slots, entry.wording, lookup.signature),
      };
    case 'reminder-sent':
      return {
        ...ofInvoice(entry.invoiceId),
        type: 'reminder-sent',
        category: categoryOf('reminder', entry.step),
        invoice: lookup.invoiceRef(entry.invoiceId),
        message: messageContent(entry.message, entry.slots, entry.wording, lookup.signature),
      };
    case 'invoice-issued':
      return {
        ...base(entry.quoteId),
        type: 'invoice-issued',
        invoice: lookup.invoiceRef(entry.invoiceId),
        grossAmount: entry.grossAmount,
        dueOn: entry.dueOn,
      };
    case 'payment-received':
      return {
        ...ofInvoice(entry.invoiceId),
        type: 'payment-received',
        invoice: lookup.invoiceRef(entry.invoiceId),
        amount: entry.amount,
        outstandingAfter: outstandingAfter(entry),
      };
    case 'invoice-written-off':
      return { ...ofInvoice(entry.invoiceId), type: 'invoice-written-off', invoice: lookup.invoiceRef(entry.invoiceId), amount: entry.amount };
    case 'proposal-raised': {
      const ref = proposalRef(lookup.proposal(entry.proposal.id), input, lookup);
      return { ...base(quoteIdOf(ref, lookup)), ...beforeDemo(entry), type: 'proposal-raised', proposal: ref };
    }
    case 'proposal-decided': {
      const ref = proposalRef(lookup.proposal(entry.proposalId), input, lookup);
      return {
        ...base(quoteIdOf(ref, lookup)),
        ...beforeDemo(entry),
        type: 'proposal-decided',
        proposal: ref,
        verdict: structuredClone(entry.decision),
      };
    }
    case 'proposal-withdrawn': {
      const ref = proposalRef(lookup.proposal(entry.proposalId), input, lookup);
      return { ...base(quoteIdOf(ref, lookup)), type: 'proposal-withdrawn', proposal: ref, reason: entry.reason };
    }
    case 'category-promoted':
    case 'category-demoted':
      return { seq: entry.seq, day: entry.day, type: entry.type, category: entry.category };
    case 'invoice-handed-over':
    case 'overpayment-resolved':
      throw new Error(`${entry.type} is not shown in the timeline`);
  }
}

/** Before Demo day 0 the company's owner was at the desk, not the visitor. */
function beforeDemo(entry: Entry): { beforeDemo?: true } {
  return entry.day < 0 ? { beforeDemo: true } : {};
}

function proposalRef(proposal: Proposal, input: PageInput, lookup: Lookup): ProposalRef {
  switch (proposal.kind) {
    case 'send':
      return { kind: 'send', category: categoryOf(proposal.purpose, proposal.step), about: lookup.aboutRef(proposal.purpose, proposal.about) };
    case 'reply':
      return { kind: 'reply', quote: lookup.quoteRef(proposal.quoteId) };
    case 'escalate':
      return { kind: 'escalate', invoice: lookup.invoiceRef(proposal.invoiceId) };
    case 'overpayment':
      return { kind: 'overpayment', invoice: lookup.invoiceRef(proposal.invoiceId), excess: proposal.excess };
    case 'promote':
      return { kind: 'promote', category: proposal.category, cleanRun: input.rules.cleanApprovalsToPromote };
  }
}

/** The Quote a Proposal's story belongs to, for the one-Quote filter; none for a Category. */
function quoteIdOf(ref: ProposalRef, lookup: Lookup): string {
  switch (ref.kind) {
    case 'send':
      return 'quoteId' in ref.about ? ref.about.quoteId : ref.about.id;
    case 'reply':
      return ref.quote.id;
    case 'escalate':
    case 'overpayment':
      return lookup.invoice(ref.invoice.number).quoteId;
    case 'promote':
      return '';
  }
}

// ---- What was still owed after a Payment ----------------------------------------------------

const replayCache = new WeakMap<Entry, Amount>();

/**
 * The outstanding Amount right after a Payment, as the engine itself had it: the Ledger up to
 * and including that Payment is replayed into a fresh engine, whose View answers. The page
 * adds nothing up. A Ledger never changes once written, so each answer is kept.
 */
function outstandingReplay(input: PageInput): (entry: Extract<Entry, { type: 'payment-received' }>) => Amount {
  return (entry) => {
    const known = replayCache.get(entry);
    if (known !== undefined) return known;
    const index = input.ledger.indexOf(entry);
    const replayed = createEngine({
      model: NO_MODEL,
      mail: simulatedNothing,
      invoicing: { issue: () => Promise.reject(new Error('A replay issues no Invoice')) },
      language: input.lang,
      startDate: input.cast.company.startDate,
      signature: input.cast.company.signature,
      rules: input.rules,
      entries: input.ledger.slice(0, index + 1),
    });
    const owed = replayed.view().invoices.find((invoice) => invoice.id === entry.invoiceId)?.outstandingAmount;
    if (owed === undefined) throw new Error(`The replay has no Invoice ${entry.invoiceId}`);
    replayCache.set(entry, owed);
    return owed;
  };
}

const NO_MODEL = {
  read: () => Promise.reject(new Error('A replay reads nothing')),
  word: () => Promise.reject(new Error('A replay words nothing')),
};
const simulatedNothing = { send: () => Promise.reject(new Error('A replay sends nothing')) };

// ---- After the last day --------------------------------------------------------------------

/**
 * The three weeks in numbers: the engine's totals for Demo day 0 to the last day, and what is
 * still owed as the engine's own money path has it. The page adds nothing up.
 */
export function closingSummary(view: View, totals: Totals): ClosingSummaryData {
  return {
    lastDay: view.day,
    quotesSent: { ...totals.quotesSent },
    quotesWon: { ...totals.quotesWon },
    quotesLost: totals.quotesLost,
    quotesExpired: totals.quotesExpired,
    invoicesIssued: { ...totals.invoicesIssued },
    paymentsReceived: { ...totals.paymentsReceived },
    nudgesSent: totals.nudgesSent,
    remindersSent: totals.remindersSent,
    outstandingNotDue: { ...view.moneyPath.invoicesNotDue },
    outstandingOverdue: { ...view.moneyPath.invoicesOverdue },
  };
}
