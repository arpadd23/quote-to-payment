// The Ledger's Entry types and the fold that turns Entries into the engine's state.
// State is only ever changed by applying an Entry, which is what makes an engine rebuilt
// from another engine's Ledger indistinguishable from the original.

import { CATEGORIES, categoryOf } from './cadence';
import type {
  Amount,
  Category,
  Customer,
  Day,
  Decision,
  InvoiceStatus,
  MessagePurpose,
  OutgoingMessage,
  Proposal,
  ProposalBody,
  QuoteStatus,
  Reading,
  Slots,
  Wording,
  WordingProblem,
} from './types';

/** One fact, with the Day it happened. The engine adds the sequence number. */
export type Fact = { day: Day } & (
  /** Always the first Entry. `day` is the Demo day the Ledger starts on. */
  | { type: 'ledger-opened'; alone: readonly Category[] }
  | { type: 'day-started' }
  /** `day` is the day the Quote was sent, which may be before the day it was recorded. */
  | {
      type: 'quote-sent';
      quoteId: string;
      customer: Customer;
      title: string;
      netAmount: Amount;
      vatAmount: Amount;
      grossAmount: Amount;
    }
  | { type: 'quote-expired'; quoteId: string }
  | { type: 'quote-lost'; quoteId: string }
  /** The Model failed or returned something that is not a Reading; the Reply was read as unclear. */
  | { type: 'reading-failed'; quoteId: string; problem: string }
  /** The text as received, and the Reading the core acted on. */
  | { type: 'reply-received'; quoteId: string; text: string; reading: Reading }
  /**
   * Creates the Job. Carries the Amounts the Quote was won at: the Quote's own, or those
   * recomputed from an agreed net Amount in a reply Decision.
   */
  | {
      type: 'quote-won';
      quoteId: string;
      jobId: string;
      netAmount: Amount;
      vatAmount: Amount;
      grossAmount: Amount;
    }
  /** The Model failed or returned something that is not a Wording; the standard Wording was used. */
  | { type: 'model-failed'; purpose: MessagePurpose; about: string; step: number }
  /**
   * A Model Wording failed checkWording; the standard Wording was used and the message became
   * a Proposal. `wording` is the rejected text, kept so the Approver can see what was refused.
   */
  | { type: 'wording-rejected'; purpose: MessagePurpose; about: string; step: number; wording: Wording; problem: WordingProblem }
  /** `wording` is what `message` was filled from: the Model's, the standard one, or the Approver's edit. */
  | { type: 'nudge-sent'; quoteId: string; step: number; wording: Wording; message: OutgoingMessage; slots: Slots }
  /**
   * Also marks its Job done: a Job is done exactly when its Invoice is issued, and one Entry
   * for both means no Ledger can hold a done Job without an Invoice. `day` is the issue day.
   */
  | {
      type: 'invoice-issued';
      invoiceId: string;
      jobId: string;
      quoteId: string;
      customer: Customer;
      title: string;
      netAmount: Amount;
      vatAmount: Amount;
      grossAmount: Amount;
      dueOn: Day;
    }
  /** Always recorded as received, whatever the Invoice's state; an excess is the Approver's call. */
  | { type: 'payment-received'; invoiceId: string; amount: Amount }
  | { type: 'reminder-sent'; invoiceId: string; step: number; wording: Wording; message: OutgoingMessage; slots: Slots }
  /** Follows an escalate Decision with hand-over. */
  | { type: 'invoice-handed-over'; invoiceId: string }
  /** Follows an escalate Decision with write-off; `amount` is what was outstanding and is no longer owed. */
  | { type: 'invoice-written-off'; invoiceId: string; amount: Amount }
  /** Follows an overpayment Decision. Moving money back is outside the system; this records the choice. */
  | { type: 'overpayment-resolved'; invoiceId: string; verdict: 'refund' | 'keep-as-credit'; excess: Amount }
  /** The Mail port refused a message the morning run tried to send alone; it became a Proposal. */
  | { type: 'mail-failed'; purpose: MessagePurpose; about: string; step: number; problem: string }
  | { type: 'proposal-raised'; proposal: ProposalBody & { id: string } }
  | { type: 'proposal-decided'; proposalId: string; decision: Decision }
  /** Follows the approved promote Decision; from here on the Category goes alone. */
  | { type: 'category-promoted'; category: Category }
  /** The Approver took a Category back to asking; its run starts again from zero. */
  | { type: 'category-demoted'; category: Category }
  | {
      type: 'proposal-withdrawn';
      proposalId: string;
      /**
       * later-step-due: catch-up replaced it. quote-closed: its Quote is no longer open.
       * reply-received: a Reply stopped the Cadence. later-reply: a newer Reply about the
       * same Quote replaced this reply Proposal. run-broken: an edit or a rejection broke the
       * run a promote Proposal rested on. invoice-paid: nothing is outstanding any more.
       * escalation-raised: from here on no Reminder goes out for the Invoice.
       */
      reason:
        | 'later-step-due'
        | 'quote-closed'
        | 'reply-received'
        | 'later-reply'
        | 'run-broken'
        | 'invoice-paid'
        | 'escalation-raised';
    }
);

