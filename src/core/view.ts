// The snapshot a screen shows, read off the folded state. Every value is copied out, so a
// caller holding a View cannot reach into the engine's state.

import { moneyPathOf } from './briefing';
import { CATEGORIES } from './cadence';
import type { Entry, InvoiceState, State } from './ledger';
import { outstandingOf, statusOf } from './ledger';
import { offeredReplyVerdicts } from './replies';
import type { Category, CategoryLine, InvoiceView, Proposal, ProposalView, View } from './types';

type SendProposal = Extract<Proposal, { kind: 'send' }>;

/** The message and slots a waiting send Proposal would go out with on the current Demo day. */
export type CurrentRendering = (proposal: SendProposal) => Pick<SendProposal, 'message' | 'slots'>;

export function viewOf(state: State, entries: readonly Entry[], current: CurrentRendering): View {
  const approvalLine = Object.fromEntries(
    CATEGORIES.map((category): [Category, CategoryLine] => [
      category,
      { mode: state.mode[category], cleanRun: state.cleanRun[category] },
    ]),
  ) as Record<Category, CategoryLine>;
  return {
    day: state.day,
    quotes: [...state.quotes.values()].map((quote) => ({
      id: quote.id,
      customer: { ...quote.customer },
      title: quote.title,
      netAmount: quote.netAmount,
      vatAmount: quote.vatAmount,
      grossAmount: quote.grossAmount,
      sentOn: quote.sentOn,
      status: quote.status,
      nudgesSent: [...quote.nudgesSent],
      replies: quote.replies.map((reply) => structuredClone(reply)),
    })),
    jobs: [...state.jobs.values()].map((job) => ({ ...job })),
    invoices: [...state.invoices.values()].map(invoiceView),
    proposals: [...state.proposals.values()].map((proposal) => structuredClone(proposalView(state, proposal, current))),
    approvalLine,
    moneyPath: moneyPathOf(state, entries),
  };
}

function proposalView(state: State, proposal: Proposal, current: CurrentRendering): ProposalView {
  switch (proposal.kind) {
    case 'send':
      // A waiting send Proposal holds a Wording, not a finished message: what it shows is what
      // approving it now would send. Decided and withdrawn ones show what the fold recorded.
      return proposal.status === 'waiting' ? { ...proposal, ...current(proposal) } : proposal;
    case 'reply': {
      // What decide would accept right now, so a Quote that expired meanwhile offers the expired
      // verdicts, led by the one the Reading points to.
      const quote = state.quotes.get(proposal.quoteId);
      if (!quote) throw new Error(`Ledger is inconsistent: no Quote ${proposal.quoteId}`);
      const verdicts = proposal.status === 'waiting' ? [...offeredReplyVerdicts(quote.status, proposal.reading.kind)] : [];
      return { ...proposal, verdicts };
    }
    default:
      return proposal;
  }
}

function invoiceView(invoice: InvoiceState): InvoiceView {
  return {
    id: invoice.id,
    jobId: invoice.jobId,
    quoteId: invoice.quoteId,
    customer: { ...invoice.customer },
    title: invoice.title,
    netAmount: invoice.netAmount,
    vatAmount: invoice.vatAmount,
    grossAmount: invoice.grossAmount,
    issuedOn: invoice.issuedOn,
    dueOn: invoice.dueOn,
    paidAmount: invoice.paidAmount,
    outstandingAmount: outstandingOf(invoice),
    status: statusOf(invoice),
    remindersSent: [...invoice.remindersSent],
  };
}
