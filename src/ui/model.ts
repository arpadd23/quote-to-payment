// The demo page's own data shapes. Components take these as props and never import the
// engine. Where the core already exports a type it is reused; the rest is filled by
// src/ui/adapter.ts from the engine's View, Briefing and Ledger.

import type { Amount, Category, Day, Language, ReplyKind, ReplyVerdict, WordingProblem, WordingProblemCode } from '../core';

export type { Amount, Category, Day, Language, ReplyKind, ReplyVerdict, WordingProblem, WordingProblemCode };

/**
 * Who read the Replies and wrote the Wordings on this page. `cast-labels` is the stand-in
 * that answers each Reply with the label the Cast's author wrote and writes no Wording.
 */
export type ReadingSource = 'model' | 'cast-labels';

/** What every component needs to print numbers and dates. */
export interface Locale {
  lang: Language;
  /** Calendar date of Demo day 0 as YYYY-MM-DD. */
  startDate: string;
}

export type SlotName = 'grossAmount' | 'outstandingAmount' | 'quoteDate' | 'dueDate' | 'daysOverdue' | 'invoiceNumber';

/** A count and a gross Amount total. */
export interface Tally {
  count: number;
  amount: Amount;
}

export interface MoneyPathData {
  openQuotes: Tally;
  jobsInProgress: Tally;
  invoicesNotDue: Tally;
  invoicesOverdue: Tally;
  paid: Tally;
}

export interface BriefingData {
  day: Day;
  yesterday: {
    nudgesSent: number;
    remindersSent: number;
    repliesReceived: number;
    quotesSent: Tally;
    quotesWon: Tally;
    quotesLost: number;
    quotesExpired: number;
    invoicesIssued: Tally;
    paymentsReceived: Tally;
  };
  atStartOfDay: {
    outstanding: Tally;
    overdue: Tally;
    waitingProposals: number;
  };
}

export interface ApprovalLineRow {
  category: Category;
  mode: 'ask' | 'alone';
  /** Approvals without an edit since the last edit or rejection. */
  cleanRun: number;
}

/** What a Quote is, in the words a screen needs. */
export interface QuoteRef {
  id: string;
  customer: string;
  title: string;
}

/** What an Invoice is, in the words a screen needs. `number` is the invoice number. */
export interface InvoiceRef {
  number: string;
  quoteId: string;
  customer: string;
  title: string;
}

/**
 * A message as the screen shows it: the Wording with its slots, the values the core filled
 * into them, and the signature the core puts underneath. Rendering from the Wording rather
 * than from the filled text is what lets the screen mark exactly what code inserted.
 */
export interface MessageContent {
  to: string;
  /** The subject as sent. */
  subject: string;
  /** The Wording's subject with slots in curly braces; what an edit starts from. */
  subjectTemplate: string;
  /** The Wording's body with slots in curly braces, for example `{grossAmount}`. */
  template: string;
  slots: Partial<Record<SlotName, string>>;
  signature: string;
}

/** Where the words of a message came from. */
export type WordingSource =
  | { kind: 'model' }
  | { kind: 'standard'; why: 'model-unavailable' }
  /** No model writes Wordings on this page (the Cast-labels stand-in). */
  | { kind: 'standard'; why: 'no-model' }
  /** What the check objected to, quoted to the Approver. */
  | { kind: 'standard'; why: 'wording-rejected'; problem: WordingProblem };

export interface SendProposalData {
  kind: 'send';
  id: string;
  raisedOn: Day;
  category: Category;
  about: QuoteRef | InvoiceRef;
  message: MessageContent;
  source: WordingSource;
  /** Why it did not go alone. */
  reason: 'category-asks' | 'wording-rejected' | 'send-failed';
  /** The Category's clean run today, shown next to the reason. */
  cleanRun: number;
}

export interface ReplyProposalData {
  kind: 'reply';
  id: string;
  raisedOn: Day;
  quote: QuoteRef & { netAmount: Amount; grossAmount: Amount; status: 'open' | 'won' | 'lost' | 'expired' };
  replyText: string;
  reading: { kind: ReplyKind; asks: string };
  /** Whether the Reading is a model's or the Cast's hand-written label. */
  readingSource: ReadingSource;
  /** The Reply's text tried to instruct the system. Set by whoever knows; the core does not judge it. */
  instructionAttempt: boolean;
  /**
   * The verdicts the core accepts on it now, in the order the card offers them, copied from the
   * core's view. The page does not work out which ones take effect.
   */
  verdicts: readonly ReplyVerdict[];
}

export interface EscalateProposalData {
  kind: 'escalate';
  id: string;
  raisedOn: Day;
  invoice: InvoiceRef;
  outstandingAmount: Amount;
  dueOn: Day;
  daysOverdue: number;
  remindersSent: number;
}

export interface OverpaymentProposalData {
  kind: 'overpayment';
  id: string;
  raisedOn: Day;
  invoice: InvoiceRef;
  grossAmount: Amount;
  paidAmount: Amount;
  excess: Amount;
}