export type Entry = Fact & { seq: number };

export interface QuoteState {
  id: string;
  customer: Customer;
  title: string;
  netAmount: Amount;
  vatAmount: Amount;
  grossAmount: Amount;
  sentOn: Day;
  status: QuoteStatus;
  nudgesSent: number[];
  /** Highest Cadence step that was sent or proposed. Nothing at or below it is handled again. */
  lastHandledStep: number;
  /** In the order they arrived. Any Reply stops the Cadence for good. */
  replies: ReplyState[];
}

export interface ReplyState {
  day: Day;
  text: string;
  reading: Reading;
}

export interface JobState {
  id: string;
  quoteId: string;
  status: 'open' | 'done';
}

export interface InvoiceState {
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
  writtenOffAmount: Amount;
  handedOver: boolean;
  remindersSent: number[];
  /** Highest Reminder step that was sent or proposed. Nothing at or below it is handled again. */
  lastHandledStep: number;
  /** Once raised, no Reminder is due for the Invoice again, whatever the Decision. */
  escalationRaised: boolean;
}

/** What is still owed. Never below zero: an excess is credit to sort out, not a negative debt. */
export function outstandingOf(invoice: InvoiceState): Amount {
  return Math.max(0, invoice.grossAmount - invoice.paidAmount - invoice.writtenOffAmount);
}

export function statusOf(invoice: InvoiceState): InvoiceStatus {
  if (invoice.writtenOffAmount > 0) return 'written-off';
  if (outstandingOf(invoice) === 0) return 'paid';
  if (invoice.handedOver) return 'handed-over';
  return invoice.paidAmount > 0 ? 'part-paid' : 'unpaid';
}

export interface State {
  day: Day;
  quotes: Map<string, QuoteState>;
  jobs: Map<string, JobState>;
  invoices: Map<string, InvoiceState>;
  proposals: Map<string, Proposal>;
  sentKeys: Set<string>;
  cleanRun: Record<Category, number>;
  mode: Record<Category, CategoryMode>;
}

export type CategoryMode = 'ask' | 'alone';

export function emptyState(): State {
  return {
    day: 0,
    quotes: new Map(),
    jobs: new Map(),
    invoices: new Map(),
    proposals: new Map(),
    sentKeys: new Set(),
    cleanRun: perCategory(0),
    mode: perCategory<CategoryMode>('ask'),
  };
}

function perCategory<T>(value: T): Record<Category, T> {
  return Object.fromEntries(CATEGORIES.map((category) => [category, value])) as Record<Category, T>;
}

