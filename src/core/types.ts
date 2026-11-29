// The public vocabulary of the core, as fixed in docs/core-interface.md.
// Ledger Entries live in ledger.ts because they are the core's own record format.

import type { Entry } from './ledger';

/** Whole days since the demo's first day. Negative for things that happened before it. */
export type Day = number;
/** Whole forints. Only the core creates or changes one. */
export type Amount = number;
export type Language = 'hu' | 'en';

export type ReplyKind = 'accept' | 'decline' | 'question' | 'counter' | 'unclear';

/** A claim about one Reply. The core acts on `kind` only; `asks` is shown to the Approver. */
export interface Reading {
  kind: ReplyKind;
  asks: string;
}

export type MessagePurpose = 'nudge' | 'reminder';

export interface WordingRequest {
  purpose: MessagePurpose;
  /** 1-based Cadence step. */
  step: number;
  customer: { name: string; kind: 'person' | 'company' };
  jobTitle: string;
  language: Language;
}

/** Text with slots in curly braces, for example `{grossAmount}`. No number of its own. */
export interface Wording {
  subject: string;
  body: string;
}

/**
 * Why a Wording failed checkWording. Machine-readable, so a screen can say it in its own
 * language: the first six are the Number guard, `earlier-message` and `collection` are the
 * claim rules, the rest are about slots and empty text.
 */
export type WordingProblemCode =
  | 'digit'
  | 'percent'
  | 'currency'
  | 'discount'
  | 'number-word'
  | 'date-word'
  | 'earlier-message'
  | 'collection'
  | 'unknown-slot'
  | 'slot-not-allowed'
  | 'unmatched-brace'
  | 'missing-slot'
  | 'empty';

export interface WordingProblem {
  code: WordingProblemCode;
  /**
   * The text that failed, as written in the Wording; empty for `empty`. For `missing-slot`,
   * the slot the Wording leaves out, written as it would appear, for example `{dueDate}`.
   * For a claim made of two words, the stretch from the first to the second ("korábbi
   * levelünkben", "late fee").
   */
  found: string;
}

export type WordingCheck = { ok: true } | { ok: false; problem: WordingProblem };

export type SlotName ='grossAmount' | 'outstandingAmount' | 'quoteDate' | 'dueDate' | 'daysOverdue' | 'invoiceNumber';

/** The text the core filled into each slot a Wording uses, so a screen can mark what code inserted. */
export type Slots = Readonly<Partial<Record<SlotName, string>>>;

export interface Model {
  read(input: { replyText: string; quoteTitle: string; language: Language }): Promise<Reading>;
  word(request: WordingRequest): Promise<Wording>;
}

export interface OutgoingMessage {
  /** Deterministic, for example `nudge:Q-12:2`. The same key is never sent twice. */
  key: string;
  to: string;
  subject: string;
  body: string;
}

export interface Mail {
  send(message: OutgoingMessage): Promise<void>;
}

export interface Invoicing {
  issue(request: {
    jobId: string;
    customer: Customer;
    title: string;
    netAmount: Amount;
    vatAmount: Amount;
    grossAmount: Amount;
    issuedOn: Day;
    dueOn: Day;
  }): Promise<{ invoiceNumber: string }>;
}

export interface Customer {
  id: string;
  name: string;
  kind: 'person' | 'company';
  email: string;
}

export interface Rules {
  nudgeDays: readonly number[];
  quoteExpiresAfterDays: number;
  vatPercent: number;
  paymentTermDays: number;
  reminderDaysPastDue: readonly number[];
  escalateDaysPastDue: number;
  cleanApprovalsToPromote: number;
}

export type Category = 'nudge-1' | 'nudge-2' | 'nudge-3' | 'reminder-1' | 'reminder-2';