export interface PromoteProposalData {
  kind: 'promote';
  id: string;
  raisedOn: Day;
  category: Category;
  cleanRun: number;
  /** The day after sending (a Nudge) or after the due date (a Reminder) this message is due. */
  dueAfterDays: number;
  /** The run was earned before Demo day 0, by the Cast's Approver, not by the visitor. */
  earnedBeforeDemo: boolean;
}

export type ProposalData =
  | SendProposalData
  | ReplyProposalData
  | EscalateProposalData
  | OverpaymentProposalData
  | PromoteProposalData;

/** The Approver's verdicts, as the buttons name them. Mirrors the core's Decision. */
export type Verdict =
  | { kind: 'send'; verdict: 'approve' | 'reject'; edited?: { subject: string; body: string } }
  | { kind: 'reply'; verdict: ReplyVerdict; agreedNetAmount?: Amount }
  | { kind: 'escalate'; verdict: 'hand-over' | 'write-off' | 'wait' }
  | { kind: 'overpayment'; verdict: 'refund' | 'keep-as-credit' }
  | { kind: 'promote'; verdict: 'approve' | 'reject' };

/** What a Ledger sentence says a Proposal was about. */
export type ProposalRef =
  | { kind: 'send'; category: Category; about: QuoteRef | InvoiceRef }
  | { kind: 'reply'; quote: QuoteRef }
  | { kind: 'escalate'; invoice: InvoiceRef }
  | { kind: 'overpayment'; invoice: InvoiceRef; excess: Amount }
  | { kind: 'promote'; category: Category; cleanRun: number };

interface LedgerItemBase {
  seq: number;
  day: Day;
  /** The Quote this Entry belongs to, for the one-Quote filter. */
  quoteId?: string;
  /** Arrived with the latest day; gets the one designed motion. */
  isNew?: boolean;
  /** Happened before Demo day 0, when the company's owner, not the visitor, was deciding. */
  beforeDemo?: boolean;
}

export type WithdrawnReason =
  | 'later-step-due'
  | 'quote-closed'
  | 'reply-received'
  | 'later-reply'
  | 'run-broken'
  | 'invoice-paid'
  | 'escalation-raised';

/**
 * One Ledger Entry, resolved into the words a sentence needs. The adapter maps the core's
 * Entries onto these; Entry types the timeline does not show have no member here (see
 * TIMELINE in src/ui/adapter.ts).
 */
export type LedgerItem = LedgerItemBase &
  (
    | { type: 'ledger-opened'; alone: readonly Category[] }
    | { type: 'day-started' }
    | { type: 'quote-sent'; quote: QuoteRef; grossAmount: Amount }
    | { type: 'quote-expired'; quote: QuoteRef }
    | { type: 'quote-lost'; quote: QuoteRef }
    | { type: 'reading-failed'; quote: QuoteRef }
    | { type: 'reply-received'; quote: QuoteRef; kind: ReplyKind; readingSource: ReadingSource }
    | { type: 'quote-won'; quote: QuoteRef; grossAmount: Amount }
    | { type: 'model-failed'; category: Category; about: QuoteRef | InvoiceRef }
    | { type: 'wording-rejected'; category: Category; about: QuoteRef | InvoiceRef; problem: WordingProblem }
    | { type: 'mail-failed'; category: Category; about: QuoteRef | InvoiceRef }
    | { type: 'nudge-sent'; category: Category; quote: QuoteRef; message: MessageContent }
    | { type: 'proposal-raised'; proposal: ProposalRef }
    | { type: 'proposal-decided'; proposal: ProposalRef; verdict: Verdict }
    | { type: 'category-promoted'; category: Category }
    | { type: 'category-demoted'; category: Category }
    | { type: 'proposal-withdrawn'; proposal: ProposalRef; reason: WithdrawnReason }
    | { type: 'invoice-issued'; invoice: InvoiceRef; grossAmount: Amount; dueOn: Day }
    | { type: 'reminder-sent'; category: Category; invoice: InvoiceRef; message: MessageContent }
    | { type: 'payment-received'; invoice: InvoiceRef; amount: Amount; outstandingAfter: Amount }
    | { type: 'invoice-written-off'; invoice: InvoiceRef; amount: Amount }
  );

export type LedgerItemType = LedgerItem['type'];

/** The three weeks in numbers, computed from the Ledger after the last Demo day. */
export interface ClosingSummaryData {
  lastDay: Day;
  quotesSent: Tally;
  quotesWon: Tally;
  quotesLost: number;
  quotesExpired: number;
  invoicesIssued: Tally;
  paymentsReceived: Tally;
  nudgesSent: number;
  remindersSent: number;
  /** Today's money path, as the engine gives it: outstanding and not yet due. */
  outstandingNotDue: Tally;
  /** Today's money path, as the engine gives it: outstanding and past the due day. */
  outstandingOverdue: Tally;
}

/** Where the model output on the page came from. */
export type ModelOutputSource =
  /** `costUsd` is null when a model that answered has no known price. */
  | { kind: 'recorded'; recordedOn: string; model: string; costUsd: number | null }
  /** No model and no recording: Readings are the Cast's labels, messages the standard text. */
  | { kind: 'cast-labels' };
