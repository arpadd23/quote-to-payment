// "A due message" in docs/core-interface.md, shared by Nudges and Reminders: the Wording,
// the guard, the slots, the signature, the Approval line, and the Decisions on send
// Proposals. What differs between the two purposes (what the message is about, which slots
// it fills and how a sent one is recorded) comes in as a DueMessage.

import { raisePromotionIfEarned, withdrawPromotionIfRunBroken } from './approval-line';
import { categoryOf, messageKey } from './cadence';
import { raiseProposal } from './context';
import type { Core } from './context';
import type { Fact } from './ledger';
import { standardWording } from './standard-wordings';
import { checkWording, fillSlots, isWording, signBody } from './wording';
import type { SlotValues } from './wording';
import type { Decision, MessagePurpose, OutgoingMessage, Proposal, SendProposalBody, Slots, Wording, WordingRequest } from './types';

export interface DueMessage {
  purpose: MessagePurpose;
  /** Quote id for a Nudge, Invoice id for a Reminder. */
  about: string;
  step: number;
  request: WordingRequest;
  to: string;
  /** Every slot the purpose allows, formatted from the Ledger as it stands when the message is made. */
  values: SlotValues;
  /** The Entry that records the message as sent, with the Wording it was filled from. */
  sent(wording: Wording, message: OutgoingMessage, slots: Slots): Fact;
}

export async function handleDueMessage(core: Core, due: DueMessage): Promise<void> {
  const { state } = core;
  const about = { purpose: due.purpose, about: due.about, step: due.step };

  let wording = await askModelForWording(core, due.request);
  if (wording === undefined) {
    core.append({ type: 'model-failed', day: state.day, ...about });
    wording = standardWording(due.request);
  }

  let reason: SendProposalBody['reason'] = 'category-asks';
  const check = checkWording(wording, due.request);
  if (!check.ok) {
    core.append({ type: 'wording-rejected', day: state.day, ...about, wording, problem: check.problem });
    wording = standardWording(due.request);
    reason = 'wording-rejected';
  }

  const { message, slots } = render(core, due, wording);
  if (reason === 'category-asks' && state.mode[categoryOf(due.purpose, due.step)] === 'alone') {
    try {
      await core.mail.send(message);
    } catch (error) {
      // One refused message must not stop the morning for everyone else, and the Proposal
      // counts as handling the step, so it is not tried again behind the Approver's back.
      core.append({ type: 'mail-failed', day: state.day, ...about, problem: problemOf(error) });
      raiseProposal(core, { kind: 'send', ...about, wording, message, slots, reason: 'send-failed' });
      return;
    }
    core.append(due.sent(wording, message, slots));
  } else {
    raiseProposal(core, { kind: 'send', ...about, wording, message, slots, reason });
  }
}

/** The Wording with its slots filled and the signature under it, as the customer would get it. */
export function render(core: Core, due: DueMessage, wording: Wording): { message: OutgoingMessage; slots: Slots } {
  const { filled, slots } = fillSlots(wording, due.values);
  return {
    message: {
      key: messageKey(due.purpose, due.about, due.step),
      to: due.to,
      subject: filled.subject,
      body: signBody(filled.body, core.signature),
    },
    slots,
  };
}

/**
 * A send Decision. `due` is the message as it would be made on the current Demo day; the caller builds it only
 * after re-checking that the Quote or Invoice may still be written to. What was stored when
 * the Proposal was raised is never sent: a Reminder approved days later must name the days
 * overdue and the outstanding Amount of the day it goes out.
 */
export async function decideSend(
  core: Core,
  proposal: Extract<Proposal, { kind: 'send' }>,
  decision: Extract<Decision, { kind: 'send' }>,
  due: DueMessage,
): Promise<void> {
  const { state } = core;
  const category = categoryOf(proposal.purpose, proposal.step);
  if (state.sentKeys.has(proposal.message.key)) throw new Error(`${proposal.message.key} was already sent`);

  if (decision.verdict === 'reject') {
    if (decision.edited !== undefined) throw new Error('An edited Wording goes with approve, not reject');
    core.append({ type: 'proposal-decided', day: state.day, proposalId: proposal.id, decision });
    withdrawPromotionIfRunBroken(core, category);
    return;
  }

  let wording = proposal.wording;
  if (decision.edited !== undefined) {
    const check = checkWording(decision.edited, due.request);
    if (!check.ok) throw new Error(`The edited Wording was rejected: ${check.problem.code} "${check.problem.found}"`);
    wording = decision.edited;
  }
  // Filled today, edited or not: the same rendering the view shows for a waiting Proposal.
  const { message, slots } = render(core, due, wording);
  // Sent before anything is recorded: if the Mail port fails, the command fails with the
  // Ledger untouched and the Proposal still waiting.
  await core.mail.send(message);
  core.append({ type: 'proposal-decided', day: state.day, proposalId: proposal.id, decision });
  core.append(due.sent(wording, message, slots));
  withdrawPromotionIfRunBroken(core, category);
  raisePromotionIfEarned(core, category);
}

async function askModelForWording(core: Core, request: WordingRequest): Promise<Wording | undefined> {
  try {
    const wording: unknown = await core.model.word(request);
    return isWording(wording) ? { subject: wording.subject, body: wording.body } : undefined;
  } catch {
    return undefined;
  }
}

// What the port said goes to the Approver as words to read; a cap keeps a port that dumps
// a whole stack trace from filling the Ledger.
const PROBLEM_MAX_CHARACTERS = 300;

function problemOf(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return [...text].slice(0, PROBLEM_MAX_CHARACTERS).join('');
}
