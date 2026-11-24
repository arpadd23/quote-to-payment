// What the engine's parts share: the folded state, the resolved rules, the ports, and the
// one way to change anything, which is appending a Fact. Each part (nudges, replies,
// invoices, reminders, the Approval line) is a set of functions over this, so none of them
// can keep state of its own that a rebuilt engine would not have.

import type { Fact, State } from './ledger';
import type { Invoicing, Language, Mail, Model, ProposalBody, Rules } from './types';

export interface Core {
  readonly state: State;
  readonly rules: Rules;
  readonly model: Model;
  readonly mail: Mail;
  readonly invoicing: Invoicing;
  readonly language: Language;
  readonly startDate: string;
  readonly signature: string;
  append(fact: Fact): void;
}

export type WithdrawalReason = Extract<Fact, { type: 'proposal-withdrawn' }>['reason'];

export function raiseProposal(core: Core, proposal: ProposalBody): void {
  const id = `P-${core.state.proposals.size + 1}`;
  core.append({ type: 'proposal-raised', day: core.state.day, proposal: { id, ...proposal } });
}

type QuoteClosing = Extract<Fact, { type: 'quote-won' | 'quote-lost' | 'quote-expired' }>;

/**
 * Every way a Quote stops being open goes through here, so none of them can leave a send
 * Proposal waiting about a Quote nothing more may be sent for. Expiry spares a waiting
 * reply Proposal: a customer who wrote and got no Decision must not drop off the
 * Approver's list just because the Quote ran out meanwhile.
 */
export function closeQuote(core: Core, closing: QuoteClosing): void {
  core.append(closing);
  const which = closing.type === 'quote-expired' ? isSend : () => true;
  withdrawAbout(core, { quoteId: closing.quoteId }, which, 'quote-closed');
}

/** What a Proposal can be about: a Quote (Nudges, Replies) or an Invoice (Reminders, escalation, overpayment). */
export type Subject = { quoteId: string } | { invoiceId: string };

/** Withdraws every waiting Proposal about the subject that `which` picks. */
export function withdrawAbout(
  core: Core,
  subject: Subject,
  which: (proposal: ProposalBody) => boolean,
  reason: WithdrawalReason,
): void {
  for (const proposal of core.state.proposals.values()) {
    if (proposal.status === 'waiting' && isAbout(proposal, subject) && which(proposal)) {
      core.append({ type: 'proposal-withdrawn', day: core.state.day, proposalId: proposal.id, reason });
    }
  }
}

export function isSend(proposal: ProposalBody): boolean {
  return proposal.kind === 'send';
}

function isAbout(proposal: ProposalBody, subject: Subject): boolean {
  if ('quoteId' in subject) {
    switch (proposal.kind) {
      case 'send':
        return proposal.purpose === 'nudge' && proposal.about === subject.quoteId;
      case 'reply':
        return proposal.quoteId === subject.quoteId;
      default:
        return false;
    }
  }
  switch (proposal.kind) {
    case 'send':
      return proposal.purpose === 'reminder' && proposal.about === subject.invoiceId;
    case 'escalate':
    case 'overpayment':
      return proposal.invoiceId === subject.invoiceId;
    default:
      return false;
  }
}
