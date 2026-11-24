// Reminders and escalation: what the morning run does about Invoices past their due day, and
// what a Reminder fills into its slots. The path a due message takes is shared with Nudges
// (due-message.ts).

import { latestDueStep } from './cadence';
import { isSend, raiseProposal, withdrawAbout } from './context';
import type { Core } from './context';
import { handleDueMessage } from './due-message';
import type { DueMessage } from './due-message';
import { formatAmount, formatDay } from './format';
import type { InvoiceState } from './ledger';
import { outstandingOf } from './ledger';
import type { Proposal } from './types';

/**
 * Whether anything may still be sent about the Invoice: something is owed, nobody has taken
 * it out of the system's hands, and escalation has not been raised. After escalation the
 * Approver decides, whatever the verdict, so no Reminder follows it.
 */
function mayRemind(invoice: InvoiceState): boolean {
  return outstandingOf(invoice) > 0 && !invoice.handedOver && invoice.writtenOffAmount === 0 && !invoice.escalationRaised;
}

/** The Reminder part of the morning run, after the Nudges. */
export async function handleDueReminders(core: Core): Promise<void> {
  const { state, rules } = core;
  for (const invoice of [...state.invoices.values()]) {
    if (!mayRemind(invoice)) continue;
    const daysPastDue = state.day - invoice.dueOn;
    // From the escalation day the escalation, raised next in this same run, takes over.
    if (daysPastDue >= rules.escalateDaysPastDue) continue;
    const step = latestDueStep(daysPastDue, rules.reminderDaysPastDue);
    if (step === undefined || step <= invoice.lastHandledStep) continue;
    withdrawAbout(core, { invoiceId: invoice.id }, (proposal) => proposal.kind === 'send' && proposal.step < step, 'later-step-due');
    await handleDueMessage(core, dueReminder(core, invoice, step));
  }
}

/**
 * The last part of the morning run. Raised on the first morning at or past the escalation
 * day, so a Ledger that skipped the day exactly still gets it, and only once per Invoice.
 */
export function raiseDueEscalations(core: Core): void {
  const { state, rules } = core;
  for (const invoice of [...state.invoices.values()]) {
    if (!mayRemind(invoice) || state.day - invoice.dueOn < rules.escalateDaysPastDue) continue;
    withdrawAbout(core, { invoiceId: invoice.id }, isSend, 'escalation-raised');
    raiseProposal(core, { kind: 'escalate', invoiceId: invoice.id });
  }
}

/** The Reminder a send Proposal is about, re-checked: the state may have moved on since it was raised. */
export function reminderForDecision(core: Core, proposal: Extract<Proposal, { kind: 'send' }>): DueMessage {
  const invoice = existingInvoice(core, proposal.about);
  if (!mayRemind(invoice)) throw new Error(`Invoice ${invoice.id} may no longer be reminded about`);
  return dueReminder(core, invoice, proposal.step);
}

/**
 * The Reminder a send Proposal is about, as it would be made on the current Demo day, without
 * the re-checks: for showing a waiting Proposal and checking an edit, which send nothing.
 * Filling it today is what keeps the outstanding Amount and the days overdue right however
 * long the Proposal waits (never-event 3).
 */
export function reminderFor(core: Core, proposal: Extract<Proposal, { kind: 'send' }>): DueMessage {
  return dueReminder(core, existingInvoice(core, proposal.about), proposal.step);
}

function existingInvoice(core: Core, invoiceId: string): InvoiceState {
  const invoice = core.state.invoices.get(invoiceId);
  if (!invoice) throw new Error(`Ledger is inconsistent: no Invoice ${invoiceId}`);
  return invoice;
}

function dueReminder(core: Core, invoice: InvoiceState, step: number): DueMessage {
  const { language, startDate, state } = core;
  return {
    purpose: 'reminder',
    about: invoice.id,
    step,
    request: {
      purpose: 'reminder',
      step,
      customer: { name: invoice.customer.name, kind: invoice.customer.kind },
      jobTitle: invoice.title,
      language,
    },
    to: invoice.customer.email,
    values: {
      outstandingAmount: formatAmount(outstandingOf(invoice), language),
      grossAmount: formatAmount(invoice.grossAmount, language),
      dueDate: formatDay(startDate, invoice.dueOn, language),
      daysOverdue: String(state.day - invoice.dueOn),
      invoiceNumber: invoice.id,
    },
    sent: (wording, message, slots) => ({ type: 'reminder-sent', day: state.day, invoiceId: invoice.id, step, wording, message, slots }),
  };
}
