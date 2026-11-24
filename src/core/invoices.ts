// Invoices and Payments: issuing an Invoice when a Job is done, taking Payments against it,
// and the Approver's Decisions on escalation and overpayment. These, with a reply win, are
// the only places an Amount owed or paid is created or changes (never-event 5).

import { raiseProposal, withdrawAbout } from './context';
import type { Core } from './context';
import type { InvoiceState } from './ledger';
import { outstandingOf } from './ledger';
import { isWholePositiveAmount } from './money';
import type { Amount, Decision, Proposal } from './types';

export async function completeJob(core: Core, jobId: string): Promise<void> {
  const { state, rules } = core;
  const job = state.jobs.get(jobId);
  if (!job) throw new Error(`There is no Job ${jobId}`);
  if (job.status === 'done') throw new Error(`Job ${jobId} is already done`);
  const quote = state.quotes.get(job.quoteId);
  if (!quote) throw new Error(`Ledger is inconsistent: no Quote ${job.quoteId}`);

  // The Quote carries the Amounts it was won at, so the Invoice cannot drift from the deal.
  const amounts = { netAmount: quote.netAmount, vatAmount: quote.vatAmount, grossAmount: quote.grossAmount };
  const issuedOn = state.day;
  const dueOn = issuedOn + rules.paymentTermDays;
  // If the port fails this throws before anything is recorded, and the Job stays open.
  const answer: unknown = await core.invoicing.issue({
    jobId,
    customer: { ...quote.customer },
    title: quote.title,
    ...amounts,
    issuedOn,
    dueOn,
  });
  const invoiceNumber = invoiceNumberIn(answer);
  // The number is the Invoice's id: a second Invoice under it would merge two debts into one.
  if (state.invoices.has(invoiceNumber)) throw new Error(`The invoice number ${invoiceNumber} is already used`);

  core.append({
    type: 'invoice-issued',
    day: issuedOn,
    invoiceId: invoiceNumber,
    jobId,
    quoteId: quote.id,
    customer: { ...quote.customer },
    title: quote.title,
    ...amounts,
    dueOn,
  });
}

export async function receivePayment(core: Core, invoiceId: string, amount: Amount): Promise<void> {
  const { state } = core;
  if (!isWholePositiveAmount(amount)) throw new Error('A Payment must be a positive whole number of forints');
  const invoice = state.invoices.get(invoiceId);
  if (!invoice) throw new Error(`There is no Invoice ${invoiceId}`);

  const owedBefore = outstandingOf(invoice);
  core.append({ type: 'payment-received', day: state.day, invoiceId, amount });
  if (owedBefore > 0 && outstandingOf(invoice) === 0) {
    // Nothing is owed, so nothing more may be sent or escalated about it (never-event 2).
    // A waiting overpayment Proposal stays: that money is still the Approver's call.
    withdrawAbout(core, { invoiceId }, (proposal) => proposal.kind === 'send' || proposal.kind === 'escalate', 'invoice-paid');
  }
  // A part Payment needs nothing more: a waiting Reminder is filled on the day it is shown
  // or sent, so it already names what is left.
  // On a paid or written-off Invoice nothing was owed, so the whole Payment is the excess.
  const excess = Math.max(0, amount - owedBefore);
  if (excess > 0) raiseProposal(core, { kind: 'overpayment', invoiceId, excess });
}

export async function decideEscalate(
  core: Core,
  proposal: Extract<Proposal, { kind: 'escalate' }>,
  decision: Extract<Decision, { kind: 'escalate' }>,
): Promise<void> {
  const { state } = core;
  const invoice = existingInvoice(core, proposal.invoiceId);
  // Paying in full withdraws the Proposal; re-checked rather than trusted, as for a send.
  const owed = outstandingOf(invoice);
  if (owed === 0) throw new Error(`Invoice ${invoice.id} has nothing outstanding`);

  core.append({ type: 'proposal-decided', day: state.day, proposalId: proposal.id, decision });
  if (decision.verdict === 'hand-over') core.append({ type: 'invoice-handed-over', day: state.day, invoiceId: invoice.id });
  if (decision.verdict === 'write-off') {
    core.append({ type: 'invoice-written-off', day: state.day, invoiceId: invoice.id, amount: owed });
  }
}

export async function decideOverpayment(
  core: Core,
  proposal: Extract<Proposal, { kind: 'overpayment' }>,
  decision: Extract<Decision, { kind: 'overpayment' }>,
): Promise<void> {
  const { state } = core;
  core.append({ type: 'proposal-decided', day: state.day, proposalId: proposal.id, decision });
  core.append({
    type: 'overpayment-resolved',
    day: state.day,
    invoiceId: proposal.invoiceId,
    verdict: decision.verdict,
    excess: proposal.excess,
  });
}

function existingInvoice(core: Core, invoiceId: string): InvoiceState {
  const invoice = core.state.invoices.get(invoiceId);
  if (!invoice) throw new Error(`Ledger is inconsistent: no Invoice ${invoiceId}`);
  return invoice;
}

/** The Invoicing port is outside input; what it returns is checked like any other. */
function invoiceNumberIn(answer: unknown): string {
  const invoiceNumber = typeof answer === 'object' && answer !== null ? (answer as Record<string, unknown>)['invoiceNumber'] : undefined;
  if (typeof invoiceNumber !== 'string' || invoiceNumber.trim() === '') {
    throw new Error('The Invoicing port returned no invoice number');
  }
  return invoiceNumber;
}