export interface EngineOptions {
  model: Model;
  mail: Mail;
  invoicing: Invoicing;
  language: Language;
  /** Calendar date of Day 0 as YYYY-MM-DD. Used only to print dates in messages. */
  startDate: string;
  /** Closing lines the core puts under every message, for example a name and role. */
  signature: string;
  /** The Demo day a new Ledger starts on. Default 0. Negative to play in history first. */
  firstDay?: Day;
  rules?: Partial<Rules>;
  /** Categories that already go alone when a new Ledger starts. Default: none. */
  alone?: readonly Category[];
  /** Resume from an existing Ledger. The engine's state is a pure function of these. */
  entries?: readonly Entry[];
}

export interface QuoteInput {
  id: string;
  customer: Customer;
  title: string;
  netAmount: Amount;
  sentOn?: Day;
}

export interface Engine {
  // Commands. Each appends Entries; none returns state.
  sendQuote(quote: QuoteInput): Promise<void>;
  receiveReply(quoteId: string, text: string): Promise<void>;
  completeJob(jobId: string): Promise<void>;
  receivePayment(invoiceId: string, amount: Amount): Promise<void>;
  decide(proposalId: string, decision: Decision): Promise<void>;
  demote(category: Category): Promise<void>;
  /** Moves the Demo day forward by one and does the morning run. */
  advanceDay(): Promise<void>;

  // Queries. All computed from the Ledger.
  ledger(): readonly Entry[];
  view(): View;
  briefing(day: Day): Briefing;
  /**
   * The counts and Tallies of the Entries dated `fromDay` to `toDay`, both included, by the
   * same code as a Briefing's `yesterday`. Throws for a reversed span, a day that is not
   * whole, or a span reaching before the Ledger opened or past the current Demo day.
   */
  totals(fromDay: Day, toDay: Day): Totals;
  /**
   * Runs checkWording on an Approver's edit of a waiting send Proposal, with the customer
   * name and job title of its Quote or Invoice, before it is submitted. Records nothing.
   */
  checkEdit(proposalId: string, edited: Wording): WordingCheck;
  /** The Rules the engine runs on: the defaults with any overrides merged in. A copy. */
  rules(): Rules;
  /**
   * Net, VAT and gross for a net Amount under the engine's VAT rule, exactly as winning a
   * Quote at that agreed net Amount would record them. Throws unless it is a positive whole
   * number of forints. Records nothing.
   */
  previewAmounts(netAmount: Amount): Amounts;
}

/** A net Amount with the VAT and gross the core computed for it. */
export interface Amounts {
  netAmount: Amount;
  vatAmount: Amount;
  grossAmount: Amount;
}

export type ProposalStatus = 'waiting' | 'decided' | 'withdrawn';

interface ProposalBase {
  id: string;
  raisedOn: Day;
  status: ProposalStatus;
}

export interface SendProposalBody {
  kind: 'send';
  purpose: MessagePurpose;
  step: number;
  /** Quote id for a Nudge, Invoice id for a Reminder. */
  about: string;
  wording: Wording;
  /**
   * While waiting: the Wording with every slot filled from the Ledger as it stands now,
   * exactly what approving it would send. Once approved: the message as sent. Rejected or
   * withdrawn: the rendering of the day it was raised.
   */
  message: OutgoingMessage;
  /** What the core filled into the slots to make `message`. */
  slots: Slots;
  /** Why it did not go alone. */
  reason: 'category-asks' | 'wording-rejected' | 'send-failed';
}

/** A Proposal as raised, before the Ledger gives it a status. */
export type ProposalBody =
  | SendProposalBody
  | { kind: 'reply'; quoteId: string; replyText: string; reading: Reading }
  | { kind: 'escalate'; invoiceId: string }
  | { kind: 'overpayment'; invoiceId: string; excess: Amount }
  | { kind: 'promote'; category: Category };

export type Proposal = ProposalBase & ProposalBody;

/**
 * A reply Decision's verdict. Which ones `decide` accepts depends on the Quote's status when it
 * runs; a waiting reply Proposal in the view lists them.
 */
export type ReplyVerdict = 'win' | 'lose' | 'keep-open' | 'noted';