export function apply(state: State, entry: Entry): void {
  switch (entry.type) {
    case 'ledger-opened':
      state.day = entry.day;
      for (const category of entry.alone) state.mode[category] = 'alone';
      return;
    case 'day-started':
      state.day = entry.day;
      return;
    case 'quote-sent':
      state.quotes.set(entry.quoteId, {
        id: entry.quoteId,
        customer: entry.customer,
        title: entry.title,
        netAmount: entry.netAmount,
        vatAmount: entry.vatAmount,
        grossAmount: entry.grossAmount,
        sentOn: entry.day,
        status: 'open',
        nudgesSent: [],
        lastHandledStep: 0,
        replies: [],
      });
      return;
    case 'quote-expired':
      quote(state, entry.quoteId).status = 'expired';
      return;
    case 'quote-lost':
      quote(state, entry.quoteId).status = 'lost';
      return;
    case 'reply-received':
      quote(state, entry.quoteId).replies.push({ day: entry.day, text: entry.text, reading: entry.reading });
      return;
    case 'quote-won': {
      const q = quote(state, entry.quoteId);
      q.status = 'won';
      q.netAmount = entry.netAmount;
      q.vatAmount = entry.vatAmount;
      q.grossAmount = entry.grossAmount;
      state.jobs.set(entry.jobId, { id: entry.jobId, quoteId: entry.quoteId, status: 'open' });
      return;
    }
    case 'model-failed':
    case 'wording-rejected':
    case 'mail-failed':
    case 'reading-failed':
      return;
    case 'nudge-sent': {
      const q = quote(state, entry.quoteId);
      q.nudgesSent.push(entry.step);
      q.lastHandledStep = Math.max(q.lastHandledStep, entry.step);
      state.sentKeys.add(entry.message.key);
      recordAsSent(state, entry);
      return;
    }
    case 'invoice-issued': {
      const job = state.jobs.get(entry.jobId);
      if (!job) throw new Error(`Ledger is inconsistent: no Job ${entry.jobId}`);
      job.status = 'done';
      state.invoices.set(entry.invoiceId, {
        id: entry.invoiceId,
        jobId: entry.jobId,
        quoteId: entry.quoteId,
        customer: entry.customer,
        title: entry.title,
        netAmount: entry.netAmount,
        vatAmount: entry.vatAmount,
        grossAmount: entry.grossAmount,
        issuedOn: entry.day,
        dueOn: entry.dueOn,
        paidAmount: 0,
        writtenOffAmount: 0,
        handedOver: false,
        remindersSent: [],
        lastHandledStep: 0,
        escalationRaised: false,
      });
      return;
    }
    case 'payment-received':
      invoice(state, entry.invoiceId).paidAmount += entry.amount;
      return;
    case 'reminder-sent': {
      const i = invoice(state, entry.invoiceId);
      i.remindersSent.push(entry.step);
      i.lastHandledStep = Math.max(i.lastHandledStep, entry.step);
      state.sentKeys.add(entry.message.key);
      recordAsSent(state, entry);
      return;
    }
    case 'invoice-handed-over':
      invoice(state, entry.invoiceId).handedOver = true;
      return;
    case 'invoice-written-off':
      invoice(state, entry.invoiceId).writtenOffAmount += entry.amount;
      return;
    case 'overpayment-resolved':
      return;
    case 'proposal-raised': {
      const { proposal } = entry;
      state.proposals.set(proposal.id, { ...proposal, raisedOn: entry.day, status: 'waiting' });
      if (proposal.kind === 'send') {
        const subject = proposal.purpose === 'nudge' ? quote(state, proposal.about) : invoice(state, proposal.about);
        subject.lastHandledStep = Math.max(subject.lastHandledStep, proposal.step);
      }
      if (proposal.kind === 'escalate') invoice(state, proposal.invoiceId).escalationRaised = true;
      return;
    }
    case 'proposal-decided': {
      const proposal = waitingProposal(state, entry.proposalId);
      proposal.status = 'decided';
      if (proposal.kind === 'send' && entry.decision.kind === 'send') {
        const category = categoryOf(proposal.purpose, proposal.step);
        const clean = entry.decision.verdict === 'approve' && !isEdit(proposal.wording, entry.decision.edited);
        state.cleanRun[category] = clean ? state.cleanRun[category] + 1 : 0;
      }
      // A refused promotion means "not yet": the Category earns its next chance from scratch.
      if (proposal.kind === 'promote' && entry.decision.kind === 'promote' && entry.decision.verdict === 'reject') {
        state.cleanRun[proposal.category] = 0;
      }
      return;
    }
    case 'proposal-withdrawn':
      waitingProposal(state, entry.proposalId).status = 'withdrawn';
      return;
    case 'category-promoted':
      state.mode[entry.category] = 'alone';
      return;
    case 'category-demoted':
      state.mode[entry.category] = 'ask';
      state.cleanRun[entry.category] = 0;
      return;
  }
}

/**
 * A Proposal that was approved shows the message as it went out, and the Wording it went out
 * with, not what was stored when it was raised: that rendering may name other days overdue or
 * another outstanding Amount, and an Approver's edit replaces the Wording.
 * A key is sent once only, so at most one decided Proposal carries it.
 */
function recordAsSent(state: State, sent: Extract<Entry, { type: 'nudge-sent' | 'reminder-sent' }>): void {
  for (const proposal of state.proposals.values()) {
    if (proposal.kind === 'send' && proposal.status === 'decided' && proposal.message.key === sent.message.key) {
      proposal.wording = sent.wording;
      proposal.message = sent.message;
      proposal.slots = sent.slots;
    }
  }
}

/** An "edit" that leaves the Wording exactly as proposed is not an edit. */
export function isEdit(proposed: Wording, edited: Wording | undefined): boolean {
  return edited !== undefined && (edited.subject !== proposed.subject || edited.body !== proposed.body);
}

function quote(state: State, quoteId: string): QuoteState {
  const found = state.quotes.get(quoteId);
  if (!found) throw new Error(`Ledger is inconsistent: no Quote ${quoteId}`);
  return found;
}

function invoice(state: State, invoiceId: string): InvoiceState {
  const found = state.invoices.get(invoiceId);
  if (!found) throw new Error(`Ledger is inconsistent: no Invoice ${invoiceId}`);
  return found;
}

function waitingProposal(state: State, proposalId: string): Proposal {
  const found = state.proposals.get(proposalId);
  if (!found || found.status !== 'waiting') {
    throw new Error(`Ledger is inconsistent: Proposal ${proposalId} is not waiting`);
  }
  return found;
}
