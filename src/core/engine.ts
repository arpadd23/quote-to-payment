import { decidePromote, demote } from './approval-line';
import { briefingOf, totalsOf } from './briefing';
import { isCategory, quoteHasExpired } from './cadence';
import { closeQuote } from './context';
import type { Core } from './context';
import { decideSend, render } from './due-message';
import type { DueMessage } from './due-message';
import { parseStartDate } from './format';
import { completeJob, decideEscalate, decideOverpayment, receivePayment } from './invoices';
import { apply, emptyState } from './ledger';
import type { Entry, Fact } from './ledger';
import { amountsFromNet, isWholePositiveAmount } from './money';
import { handleDueNudges, nudgeFor, nudgeForDecision } from './nudges';
import { handleDueReminders, raiseDueEscalations, reminderFor, reminderForDecision } from './reminders';
import { decideReply, receiveReply } from './replies';
import { resolveRules } from './rules';
import { viewOf } from './view';
import { checkWording } from './wording';
import type { Decision, Engine, EngineOptions, Proposal, QuoteInput } from './types';

export function createEngine(options: EngineOptions): Engine {
  const rules = resolveRules(options.rules);
  parseStartDate(options.startDate);
  const { model, mail, invoicing, language, startDate, signature } = options;
  if (signature.trim() === '') throw new Error('signature must not be empty: it goes under every message');

  const entries: Entry[] = [];
  const state = emptyState();

  function append(fact: Fact): void {
    const entry = deepFreeze({ ...fact, seq: entries.length + 1 } as Entry);
    apply(state, entry);
    entries.push(entry);
  }

  const core: Core = { state, rules, model, mail, invoicing, language, startDate, signature, append };

  const resumeFrom = options.entries ?? [];
  if (resumeFrom.length === 0) {
    const firstDay = options.firstDay ?? 0;
    if (!Number.isInteger(firstDay)) throw new Error(`firstDay must be a whole Day, got ${firstDay}`);
    const alone = [...new Set(options.alone ?? [])];
    for (const category of alone) {
      if (!isCategory(category)) throw new Error(`alone: ${String(category)} is not a Category`);
    }
    append({ type: 'ledger-opened', day: firstDay, alone });
  }
  for (const entry of resumeFrom) {
    if (entry.seq !== entries.length + 1) {
      throw new Error(`Cannot resume: Entry ${entries.length + 1} has sequence number ${entry.seq}`);
    }
    // The opening Entry is what sets the first day and the Categories; one in the middle
    // would quietly rewrite both.
    if ((entry.seq === 1) !== (entry.type === 'ledger-opened')) {
      throw new Error('Cannot resume: a Ledger has exactly one ledger-opened Entry, and it comes first');
    }
    append(structuredClone(entry));
  }

  // Commands run one at a time. Without this, two overlapping calls (a double click on
  // "next day", or a Decision during the morning run) could both see a step as unhandled
  // while one of them waits on the Model, and the step would go out twice.
  let tail: Promise<unknown> = Promise.resolve();
  function serially<T>(command: () => Promise<T>): Promise<T> {
    const run = tail.then(command);
    tail = run.catch(() => undefined);
    return run;
  }

  async function morningRun(): Promise<void> {
    const day = state.day + 1;
    append({ type: 'day-started', day });

    for (const quote of [...state.quotes.values()]) {
      if (quote.status === 'open' && quoteHasExpired(day - quote.sentOn, rules)) {
        closeQuote(core, { type: 'quote-expired', day, quoteId: quote.id });
      }
    }
    await handleDueNudges(core);
    await handleDueReminders(core);
    raiseDueEscalations(core);
  }

  async function sendQuote(input: QuoteInput): Promise<void> {
    const sentOn = input.sentOn ?? state.day;
    if (input.id.trim() === '') throw new Error('A Quote needs an id');
    if (state.quotes.has(input.id)) throw new Error(`Quote ${input.id} was already sent`);
    if (!Number.isInteger(sentOn)) throw new Error(`sentOn must be a whole Day, got ${sentOn}`);
    if (sentOn > state.day) {
      throw new Error(`Quote ${input.id} cannot be sent on day ${sentOn}, after the current Demo day ${state.day}`);
    }
    if (!isWholePositiveAmount(input.netAmount)) {
      throw new Error(`The net Amount of Quote ${input.id} must be a positive whole number of forints`);
    }
    // Braces in the name or title would read as slots once copied into a standard Wording.
    for (const text of [input.customer.name, input.title]) {
      if (text.trim() === '' || /[{}]/.test(text)) {
        throw new Error(`Quote ${input.id} needs a customer name and title without curly braces`);
      }
    }
    if (input.customer.email.trim() === '') throw new Error(`Quote ${input.id} needs a customer email`);

    append({
      type: 'quote-sent',
      day: sentOn,
      quoteId: input.id,
      customer: { ...input.customer },
      title: input.title,
      ...amountsFromNet(input.netAmount, rules.vatPercent),
    });
  }

  async function decide(proposalId: string, decision: Decision): Promise<void> {
    const proposal = state.proposals.get(proposalId);
    if (!proposal) throw new Error(`There is no Proposal ${proposalId}`);
    if (proposal.kind !== decision.kind) {
      throw new Error(`Proposal ${proposalId} is a ${proposal.kind} Proposal, not ${decision.kind}`);
    }
    if (proposal.status !== 'waiting') {
      throw new Error(`Proposal ${proposalId} is ${proposal.status}, so it can no longer be decided`);
    }
    if (proposal.kind === 'send' && decision.kind === 'send') {
      const due = proposal.purpose === 'nudge' ? nudgeForDecision(core, proposal) : reminderForDecision(core, proposal);
      return decideSend(core, proposal, decision, due);
    }
    if (proposal.kind === 'reply' && decision.kind === 'reply') return decideReply(core, proposal, decision);
    if (proposal.kind === 'promote' && decision.kind === 'promote') return decidePromote(core, proposal, decision);
    if (proposal.kind === 'escalate' && decision.kind === 'escalate') return decideEscalate(core, proposal, decision);
    if (proposal.kind === 'overpayment' && decision.kind === 'overpayment') {
      return decideOverpayment(core, proposal, decision);
    }
    throw new Error(`Ledger is inconsistent: Proposal ${proposalId} has no known kind`);
  }

  /** checkEdit asks about an edit that decide could still take, so the same refusals apply. */
  function waitingSend(proposalId: string): Extract<Proposal, { kind: 'send' }> {
    const proposal = state.proposals.get(proposalId);
    if (!proposal) throw new Error(`There is no Proposal ${proposalId}`);
    if (proposal.kind !== 'send') throw new Error(`Proposal ${proposalId} is a ${proposal.kind} Proposal, not a send Proposal`);
    if (proposal.status !== 'waiting') {
      throw new Error(`Proposal ${proposalId} is ${proposal.status}, so it can no longer be edited`);
    }
    return proposal;
  }

  return {
    sendQuote: (quote) => serially(() => sendQuote(quote)),
    decide: (proposalId, decision) => serially(() => decide(proposalId, decision)),
    advanceDay: () => serially(morningRun),
    receiveReply: (quoteId, text) => serially(() => receiveReply(core, quoteId, text)),
    completeJob: (jobId) => serially(() => completeJob(core, jobId)),
    receivePayment: (invoiceId, amount) => serially(() => receivePayment(core, invoiceId, amount)),
    demote: (category) => serially(() => demote(core, category)),
    briefing: (day) => briefingOf(entries, state.day, day),
    totals: (fromDay, toDay) => totalsOf(entries, state.day, fromDay, toDay),
    ledger: () => [...entries],
    view: () => viewOf(state, entries, (proposal) => render(core, dueMessageOf(core, proposal), proposal.wording)),
    checkEdit: (proposalId, edited) => checkWording(edited, dueMessageOf(core, waitingSend(proposalId)).request),
    rules: () => structuredClone(rules),
    previewAmounts: (netAmount) => {
      if (!isWholePositiveAmount(netAmount)) throw new Error('A net Amount must be a positive whole number of forints');
      return amountsFromNet(netAmount, rules.vatPercent);
    },
  };
}

/** The message a send Proposal is about, as it would be made today; it sends nothing. */
function dueMessageOf(core: Core, proposal: Extract<Proposal, { kind: 'send' }>): DueMessage {
  return proposal.purpose === 'nudge' ? nudgeFor(core, proposal) : reminderFor(core, proposal);
}

/** Entries are facts; freezing them keeps a caller holding `ledger()` from rewriting history. */
function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const inner of Object.values(value)) deepFreeze(inner);
  }
  return value;
}