export type Decision =
  | { kind: 'send'; verdict: 'approve' | 'reject'; edited?: Wording }
  | { kind: 'reply'; verdict: ReplyVerdict; agreedNetAmount?: Amount }
  | { kind: 'escalate'; verdict: 'hand-over' | 'write-off' | 'wait' }
  | { kind: 'overpayment'; verdict: 'refund' | 'keep-as-credit' }
  | { kind: 'promote'; verdict: 'approve' | 'reject' };

export type QuoteStatus = 'open' | 'won' | 'lost' | 'expired';

export interface QuoteView {
  id: string;
  customer: Customer;
  title: string;
  netAmount: Amount;
  vatAmount: Amount;
  grossAmount: Amount;
  sentOn: Day;
  status: QuoteStatus;
  /** Cadence steps whose Nudge actually went out, in order. */
  nudgesSent: readonly number[];
  /** In the order they arrived. */
  replies: readonly ReplyView[];
}

export interface ReplyView {
  day: Day;
  text: string;
  reading: Reading;
}

export interface CategoryLine {
  mode: 'ask' | 'alone';
  /** Approvals without an edit since the last edit or rejection. */
  cleanRun: number;
}

export interface JobView {
  id: string;
  quoteId: string;
  status: 'open' | 'done';
}

export type InvoiceStatus = 'unpaid' | 'part-paid' | 'paid' | 'handed-over' | 'written-off';

export interface InvoiceView {
  /** The invoice number the Invoicing port returned. */
  id: string;
  jobId: string;
  quoteId: string;
  customer: Customer;
  title: string;
  netAmount: Amount;
  vatAmount: Amount;
  grossAmount: Amount;
  issuedOn: Day;
  dueOn: Day;
  /** Every Payment received against it, an overpayment's excess included. */
  paidAmount: Amount;
  outstandingAmount: Amount;
  status: InvoiceStatus;
  /** Reminder steps that actually went out, in order. */
  remindersSent: readonly number[];
}

/** A count and a gross Amount total. */
export interface Tally {
  count: number;
  amount: Amount;
}

/** Where the money stands, left to right. Gross Amounts. */
export interface MoneyPath {
  /** Quotes still open. */
  openQuotes: Tally;
  /** Won, Job not done yet. */
  jobsInProgress: Tally;
  /** Issued, outstanding, not past the due day (outstanding Amount). */
  invoicesNotDue: Tally;
  /** Outstanding and past the due day (outstanding Amount). */
  invoicesOverdue: Tally;
  /** Count of Payments and their total since the Ledger opened. */
  paid: Tally;
}

/**
 * A Proposal as the view shows it. A reply Proposal also carries the verdicts `decide` accepts
 * for it now, in the order a screen offers them (the one its Reading points to first), and none
 * once it is decided or withdrawn. The view computes them; neither the Ledger nor the folded
 * state stores them.
 */
export type ProposalView =
  | Exclude<Proposal, { kind: 'reply' }>
  | (Extract<Proposal, { kind: 'reply' }> & { verdicts: readonly ReplyVerdict[] });

/** A snapshot for a screen. */
export interface View {
  day: Day;
  quotes: readonly QuoteView[];
  jobs: readonly JobView[];
  invoices: readonly InvoiceView[];
  proposals: readonly ProposalView[];
  approvalLine: Readonly<Record<Category, CategoryLine>>;
  moneyPath: MoneyPath;
}

/** What the Entries of a span of days add up to. Tallies are gross Amounts; Payments as received. */
export interface Totals {
  nudgesSent: number;
  remindersSent: number;
  repliesReceived: number;
  quotesSent: Tally;
  quotesWon: Tally;
  quotesLost: number;
  quotesExpired: number;
  invoicesIssued: Tally;
  paymentsReceived: Tally;
}

export interface Briefing {
  /** The morning this Briefing is for. `yesterday` covers Entries dated day - 1. */
  day: Day;
  yesterday: Totals;
  /** The state at the start of `day`, after its morning run and before that day's Replies and Payments. */
  atStartOfDay: {
    outstanding: Tally;
    overdue: Tally;
    waitingProposals: number;
  };
}
