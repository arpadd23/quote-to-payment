// Nudges: what the morning run does about open Quotes, and what a Nudge fills into its slots.
// The path a due message takes is shared with Reminders (due-message.ts).

import { latestDueStep } from './cadence';
import { withdrawAbout } from './context';
import type { Core } from './context';
import { handleDueMessage } from './due-message';
import type { DueMessage } from './due-message';
import { formatAmount, formatDay } from './format';
import type { QuoteState } from './ledger';
import type { Proposal } from './types';

/** The Nudge part of the morning run, after expiry. */
export async function handleDueNudges(core: Core): Promise<void> {
  const { state, rules } = core;
  for (const quote of [...state.quotes.values()]) {
    // A Reply stops the Cadence for good, even if the Quote stays open.
    if (quote.status !== 'open' || quote.replies.length > 0) continue;
    const step = latestDueStep(state.day - quote.sentOn, rules.nudgeDays);
    if (step === undefined || step <= quote.lastHandledStep) continue;
    withdrawAbout(core, { quoteId: quote.id }, (proposal) => proposal.kind === 'send' && proposal.step < step, 'later-step-due');
    await handleDueMessage(core, dueNudge(core, quote, step));
  }
}

/** The Nudge a send Proposal is about, re-checked: the state may have moved on since it was raised. */
export function nudgeForDecision(core: Core, proposal: Extract<Proposal, { kind: 'send' }>): DueMessage {
  const quote = core.state.quotes.get(proposal.about);
  if (!quote || quote.status !== 'open') throw new Error(`Quote ${proposal.about} is no longer open`);
  if (quote.replies.length > 0) throw new Error(`Quote ${quote.id} has a Reply, so its Cadence has stopped`);
  return dueNudge(core, quote, proposal.step);
}

/**
 * The Nudge a send Proposal is about, as it would be made on the current Demo day, without
 * the re-checks: for showing a waiting Proposal and checking an edit, which send nothing.
 */
export function nudgeFor(core: Core, proposal: Extract<Proposal, { kind: 'send' }>): DueMessage {
  const quote = core.state.quotes.get(proposal.about);
  if (!quote) throw new Error(`Ledger is inconsistent: no Quote ${proposal.about}`);
  return dueNudge(core, quote, proposal.step);
}

function dueNudge(core: Core, quote: QuoteState, step: number): DueMessage {
  return {
    purpose: 'nudge',
    about: quote.id,
    step,
    request: {
      purpose: 'nudge',
      step,
      customer: { name: quote.customer.name, kind: quote.customer.kind },
      jobTitle: quote.title,
      language: core.language,
    },
    to: quote.customer.email,
    values: {
      grossAmount: formatAmount(quote.grossAmount, core.language),
      quoteDate: formatDay(core.startDate, quote.sentOn, core.language),
    },
    sent: (wording, message, slots) => ({ type: 'nudge-sent', day: core.state.day, quoteId: quote.id, step, wording, message, slots }),
  };
}
