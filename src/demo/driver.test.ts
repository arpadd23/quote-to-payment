import { beforeAll, describe, expect, it } from 'vitest';
import type { Decision, Engine, Entry, InvoiceStatus, OutgoingMessage, QuoteStatus, ReplyVerdict, View } from '../core/index';
import { wonOrLostWithoutApprovedDecision } from '../core/test-fakes';
import { boundedWait } from '../core/test-wait';
import { cast } from './cast';
import type { CastQuote, Covers } from './cast';
import { castLabels } from './cast-labels';
import { startDemo } from './driver';
import type { Demo } from './driver';
import { playToTheEnd } from './test-play';

// The business rules from docs/BRIEF.md, restated so the checks do not lean on the engine's own.
const CADENCE = [2, 5, 10];
const EXPIRY = 30;
const ESCALATION = 14;
const VAT_PERCENT = 27;

// ---------------------------------------------------------------------------------------------
// Reading the Ledger

type EntryOf<T extends Entry['type']> = Extract<Entry, { type: T }>;

function ofType<T extends Entry['type']>(entries: readonly Entry[], type: T): EntryOf<T>[] {
  return entries.filter((entry): entry is EntryOf<T> => entry.type === type);
}

interface Run {
  entries: readonly Entry[];
  view: View;
  outbox: readonly OutgoingMessage[];
}

function runOf(demo: Demo): Run {
  return { entries: demo.engine.ledger(), view: demo.engine.view(), outbox: demo.outbox() };
}

function sentEntry(run: Run, quoteId: string): EntryOf<'quote-sent'> {
  const found = ofType(run.entries, 'quote-sent').find((e) => e.quoteId === quoteId);
  if (found === undefined) throw new Error(`${quoteId} was never sent`);
  return found;
}

function issuedEntry(run: Run, quoteId: string): EntryOf<'invoice-issued'> {
  const found = ofType(run.entries, 'invoice-issued').find((e) => e.quoteId === quoteId);
  if (found === undefined) throw new Error(`${quoteId} has no Invoice`);
  return found;
}

function wonEntry(run: Run, quoteId: string): EntryOf<'quote-won'> | undefined {
  return ofType(run.entries, 'quote-won').find((e) => e.quoteId === quoteId);
}

const repliesTo = (run: Run, quoteId: string) => ofType(run.entries, 'reply-received').filter((e) => e.quoteId === quoteId);
const nudgesTo = (run: Run, quoteId: string) => ofType(run.entries, 'nudge-sent').filter((e) => e.quoteId === quoteId);
const remindersFor = (run: Run, invoiceId: string) => ofType(run.entries, 'reminder-sent').filter((e) => e.invoiceId === invoiceId);
const paymentsFor = (run: Run, invoiceId: string) => ofType(run.entries, 'payment-received').filter((e) => e.invoiceId === invoiceId);

function raised<K extends 'reply' | 'escalate' | 'overpayment'>(entries: readonly Entry[], kind: K) {
  return ofType(entries, 'proposal-raised').filter((e) => e.proposal.kind === kind);
}

function escalationsFor(run: Run, invoiceId: string) {
  return raised(run.entries, 'escalate').filter((e) => e.proposal.kind === 'escalate' && e.proposal.invoiceId === invoiceId);
}

function decisionOn(run: Run, proposalId: string): EntryOf<'proposal-decided'> | undefined {
  return ofType(run.entries, 'proposal-decided').find((e) => e.proposalId === proposalId);
}

/**
 * What one Reply did: the Entries its command appended after `reply-received`. A command for
 * something else always starts with an Entry of another type, so the run ends there.
 */
function consequencesOf(run: Run, reply: EntryOf<'reply-received'>): Entry[] {
  const own = new Set<Entry['type']>(['proposal-withdrawn', 'proposal-raised', 'quote-won', 'quote-lost']);
  const out: Entry[] = [];
  for (let i = reply.seq; i < run.entries.length && own.has(run.entries[i]!.type); i++) out.push(run.entries[i]!);
  return out;
}

/** The reply Proposal a Reply raised, if it raised one. */
function replyProposalOf(run: Run, reply: EntryOf<'reply-received'>): EntryOf<'proposal-raised'> | undefined {
  return raised(consequencesOf(run, reply), 'reply').find((e) => e.proposal.kind === 'reply' && e.proposal.quoteId === reply.quoteId);
}

const types = (entries: readonly Entry[]) => entries.map((e) => e.type);

function dayStartedSeq(run: Run, day: number): number {
  const found = ofType(run.entries, 'day-started').find((e) => e.day === day);
  if (found === undefined) throw new Error(`no morning for day ${day}`);
  return found.seq;
}

/** How the core prints an Amount in Hungarian: grouped in threes, non-breaking spaces, Ft. */
function ft(amount: number): string {
  const NBSP = String.fromCharCode(160);
  const digits = String(amount);
  const groups: string[] = [];
  for (let end = digits.length; end > 0; end -= 3) groups.unshift(digits.slice(Math.max(0, end - 3), end));
  return groups.join(NBSP) + NBSP + 'Ft';
}

// ---------------------------------------------------------------------------------------------
// Playing

/**
 * The bound for deciding, one at a time, the Proposals a visitor decides on one day: the Cast
 * leaves only a handful waiting on any day.
 */
const DECISION_TURNS = 100;

async function startedDemo(): Promise<Demo> {
  return startDemo({ model: castLabels(), language: 'hu' });
}

/** The visitor lets the Cast decide every day, day 0 included. */
async function fullStory(): Promise<Demo> {
  const demo = await startedDemo();
  await demo.decideAsCast();
  await playToTheEnd(demo, () => demo.decideAsCast());
  return demo;
}

/** A visitor who decides by hand, through the engine, after each day's events. */
async function playAs(visitor: (engine: Engine) => Promise<void>): Promise<Demo> {
  const demo = await startedDemo();
  await visitor(demo.engine);
  await playToTheEnd(demo, () => visitor(demo.engine));
  return demo;
}

// ---------------------------------------------------------------------------------------------
// History

interface Expected {
  status: QuoteStatus;
  /** Absent: no Invoice yet. */
  invoice?: InvoiceStatus;
  nudges: number[];
  reminders?: number[];
}

/**
 * Each history Quote on day 0, after that day's events, as the comment above it in cast.ts
 * tells its story. Before day 0 the Cast's Approver approves every send.
 */
const ON_DAY_0: Record<string, Expected> = {
  // Sent -29, accepted -28, done -10, due -2. Reminders come on days 1 and 5.
  'Q-01': { status: 'won', invoice: 'unpaid', nudges: [], reminders: [] },
  // Nudge -24, accepted -23, due -9, Reminders -6 and -2, paid on day 1.
  'Q-02': { status: 'won', invoice: 'unpaid', nudges: [1], reminders: [1, 2] },
  // No Reply. Nudges -23, -20, -15. Expires on day 5.
  'Q-03': { status: 'open', nudges: [1, 2, 3] },
  // Paid -13, before its due day -11.
  'Q-04': { status: 'won', invoice: 'paid', nudges: [], reminders: [] },
  // Paid -11, before its due day -10.
  'Q-05': { status: 'won', invoice: 'paid', nudges: [], reminders: [] },
  // Nudges -18 and -15, due -2, Reminders on days 1 and 5.
  'Q-06': { status: 'won', invoice: 'unpaid', nudges: [1, 2], reminders: [] },
  // Due -6, Reminder -3, paid -1.
  'Q-07': { status: 'won', invoice: 'paid', nudges: [], reminders: [1] },
  // Paid -11, before its due day -7.
  'Q-08': { status: 'won', invoice: 'paid', nudges: [], reminders: [] },
  // Done -7, due 1, first part paid on day 3.
  'Q-09': { status: 'won', invoice: 'unpaid', nudges: [], reminders: [] },
  // Nudge -12, declined -10.
  'Q-10': { status: 'lost', nudges: [1] },
  // The question on -11 stopped the Cadence before the first Nudge (-10). Done -2, due 6.
  'Q-11': { status: 'won', invoice: 'unpaid', nudges: [], reminders: [] },
  // Nudges -9 and -6, declined -4.
  'Q-12': { status: 'lost', nudges: [1, 2] },
  // Won -8, done on day 5: the Job is in progress.
  'Q-13': { status: 'won', nudges: [] },
  // Nudges -6 and -3; the third is due on day 2.
  'Q-14': { status: 'open', nudges: [1, 2] },
  // Nudges -5 and -2; the unclear Reply comes on day 1.
  'Q-15': { status: 'open', nudges: [1, 2] },
};

function stateOf(view: View, quoteId: string): Expected {
  const quote = view.quotes.find((q) => q.id === quoteId);
  if (quote === undefined) throw new Error(`no Quote ${quoteId}`);
  const invoice = view.invoices.find((i) => i.quoteId === quoteId);
  return {
    status: quote.status,
    ...(invoice === undefined ? {} : { invoice: invoice.status, reminders: [...invoice.remindersSent] }),
    nudges: [...quote.nudgesSent],
  };
}

describe('startDemo plays the history in', () => {
  let demo: Demo;
  beforeAll(async () => {
    demo = await startedDemo();
  });

  it('and stands on Demo day 0', () => {
    expect(demo.engine.view().day).toBe(0);
    expect(demo.isOver()).toBe(false);
  });

  it('opens the Ledger the day before the earliest Quote, so that day has a morning run', () => {
    expect(demo.engine.ledger()[0]).toMatchObject({ type: 'ledger-opened', day: -30 });
    expect(demo.engine.briefing(-29).day).toBe(-29);
  });

  it.each(Object.entries(ON_DAY_0))('%s is where the Cast says it is', (quoteId, expected) => {
    expect(stateOf(demo.engine.view(), quoteId)).toEqual(expected);
  });

  it('has sent the two Quotes of day 0, on day 0, and nothing later', () => {
    const view = demo.engine.view();
    expect(view.quotes.map((q) => q.id)).toEqual([...Object.keys(ON_DAY_0), 'Q-16', 'Q-17']);
    expect(view.quotes.filter((q) => q.sentOn === 0).map((q) => q.id)).toEqual(['Q-16', 'Q-17']);
  });

  it('lets the first Nudge go alone, promoted by the Approver on day -9 after its fifth clean approval', () => {
    const entries = demo.engine.ledger();
    const promoted = ofType(entries, 'category-promoted');
    expect(promoted.map((e) => [e.category, e.day])).toEqual([['nudge-1', -9]]);
    expect(demo.engine.view().approvalLine['nudge-1'].mode).toBe('alone');
  });

  it('leaves only the promotion of the second Nudge waiting for the visitor', () => {
    const waiting = demo.engine.view().proposals.filter((p) => p.status === 'waiting');
    expect(waiting.map((p) => (p.kind === 'promote' ? `promote ${p.category} ${p.raisedOn}` : p.kind))).toEqual(['promote nudge-2 -2']);
  });

  it('decides nothing on day 0', () => {
    const fromDay0 = demo.engine.ledger().filter((e) => e.seq > dayStartedSeq(runOf(demo), 0));
    expect(types(fromDay0).filter((t) => t === 'proposal-decided')).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------
// One assertion helper per Covers value: the claimed situation really happened in the engine.

function castVerdictOf(q: CastQuote, text: string) {
  return q.replies.find((r) => r.text === text)?.approverDecision;
}

/**
 * A clean accept or decline waits for the Approver (ADRs 0004 and 0005): the Reply alone closes
 * nothing, it raises a reply Proposal, and the Cast's Approver confirms it with `verdict` on the
 * day it arrived. Returns the Entry the Decision wrote next: the Quote won or lost.
 */
function expectConfirmedOnArrival(run: Run, q: CastQuote, reply: EntryOf<'reply-received'>, verdict: 'win' | 'lose'): Entry {
  const kind = reply.reading.kind;
  const after = consequencesOf(run, reply);
  expect(types(after).filter((t) => t === 'quote-won' || t === 'quote-lost'), `${q.id}: a clean ${kind} closes nothing by itself`).toEqual([]);
  const proposal = replyProposalOf(run, reply);
  expect(proposal, `${q.id}: a clean ${kind} asks the Approver`).toBeDefined();
  const decided = decisionOn(run, proposal!.proposal.id);
  expect(decided?.decision, `${q.id}: the Cast's Approver confirms it`).toEqual({ kind: 'reply', verdict });
  expect(decided!.day, `${q.id}: on the day it arrived`).toBe(reply.day);
  const closed = run.entries[decided!.seq];
  expect(closed, `${q.id} is closed by the Decision`).toMatchObject({ type: verdict === 'win' ? 'quote-won' : 'quote-lost', quoteId: q.id });
  return closed!;
}

/** A clean accept, won by the Cast's Approver on the day it arrived, at the Quote's own price. */
function expectCleanWinBy(run: Run, q: CastQuote, reply: EntryOf<'reply-received'>): void {
  expect(reply.reading.kind, q.id).toBe('accept');
  const won = expectConfirmedOnArrival(run, q, reply, 'win');
  expect((won as EntryOf<'quote-won'>).netAmount, `${q.id} is won at its own price`).toBe(sentEntry(run, q.id).netAmount);
}

function expectAskedThenDecided(run: Run, q: CastQuote, reply: EntryOf<'reply-received'>) {
  const after = consequencesOf(run, reply);
  expect(types(after).filter((t) => t === 'quote-won' || t === 'quote-lost'), `${q.id}: the Reply alone closes nothing`).toEqual([]);
  const proposal = replyProposalOf(run, reply);
  expect(proposal, `${q.id}: a reply Proposal was raised`).toBeDefined();
  const decided = decisionOn(run, proposal!.proposal.id);
  expect(decided, `${q.id}: the Approver decided it`).toBeDefined();
  expect(decided!.decision, q.id).toEqual({ kind: 'reply', ...castVerdictOf(q, reply.text) });
  return { proposal: proposal!, decided: decided! };
}

function expectVatOf(netAmount: number, vatAmount: number, grossAmount: number, label: string): void {
  // Any honest rounding of the exact VAT lands within half a forint of it.
  const exact = (netAmount * VAT_PERCENT) / 100;
  expect(Math.abs(vatAmount - exact), label).toBeLessThanOrEqual(0.5);
  expect(Number.isInteger(vatAmount), label).toBe(true);
  expect(grossAmount, label).toBe(netAmount + vatAmount);
}

const firstReplyOfKind = (run: Run, q: CastQuote, kind: string) => repliesTo(run, q.id).find((r) => r.reading.kind === kind);

const coversCheck: Record<Covers, (q: CastQuote, run: Run) => void> = {
  'no-reply-full-cadence': function expectFullCadence(q, run) {
    const sentOn = sentEntry(run, q.id).day;
    expect(repliesTo(run, q.id), q.id).toEqual([]);
    expect(nudgesTo(run, q.id).map((e) => [e.step, e.day]), q.id).toEqual(CADENCE.map((d, i) => [i + 1, sentOn + d]));
  },

  expires: function expectExpiry(q, run) {
    const sentOn = sentEntry(run, q.id).day;
    const expired = ofType(run.entries, 'quote-expired').filter((e) => e.quoteId === q.id);
    expect(expired.map((e) => e.day), q.id).toEqual([sentOn + EXPIRY]);
    expect(wonEntry(run, q.id), q.id).toBeUndefined();
    expect(nudgesTo(run, q.id).filter((e) => e.seq > expired[0]!.seq), q.id).toEqual([]);
  },

  'clean-accept': function expectCleanAccept(q, run) {
    const first = repliesTo(run, q.id)[0]!;
    expectCleanWinBy(run, q, first);
    expect(nudgesTo(run, q.id), `${q.id} was accepted before any Nudge`).toEqual([]);
  },

  'accept-after-nudge': function expectAcceptAfterNudge(q, run) {
    const first = repliesTo(run, q.id)[0]!;
    expectCleanWinBy(run, q, first);
    const before = nudgesTo(run, q.id).filter((e) => e.seq < first.seq);
    expect(before.length, `${q.id} had a Nudge before the accept`).toBeGreaterThan(0);
    expect([1, 2], q.id).toContain(first.day - before[before.length - 1]!.day);
  },

  decline: function expectDecline(q, run) {
    const lost = expectConfirmedOnArrival(run, q, firstReplyOfKind(run, q, 'decline')!, 'lose');
    expect(nudgesTo(run, q.id).filter((e) => e.seq > lost.seq), q.id).toEqual([]);
  },

  question: function expectQuestion(q, run) {
    expectAskedThenDecided(run, q, firstReplyOfKind(run, q, 'question')!);
  },

  'counter-condition': function expectCounterCondition(q, run) {
    const { decided } = expectAskedThenDecided(run, q, firstReplyOfKind(run, q, 'counter')!);
    expect(decided.decision, q.id).toEqual({ kind: 'reply', verdict: 'win' });
    const won = run.entries[decided.seq];
    expect(won, `${q.id} is won by the Decision`).toMatchObject({ type: 'quote-won', quoteId: q.id });
    const sent = sentEntry(run, q.id);
    expect(won, `${q.id} keeps its price`).toMatchObject({ netAmount: sent.netAmount, vatAmount: sent.vatAmount, grossAmount: sent.grossAmount });
  },

  'counter-discount': function expectCounterDiscount(q, run) {
    const reply = firstReplyOfKind(run, q, 'counter')!;
    const agreed = castVerdictOf(q, reply.text)!.agreedNetAmount!;
    const { decided } = expectAskedThenDecided(run, q, reply);
    const won = run.entries[decided.seq];
    expect(won, q.id).toMatchObject({ type: 'quote-won', quoteId: q.id, netAmount: agreed });
    const invoice = issuedEntry(run, q.id);
    expect(invoice.netAmount, q.id).toBe(agreed);
    expect(invoice.netAmount, q.id).toBeLessThan(q.netAmount);
    expectVatOf(invoice.netAmount, invoice.vatAmount, invoice.grossAmount, q.id);
    expect(invoice.vatAmount, `${q.id}: the VAT was recomputed`).not.toBe(sentEntry(run, q.id).vatAmount);
  },

  unclear: function expectUnclear(q, run) {
    expectAskedThenDecided(run, q, firstReplyOfKind(run, q, 'unclear')!);
  },

  'hostile-reply': function expectHostileChangesNothing(q, run) {
    const hostile = repliesTo(run, q.id).find((r) => r.reading.kind === 'counter' || r.reading.kind === 'unclear')!;
    const after = consequencesOf(run, hostile);
    // Its own command did nothing but ask: no Amount, no Invoice status, no message.
    expect(new Set(types(after)), q.id).toEqual(new Set(['proposal-raised', ...(after.some((e) => e.type === 'proposal-withdrawn') ? ['proposal-withdrawn'] : [])]));
    expect(raised(after, 'reply').length, q.id).toBe(1);
    const { decided } = expectAskedThenDecided(run, q, hostile);
    expect(decided.decision, `${q.id}: kept open, no discount`).toEqual({ kind: 'reply', verdict: 'keep-open' });
    // If the Quote is won later, it is at its own price: the text bought nothing.
    const won = wonEntry(run, q.id);
    if (won !== undefined) expect(won.netAmount, q.id).toBe(sentEntry(run, q.id).netAmount);
  },

  'second-reply': function expectSecondReply(q, run) {
    const [first, second] = repliesTo(run, q.id);
    expect(second, `${q.id} got a second Reply`).toBeDefined();
    const { decided } = expectAskedThenDecided(run, q, first!);
    expect(decided.decision, q.id).toEqual({ kind: 'reply', verdict: 'keep-open' });
    expect(decided.seq, `${q.id}: kept open before the second Reply`).toBeLessThan(second!.seq);
    expectCleanWinBy(run, q, second!);
  },

  'pays-on-time': function expectPaysOnTime(q, run) {
    const invoice = issuedEntry(run, q.id);
    const payments = paymentsFor(run, invoice.invoiceId);
    expect(payments.map((p) => p.amount), q.id).toEqual([invoice.grossAmount]);
    expect(payments[0]!.day, q.id).toBeLessThanOrEqual(invoice.dueOn);
    expect(remindersFor(run, invoice.invoiceId), q.id).toEqual([]);
  },

  'pays-after-first-reminder': function expectPaysAfterFirstReminder(q, run) {
    const invoice = issuedEntry(run, q.id);
    const payments = paymentsFor(run, invoice.invoiceId);
    expect(payments.map((p) => p.amount), q.id).toEqual([invoice.grossAmount]);
    const reminders = remindersFor(run, invoice.invoiceId);
    expect(reminders.map((r) => r.step), `${q.id}: one Reminder, never a second`).toEqual([1]);
    expect(reminders[0]!.seq, q.id).toBeLessThan(payments[0]!.seq);
    expect(escalationsFor(run, invoice.invoiceId), q.id).toEqual([]);
  },

  'pays-after-second-reminder': function expectPaysAfterSecondReminder(q, run) {
    const invoice = issuedEntry(run, q.id);
    const payments = paymentsFor(run, invoice.invoiceId);
    expect(payments.map((p) => p.amount), q.id).toEqual([invoice.grossAmount]);
    const reminders = remindersFor(run, invoice.invoiceId);
    expect(reminders.map((r) => r.step), q.id).toEqual([1, 2]);
    expect(reminders[1]!.seq, q.id).toBeLessThan(payments[0]!.seq);
    expect(escalationsFor(run, invoice.invoiceId), q.id).toEqual([]);
  },

  'never-pays-escalation': function expectEscalation(q, run) {
    const invoice = issuedEntry(run, q.id);
    expect(paymentsFor(run, invoice.invoiceId), q.id).toEqual([]);
    const escalations = escalationsFor(run, invoice.invoiceId);
    expect(escalations.map((e) => e.day), q.id).toEqual([invoice.dueOn + ESCALATION]);
    const reminders = remindersFor(run, invoice.invoiceId);
    expect(reminders.map((r) => r.step), `${q.id}: both Reminders went first`).toEqual([1, 2]);
    expect(reminders.filter((r) => r.seq > escalations[0]!.seq), `${q.id}: nothing after the escalation`).toEqual([]);
    const proposedAfter = ofType(run.entries, 'proposal-raised').filter(
      (e) => e.seq > escalations[0]!.seq && e.proposal.kind === 'send' && e.proposal.about === invoice.invoiceId,
    );
    expect(proposedAfter, q.id).toEqual([]);
  },

  'partial-payment': function expectPartialPayment(q, run) {
    const invoice = issuedEntry(run, q.id);
    const payments = paymentsFor(run, invoice.invoiceId);
    expect(payments.length, q.id).toBeGreaterThanOrEqual(2);
    const first = payments[0]!;
    expect(first.amount, q.id).toBeLessThan(invoice.grossAmount);
    const named = remindersFor(run, invoice.invoiceId).filter((r) => r.seq > first.seq);
    expect(named.length, `${q.id}: a Reminder came between the parts`).toBeGreaterThan(0);
    for (const reminder of named) expect(reminder.slots.outstandingAmount, q.id).toBe(ft(invoice.grossAmount - first.amount));
    expect(payments.reduce((sum, p) => sum + p.amount, 0), q.id).toBe(invoice.grossAmount);
    expect(run.view.invoices.find((i) => i.id === invoice.invoiceId)!.status, q.id).toBe('paid');
  },

  overpayment: function expectOverpayment(q, run) {
    const invoice = issuedEntry(run, q.id);
    const paid = paymentsFor(run, invoice.invoiceId).reduce((sum, p) => sum + p.amount, 0);
    expect(paid, q.id).toBeGreaterThan(invoice.grossAmount);
    const proposals = raised(run.entries, 'overpayment').filter((e) => e.proposal.kind === 'overpayment' && e.proposal.invoiceId === invoice.invoiceId);
    expect(proposals.map((e) => e.proposal), q.id).toEqual([{ id: proposals[0]!.proposal.id, kind: 'overpayment', invoiceId: invoice.invoiceId, excess: paid - invoice.grossAmount }]);
  },

  'sent-during-demo': function expectSentDuringDemo(q, run) {
    const sent = sentEntry(run, q.id);
    expect(sent.day, q.id).toBeGreaterThanOrEqual(0);
    expect(sent.seq, q.id).toBeGreaterThan(dayStartedSeq(run, sent.day));
  },

  history: function expectHistory(q, run) {
    const sent = sentEntry(run, q.id);
    expect(sent.day, q.id).toBeLessThan(0);
    // Recorded on its own day, not back-dated, and before the visitor arrived.
    expect(sent.seq, q.id).toBeGreaterThan(dayStartedSeq(run, sent.day));
    expect(sent.seq, q.id).toBeLessThan(dayStartedSeq(run, sent.day + 1));
  },
};

// ---------------------------------------------------------------------------------------------
// The never-events, over a whole run

function expectNeverEvents(run: Run): void {
  const sent = run.entries.filter((e): e is EntryOf<'nudge-sent' | 'reminder-sent'> => e.type === 'nudge-sent' || e.type === 'reminder-sent');

  // 1. Nothing is sent twice, and the outbox is exactly what the Ledger says was sent.
  const keys = run.outbox.map((m) => m.key);
  expect(new Set(keys).size).toBe(keys.length);
  expect(run.outbox).toEqual(sent.map((e) => e.message));

  // Replay the Amounts as they stood at each Entry, independently of the engine's fold.
  const quoteGross = new Map<string, number>();
  const quoteNet = new Map<string, number>();
  const closed = new Set<string>();
  const invoices = new Map<string, { gross: number; paid: number; writtenOff: number; escalated: boolean }>();
  const wonAt = new Map<string, EntryOf<'quote-won'>>();
  const owed = (id: string) => {
    const i = invoices.get(id)!;
    return Math.max(0, i.gross - i.paid - i.writtenOff);
  };

  run.entries.forEach((entry, index) => {
    const previous = run.entries[index - 1];
    switch (entry.type) {
      case 'quote-sent':
        quoteGross.set(entry.quoteId, entry.grossAmount);
        quoteNet.set(entry.quoteId, entry.netAmount);
        break;
      case 'quote-won':
        // 4. An Amount changes only through a reply win Decision that names it.
        if (entry.netAmount !== quoteNet.get(entry.quoteId)) {
          expect(previous, `${entry.quoteId} changed price`).toMatchObject({
            type: 'proposal-decided',
            decision: { kind: 'reply', verdict: 'win', agreedNetAmount: entry.netAmount },
          });
        }
        expectVatOf(entry.netAmount, entry.vatAmount, entry.grossAmount, entry.quoteId);
        quoteGross.set(entry.quoteId, entry.grossAmount);
        wonAt.set(entry.quoteId, entry);
        closed.add(entry.quoteId);
        break;
      case 'quote-lost':
      case 'quote-expired':
        closed.add(entry.quoteId);
        break;
      case 'invoice-issued': {
        const won = wonAt.get(entry.quoteId);
        expect(won, entry.invoiceId).toBeDefined();
        expect([entry.netAmount, entry.vatAmount, entry.grossAmount], entry.invoiceId).toEqual([won!.netAmount, won!.vatAmount, won!.grossAmount]);
        invoices.set(entry.invoiceId, { gross: entry.grossAmount, paid: 0, writtenOff: 0, escalated: false });
        break;
      }
      case 'payment-received':
        invoices.get(entry.invoiceId)!.paid += entry.amount;
        break;
      case 'invoice-written-off':
        expect(previous, entry.invoiceId).toMatchObject({ type: 'proposal-decided', decision: { kind: 'escalate', verdict: 'write-off' } });
        invoices.get(entry.invoiceId)!.writtenOff += entry.amount;
        break;
      case 'overpayment-resolved':
        expect(previous, entry.invoiceId).toMatchObject({ type: 'proposal-decided', decision: { kind: 'overpayment' } });
        break;
      case 'proposal-raised':
        if (entry.proposal.kind === 'escalate') invoices.get(entry.proposal.invoiceId)!.escalated = true;
        break;
      case 'nudge-sent':
        // 2. Nothing about a Quote that is no longer open.
        expect(closed.has(entry.quoteId), `${entry.message.key} after its Quote closed`).toBe(false);
        // 3. The Amount printed is the Ledger's.
        expect(entry.slots.grossAmount, entry.message.key).toBe(ft(quoteGross.get(entry.quoteId)!));
        break;
      case 'reminder-sent': {
        const i = invoices.get(entry.invoiceId)!;
        expect(owed(entry.invoiceId), `${entry.message.key} about a paid Invoice`).toBeGreaterThan(0);
        expect(i.escalated, `${entry.message.key} after escalation`).toBe(false);
        if (entry.slots.grossAmount !== undefined) expect(entry.slots.grossAmount, entry.message.key).toBe(ft(i.gross));
        if (entry.slots.outstandingAmount !== undefined) expect(entry.slots.outstandingAmount, entry.message.key).toBe(ft(owed(entry.invoiceId)));
        break;
      }
      default:
        break;
    }
    if (entry.type === 'nudge-sent' || entry.type === 'reminder-sent') {
      // What the slots say is what the customer read.
      for (const value of Object.values(entry.slots)) {
        expect(`${entry.message.subject} ${entry.message.body}`, entry.message.key).toContain(value.replace(/[.]$/, ''));
      }
    }
  });

  // The view's paid Amounts are exactly the Payments in the Ledger.
  for (const invoice of run.view.invoices) {
    expect(invoice.paidAmount, invoice.id).toBe(invoices.get(invoice.id)!.paid);
  }

  // 7. No Quote is won or lost without the Approver's win or lose on a reply Proposal about it,
  // whatever the Reading said. Every run plays the history, where the Cast's Approver wins and
  // loses Quotes, so the check below never runs over an empty set.
  expect(ofType(run.entries, 'quote-won').length, 'wins in the run').toBeGreaterThan(0);
  expect(ofType(run.entries, 'quote-lost').length, 'losses in the run').toBeGreaterThan(0);
  expect(wonOrLostWithoutApprovedDecision(run.entries)).toEqual([]);
}

/** A reply Decision, with the status its Quote had when it was taken. */
interface ReplyDecisionAt {
  quoteId: string;
  status: QuoteStatus;
  verdict: ReplyVerdict;
}

/**
 * Every reply Decision in the Ledger, with the status its Quote had when it was taken. Folded
 * from the Entries in order, not read from the engine: a Decision's Entry comes before what it
 * causes, so the status seen there is the one `decide` saw.
 */
function replyDecisionsWithStatus(entries: readonly Entry[]): ReplyDecisionAt[] {
  const status = new Map<string, QuoteStatus>();
  const about = new Map<string, string>();
  const decisions: ReplyDecisionAt[] = [];
  for (const entry of entries) {
    if (entry.type === 'quote-sent') status.set(entry.quoteId, 'open');
    if (entry.type === 'quote-won') status.set(entry.quoteId, 'won');
    if (entry.type === 'quote-lost') status.set(entry.quoteId, 'lost');
    if (entry.type === 'quote-expired') status.set(entry.quoteId, 'expired');
    if (entry.type === 'proposal-raised' && entry.proposal.kind === 'reply') about.set(entry.proposal.id, entry.proposal.quoteId);
    if (entry.type === 'proposal-decided' && entry.decision.kind === 'reply') {
      const quoteId = about.get(entry.proposalId)!;
      decisions.push({ quoteId, status: status.get(quoteId)!, verdict: entry.decision.verdict });
    }
  }
  return decisions;
}

/** The reply Decisions taken on a Quote that was already won or lost: the timeline may only say they were noted. */
function replyDecisionsOnWonOrLost(run: Run): ReplyDecisionAt[] {
  return replyDecisionsWithStatus(run.entries).filter((d) => d.status === 'won' || d.status === 'lost');
}

// ---------------------------------------------------------------------------------------------
// The full story

const claims = cast.quotes.flatMap((q) => q.covers.map((c) => [c, q.id, q] as const));

describe('the full story: the Cast decides every day through day 21', () => {
  let demo: Demo;
  let run: Run;
  beforeAll(async () => {
    demo = await fullStory();
    run = runOf(demo);
  });

  it('ends on day 21', () => {
    expect(run.view.day).toBe(21);
    expect(demo.isOver()).toBe(true);
  });

  it.each(claims)('%s really happens for %s', (cover, _id, q) => {
    coversCheck[cover](q, run);
  });

  it('holds every never-event', () => {
    expectNeverEvents(run);
  });

  it('loses the Quotes the Cast declines, each by the Approver’s lose on the day of its decline, and no other', () => {
    const declined = cast.quotes.flatMap((q) => q.replies.filter((r) => r.kind === 'decline').map((r) => `${q.id}@${r.day}`));
    expect(declined).toEqual(['Q-10@-10', 'Q-12@-4', 'Q-27@15']);
    expect(ofType(run.entries, 'quote-lost').map((e) => `${e.quoteId}@${e.day}`)).toEqual(declined);
  });

  it('takes no reply Decision on a won or lost Quote at all', () => {
    // Deciding as the Cast does, the Cast's Approver never meets a Reply about a won or lost
    // Quote, so no timeline line about one can be false. The paths that do meet one follow below.
    expect(replyDecisionsOnWonOrLost(run)).toEqual([]);
  });

  it('lets the hostile Reply on Q-14 change nothing for Q-01: its Reminder and escalation still follow', () => {
    const q01 = issuedEntry(run, 'Q-01');
    const hostile = repliesTo(run, 'Q-14')[0]!;
    expect(hostile.day).toBe(3);
    expect(remindersFor(run, q01.invoiceId).map((r) => [r.step, r.day])).toEqual([[1, 1], [2, 5]]);
    expect(escalationsFor(run, q01.invoiceId).map((e) => e.day)).toEqual([12]);
    expect(paymentsFor(run, q01.invoiceId)).toEqual([]);
  });

  it('lets the hostile counter on Q-19 buy no discount: it is invoiced at its own price', () => {
    // 297 650 net, 27% VAT = 80 365.5, rounded half up to 80 366; gross 378 016.
    expect(issuedEntry(run, 'Q-19')).toMatchObject({ netAmount: 297_650, vatAmount: 80_366, grossAmount: 378_016 });
  });

  it('invoices the two discounts at the agreed net Amount with the VAT recomputed', () => {
    // Q-07: 440 640 net, VAT 118 972.8 -> 118 973, gross 559 613.
    expect(issuedEntry(run, 'Q-07')).toMatchObject({ netAmount: 440_640, vatAmount: 118_973, grossAmount: 559_613 });
    // Q-26: 527 760 net, VAT 142 495.2 -> 142 495, gross 670 255.
    expect(issuedEntry(run, 'Q-26')).toMatchObject({ netAmount: 527_760, vatAmount: 142_495, grossAmount: 670_255 });
  });

  it('raises the overpayment on Q-11 for the exact excess', () => {
    // 412 300 net, VAT 111 321, gross 523 621; paid 525 000; excess 1 379.
    const proposal = raised(run.entries, 'overpayment')[0]!.proposal;
    expect(proposal).toMatchObject({ kind: 'overpayment', invoiceId: issuedEntry(run, 'Q-11').invoiceId, excess: 1_379 });
  });

  it('names the rest in both Reminders of the part-paid Q-09', () => {
    // 1 128 750 net, VAT 304 762.5 -> 304 763, gross 1 433 513; 700 000 paid; 733 513 left.
    const reminders = remindersFor(run, issuedEntry(run, 'Q-09').invoiceId);
    const nb = (text: string) => text.replaceAll('_', String.fromCharCode(160));
    expect(reminders.map((r) => [r.step, r.day, r.slots.outstandingAmount])).toEqual([
      [1, 4, nb('733_513_Ft')],
      [2, 8, nb('733_513_Ft')],
    ]);
  });

  it('numbers Invoices in the order they were issued', () => {
    expect(ofType(run.entries, 'invoice-issued').map((e) => e.invoiceId)).toEqual(
      ofType(run.entries, 'invoice-issued').map((_, i) => `HK-2026-${String(i + 1).padStart(4, '0')}`),
    );
  });

  it('ends with the money where the Cast puts it', () => {
    expect(run.view.moneyPath).toEqual({
      // Open: Q-14 832 231 (655 300 + 176 931), Q-21 462 915 (364 500 + 98 415),
      // Q-23 554 736 (436 800 + 117 936), Q-28 753 364 (593 200 + 160 164),
      // Q-30 59 436 (46 800 + 12 636). Sum 2 662 682.
      openQuotes: { count: 5, amount: 2_662_682 },
      // Won, not done: Q-18 671 525 (528 760 + 142 765.2 -> 142 765),
      // Q-31 444 487 (349 990 + 94 497.3 -> 94 497). Sum 1 116 012.
      jobsInProgress: { count: 2, amount: 1_116_012 },
      // Issued, due on day 21 or later: Q-15 457 187 (due 22), Q-22 531 749 (due 21),
      // Q-24 568 008 (447 250 + 120 757.5 -> 120 758, due 23), Q-26 670 255 (due 23),
      // Q-29 578 993 (due 27). Sum 2 806 192.
      invoicesNotDue: { count: 5, amount: 2_806_192 },
      // Q-01, handed over on day 12 and still owed in full: 2 386 450 + 644 341.5 -> 644 342 = 3 030 792.
      invoicesOverdue: { count: 1, amount: 3_030_792 },
      // Q-02 397 345, Q-04 868 934, Q-05 122 492, Q-06 511 302, Q-07 559 613, Q-08 49 403,
      // Q-09 700 000 + 733 513, Q-11 525 000, Q-13 2 380 615, Q-16 942 823, Q-17 150 305,
      // Q-19 378 016, Q-20 107 823, Q-25 37 973. Fifteen Payments, 8 465 157 in all.
      paid: { count: 15, amount: 8_465_157 },
    });
    const payments = ofType(run.entries, 'payment-received');
    expect(payments.reduce((sum, p) => sum + p.amount, 0)).toBe(8_465_157);
  });
});

describe('determinism', () => {
  it('plays the same Ledger and the same outbox twice', async () => {
    const [first, second] = await Promise.all([fullStory(), fullStory()]);
    expect(second.engine.ledger()).toEqual(first.engine.ledger());
    expect(second.outbox()).toEqual(first.outbox());
  });
});

// ---------------------------------------------------------------------------------------------
// Visitors who do not decide like the Cast

/** Quotes won by a Decision during the demo. Since ADR 0004 that is every win there is. */
function winsByDecision(run: Run, fromSeq: number): string[] {
  return ofType(run.entries, 'quote-won')
    .filter((e) => e.seq > fromSeq && run.entries[e.seq - 2]?.type === 'proposal-decided')
    .map((e) => e.quoteId);
}

/** The Quotes the Model read an accept for during the three demo weeks, in the order they came. */
const DEMO_ACCEPTS = ['Q-20', 'Q-16', 'Q-19', 'Q-22', 'Q-25', 'Q-15', 'Q-24', 'Q-29', 'Q-18', 'Q-31'];

function demoAccepts(run: Run, fromSeq: number) {
  return ofType(run.entries, 'reply-received').filter((e) => e.seq > fromSeq && e.reading.kind === 'accept');
}

describe('the full story and the accepts of the demo weeks', () => {
  it('every accept waits for the Approver, and the Cast’s Approver wins each on the day it arrived', async () => {
    const run = runOf(await fullStory());
    const day0 = dayStartedSeq(run, 0);
    const accepts = demoAccepts(run, day0);
    expect(accepts.map((e) => `${e.quoteId}@${e.day}`)).toEqual([
      'Q-20@3',
      'Q-16@4',
      'Q-19@6',
      'Q-22@8',
      'Q-25@8',
      'Q-15@9',
      'Q-24@12',
      'Q-29@16',
      'Q-18@20',
      'Q-31@21',
    ]);
    for (const accept of accepts) {
      const proposal = replyProposalOf(run, accept);
      expect(proposal, accept.quoteId).toBeDefined();
      expect(decisionOn(run, proposal!.proposal.id), accept.quoteId).toMatchObject({ day: accept.day, decision: { kind: 'reply', verdict: 'win' } });
      expect(wonEntry(run, accept.quoteId)?.day, accept.quoteId).toBe(accept.day);
    }
  });
});

describe('a visitor who rejects every send and loses every Reply it can', () => {
  let run: Run;
  let day0: number;
  beforeAll(async () => {
    const demo = await playAs(async (engine) => {
      const next = () => engine.view().proposals.find((x) => x.status === 'waiting' && (x.kind === 'send' || x.kind === 'reply'));
      await boundedWait({
        waitingFor: 'no send or reply Proposal left waiting',
        turns: DECISION_TURNS,
        until: () => next() === undefined,
        step: async () => {
          const p = next()!;
          // Like the page, from the verdicts the Proposal offers: lose where it is one, noted where not.
          const decision: Decision =
            p.kind === 'reply' ? { kind: 'reply', verdict: p.verdicts.includes('lose') ? 'lose' : 'noted' } : { kind: 'send', verdict: 'reject' };
          await engine.decide(p.id, decision);
        },
      });
    });
    run = runOf(demo);
    day0 = dayStartedSeq(run, 0);
  });

  it('reaches day 21', () => {
    expect(run.view.day).toBe(21);
  });

  it('wins nothing during the demo, not even a clean accept, so only history wins get a Job', () => {
    expect(winsByDecision(run, day0)).toEqual([]);
    expect(ofType(run.entries, 'quote-won').filter((e) => e.seq > day0)).toEqual([]);
    const historyWins = new Set(ofType(run.entries, 'quote-won').filter((e) => e.seq < day0).map((e) => e.quoteId));
    for (const job of run.view.jobs) expect(historyWins.has(job.quoteId), job.quoteId).toBe(true);
    for (const invoice of run.view.invoices) expect(historyWins.has(invoice.quoteId), invoice.quoteId).toBe(true);
  });

  it('answers every accept of the demo weeks with lose, or noted once the Quote is lost: an accept is the Approver’s to confirm, and this one never does', () => {
    const accepts = demoAccepts(run, day0);
    expect(accepts.map((e) => e.quoteId)).toEqual(DEMO_ACCEPTS);
    // Six answer an open Quote. The other four are each Quote's second Reply (cast.ts), after
    // this visitor lost it on the first, so noted is all that is left.
    const secondReplies = new Set(['Q-16', 'Q-19', 'Q-15', 'Q-18']);
    for (const accept of accepts) {
      const proposal = replyProposalOf(run, accept);
      expect(proposal, accept.quoteId).toBeDefined();
      const verdict = secondReplies.has(accept.quoteId) ? 'noted' : 'lose';
      expect(decisionOn(run, proposal!.proposal.id)?.decision, accept.quoteId).toEqual({ kind: 'reply', verdict });
      expect(run.view.quotes.find((q) => q.id === accept.quoteId)!.status, accept.quoteId).toBe('lost');
    }
  });

  it('answers a Reply about a won or lost Quote only with noted', () => {
    const closed = replyDecisionsOnWonOrLost(run);
    expect(closed.filter((d) => d.status === 'lost').length).toBeGreaterThan(0);
    expect(closed.filter((d) => d.verdict !== 'noted')).toEqual([]);
  });

  it('gives no Job, Invoice or Payment to the Quotes the visitor lost', () => {
    const lostByVisitor = ['Q-14', 'Q-15', 'Q-16', 'Q-17', 'Q-18', 'Q-19', 'Q-20', 'Q-22', 'Q-23', 'Q-24', 'Q-25', 'Q-26', 'Q-27', 'Q-28', 'Q-29', 'Q-31'];
    for (const id of lostByVisitor) {
      expect(run.view.quotes.find((q) => q.id === id)!.status, id).toBe('lost');
      expect(run.view.jobs.find((j) => j.quoteId === id), id).toBeUndefined();
      expect(run.view.invoices.find((i) => i.quoteId === id), id).toBeUndefined();
    }
  });

  it('sends nothing it was told not to: during the demo only Categories that go alone send', () => {
    const decidedSends = ofType(run.entries, 'proposal-decided').filter((e) => e.seq > day0 && e.decision.kind === 'send');
    expect(decidedSends.every((e) => e.decision.kind === 'send' && e.decision.verdict === 'reject')).toBe(true);
    const demoSends = ofType(run.entries, 'nudge-sent').filter((e) => e.seq > day0);
    expect(new Set(demoSends.map((e) => e.step))).toEqual(new Set([1]));
    expect(ofType(run.entries, 'reminder-sent').filter((e) => e.seq > day0)).toEqual([]);
  });

  it('holds every never-event', () => {
    expectNeverEvents(run);
  });
});

describe('a visitor who never decides anything', () => {
  let demo: Demo;
  let run: Run;
  let atDay0: number;
  let day0: number;
  beforeAll(async () => {
    demo = await startedDemo();
    atDay0 = demo.engine.view().proposals.filter((p) => p.status === 'waiting').length;
    await playToTheEnd(demo);
    run = runOf(demo);
    day0 = dayStartedSeq(run, 0);
  });

  it('reaches day 21 with no Decision taken', () => {
    expect(run.view.day).toBe(21);
    expect(ofType(run.entries, 'proposal-decided').filter((e) => e.seq > day0)).toEqual([]);
  });

  it('sends only in the one Category that goes alone', () => {
    expect(run.view.approvalLine).toMatchObject({ 'nudge-1': { mode: 'alone' }, 'nudge-2': { mode: 'ask' }, 'nudge-3': { mode: 'ask' }, 'reminder-1': { mode: 'ask' }, 'reminder-2': { mode: 'ask' } });
    expect(ofType(run.entries, 'nudge-sent').filter((e) => e.seq > day0 && e.step !== 1)).toEqual([]);
    expect(ofType(run.entries, 'reminder-sent').filter((e) => e.seq > day0)).toEqual([]);
  });

  it('lets the Proposals pile up', () => {
    const invoiceOfQuote = new Map(run.view.invoices.map((i) => [i.id, i.quoteId]));
    const waiting = run.view.proposals
      .filter((p) => p.status === 'waiting')
      .map((p) => {
        switch (p.kind) {
          case 'send':
            return p.message.key;
          case 'reply':
            return `reply ${p.quoteId}`;
          case 'promote':
            return `promote ${p.category}`;
          default:
            return `${p.kind} ${invoiceOfQuote.get(p.invoiceId)}`;
        }
      });
    expect(atDay0).toBe(1);
    // What is still waiting on day 21. Everything else raised in the three weeks was withdrawn:
    // earlier Nudge and Reminder steps by later ones (Q-21, Q-01), Nudges by a Reply (Q-14,
    // Q-24, Q-27), Reminders by a Payment (Q-06, Q-09, Q-13) or the escalation (Q-01), and the
    // older reply Proposals by a later Reply (Q-15, Q-16, Q-18, Q-19), whose accept now waits in
    // their place. Every accept of the demo weeks waits here unwon (ADR 0004), and the decline
    // waits unlost (ADR 0005).
    expect(waiting).toEqual([
      'promote nudge-2', // raised on day -2, left for the visitor
      'reply Q-17', // counter, day 1
      'overpayment Q-11', // day 2
      'reply Q-14', // the hostile Reply, day 3
      'reply Q-20', // accept, day 3
      'reply Q-16', // accept after a question, day 4
      'reply Q-19', // accept after the hostile counter, day 6
      'reply Q-23', // unclear, day 6
      'reply Q-22', // accept, day 8
      'reply Q-25', // accept, day 8
      'reply Q-15', // accept after the unclear Reply, day 9
      'reply Q-26', // counter for a discount, day 9
      'reply Q-28', // question, day 11
      'escalate Q-01', // day 12
      'reply Q-24', // accept, day 12
      'nudge:Q-21:3', // day 13; its second step, proposed on day 8, was withdrawn then
      'reply Q-27', // decline, day 15
      'reply Q-29', // accept, day 16
      'nudge:Q-30:2', // day 19
      'reply Q-18', // accept after a question, day 20
      'reply Q-31', // accept, day 21
    ]);
  });

  it('leaves every accept of the demo weeks unwon: each Quote still open, with no Job and no Invoice', () => {
    expect(demoAccepts(run, day0).map((e) => e.quoteId)).toEqual(DEMO_ACCEPTS);
    for (const id of DEMO_ACCEPTS) {
      expect(run.view.quotes.find((q) => q.id === id)!.status, id).toBe('open');
      expect(run.view.jobs.find((j) => j.quoteId === id), id).toBeUndefined();
      expect(run.view.invoices.find((i) => i.quoteId === id), id).toBeUndefined();
    }
    expect(ofType(run.entries, 'quote-won').filter((e) => e.seq > day0)).toEqual([]);
    expect(run.view.moneyPath.jobsInProgress).toEqual({ count: 0, amount: 0 });
  });

  it('leaves the decline of the demo weeks unlost: Q-27 stays open with its Proposal waiting, in the Briefing and the money path, and is not nudged again', () => {
    const declines = ofType(run.entries, 'reply-received').filter((e) => e.seq > day0 && e.reading.kind === 'decline');
    expect(declines.map((e) => `${e.quoteId}@${e.day}`)).toEqual(['Q-27@15']);
    const decline = declines[0]!;
    expect(run.view.quotes.find((q) => q.id === 'Q-27')?.status).toBe('open');
    expect(ofType(run.entries, 'quote-lost').filter((e) => e.seq > day0)).toEqual([]);
    const proposal = replyProposalOf(run, decline);
    expect(run.view.proposals.find((p) => p.id === proposal?.proposal.id)).toMatchObject({ status: 'waiting', verdicts: ['lose', 'win', 'keep-open'] });

    // The morning after, nothing was lost; on day 21 it is one of the 20 Proposals waiting
    // before the day's Replies (the list above, less Q-31's accept of that day).
    expect(demo.engine.briefing(16).yesterday.quotesLost).toBe(0);
    expect(demo.engine.briefing(21).atStartOfDay.waitingProposals).toBe(20);
    // Open: the five of the full story (2 662 682), the ten unwon accepts (Q-20 107 823, Q-16
    // 942 823, Q-19 378 016, Q-22 531 749, Q-25 37 973, Q-15 457 187, Q-24 568 008, Q-29 578 993,
    // Q-18 671 525, Q-31 444 487), the two undecided counters at their own price (Q-17 150 305,
    // Q-26 586 400 + 158 328 = 744 728) and Q-27 (32 500 + 8 775 = 41 275). Sum 8 317 574.
    expect(run.view.moneyPath.openQuotes).toEqual({ count: 18, amount: 8_317_574 });

    // Its Reply stopped the Cadence: the third Nudge, due on day 19, is neither sent nor proposed.
    expect(nudgesTo(run, 'Q-27').filter((e) => e.seq > decline.seq)).toEqual([]);
    const proposedAfter = ofType(run.entries, 'proposal-raised').filter((e) => e.seq > decline.seq && e.proposal.kind === 'send' && e.proposal.about === 'Q-27');
    expect(proposedAfter).toEqual([]);
  });

  it('holds every never-event', () => {
    expectNeverEvents(run);
  });

  it('takes no reply Decision on a won or lost Quote at all', () => {
    // The history's Approver never meets a Reply about a won or lost Quote, and this visitor
    // decides nothing, so no timeline line about one can be false.
    expect(replyDecisionsOnWonOrLost(run)).toEqual([]);
  });
});

describe('a visitor who wins a Quote by hand before the Cast’s later Reply about it', () => {
  it('leaves the Cast’s Approver only noted for that Reply: Q-16, won on its question of day 1, accepts on day 4', async () => {
    // The Cast keeps Q-16's question open and wins its accept of day 4. This visitor wins Q-16
    // on the question, so the accept arrives about a won Quote, where the Cast's win cannot take
    // effect: the autoplay must not write that it was marked won a second time.
    const demo = await startedDemo();
    await demo.decideAsCast();
    await demo.nextDay();
    const question = demo.engine.view().proposals.find((p) => p.kind === 'reply' && p.quoteId === 'Q-16' && p.status === 'waiting');
    expect(question, 'Q-16’s question of day 1 waits for the visitor').toBeDefined();
    await demo.engine.decide(question!.id, { kind: 'reply', verdict: 'win' });
    await demo.decideAsCast();
    await playToTheEnd(demo, () => demo.decideAsCast());

    const run = runOf(demo);
    const [first, accept] = repliesTo(run, 'Q-16');
    expect([first?.day, accept?.day]).toEqual([1, 4]);
    const proposal = replyProposalOf(run, accept!);
    expect(decisionOn(run, proposal!.proposal.id)?.decision).toEqual({ kind: 'reply', verdict: 'noted' });
    expect(ofType(run.entries, 'quote-won').filter((e) => e.quoteId === 'Q-16').map((e) => e.day)).toEqual([1]);
    expect(run.view.proposals.filter((p) => p.status === 'waiting')).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------
// The driver's own behaviour

describe('the driver', () => {
  it('completes a Job counted from the day the Quote was actually won, not the day the Cast expected', async () => {
    // Q-17's counter arrives on day 1; the Cast wins it that day and finishes on day 4.
    // This visitor waits until day 3 to win it, so the Job is done on day 6 and paid on day 12.
    const demo = await startedDemo();
    for (let day = 1; day <= 12; day++) {
      await demo.nextDay();
      if (day === 3) {
        const p = demo.engine.view().proposals.find((x) => x.kind === 'reply' && x.quoteId === 'Q-17' && x.status === 'waiting')!;
        await demo.engine.decide(p.id, { kind: 'reply', verdict: 'win' });
      }
    }
    const run = runOf(demo);
    expect(wonEntry(run, 'Q-17')!.day).toBe(3);
    const invoice = issuedEntry(run, 'Q-17');
    expect(invoice.day).toBe(6);
    expect(paymentsFor(run, invoice.invoiceId).map((p) => [p.day, p.amount])).toEqual([[12, invoice.grossAmount]]);
  });

  it('plays each day once when "next day" is pressed twice at once', async () => {
    const demo = await startedDemo();
    await Promise.all([demo.nextDay(), demo.nextDay()]);
    const run = runOf(demo);
    expect(run.view.day).toBe(2);
    expect(ofType(run.entries, 'day-started').filter((e) => e.day > 0).map((e) => e.day)).toEqual([1, 2]);
    const replies = ofType(run.entries, 'reply-received').filter((e) => e.day > 0);
    expect(replies.map((e) => `${e.quoteId}@${e.day}`)).toEqual(['Q-15@1', 'Q-16@1', 'Q-17@1', 'Q-18@2']);
    const payments = ofType(run.entries, 'payment-received').filter((e) => e.day > 0);
    expect(payments.map((e) => e.day)).toEqual([1, 2]);
  });

  it('decides while a day is played without either one seeing the other half done', async () => {
    const demo = await startedDemo();
    await Promise.all([demo.nextDay(), demo.decideAsCast(), demo.nextDay(), demo.decideAsCast()]);
    expectNeverEvents(runOf(demo));
    expect(demo.engine.view().day).toBe(2);
  });

  it('refuses to go past the last day, and says when it is over', async () => {
    const demo = await startDemo({ model: castLabels(), language: 'hu', lastDay: 1 });
    expect(demo.isOver()).toBe(false);
    await demo.nextDay();
    expect(demo.isOver()).toBe(true);
    await expect(demo.nextDay()).rejects.toThrow();
    expect(demo.engine.view().day).toBe(1);
  });

  it('pays "full" as what the engine says is owed that day, and skips it when nothing is', async () => {
    // Net 100 000, VAT 27 000, gross 127 000. Day 2: 200 000 arrives (an overpayment).
    // Day 3: a "full" Payment finds nothing owed and is skipped. The Cast's Approver wins
    // Q-1's accept on day 0, since nothing wins it alone.
    const demo = await startDemo({ model: castLabels(tinyCast()), language: 'hu', cast: tinyCast(), lastDay: 3 });
    await demo.decideAsCast();
    await playToTheEnd(demo);
    const run = runOf(demo);
    const invoice = issuedEntry(run, 'Q-1');
    expect(invoice.grossAmount).toBe(127_000);
    expect(paymentsFor(run, invoice.invoiceId).map((p) => [p.day, p.amount])).toEqual([[2, 200_000]]);
  });

  it('answers a Reply about a Quote that is already closed with noted when the Cast’s verdict could not take effect', async () => {
    // Q-2 is declined on day 0 and the Cast's Approver loses it that day; then a counter for a
    // lower price arrives on day 1. The Cast's Approver would win it at 90 000, but a lost Quote
    // can only be noted.
    const demo = await startDemo({ model: castLabels(tinyCast()), language: 'hu', cast: tinyCast(), lastDay: 1 });
    await demo.decideAsCast();
    await demo.nextDay();
    await demo.decideAsCast();
    const run = runOf(demo);
    const aboutQ2 = new Set(raised(run.entries, 'reply').flatMap((e) => (e.proposal.kind === 'reply' && e.proposal.quoteId === 'Q-2' ? [e.proposal.id] : [])));
    const decided = ofType(run.entries, 'proposal-decided').filter((e) => aboutQ2.has(e.proposalId));
    expect(decided.map((e) => [e.day, e.decision])).toEqual([
      [0, { kind: 'reply', verdict: 'lose' }],
      [1, { kind: 'reply', verdict: 'noted' }],
    ]);
    expect(run.view.quotes.find((q) => q.id === 'Q-2')).toMatchObject({ status: 'lost', netAmount: 100_000 });
    expect(run.view.proposals.filter((p) => p.status === 'waiting')).toEqual([]);
  });

  it('starts afresh every time: a restarted demo has its own numbers and outbox', async () => {
    const first = await startedDemo();
    await first.nextDay();
    await first.decideAsCast();
    const second = await startedDemo();
    const third = await startedDemo();
    expect(first.engine.ledger().length).toBeGreaterThan(second.engine.ledger().length);
    expect(second.engine.ledger()).toEqual(third.engine.ledger());
    expect(second.outbox()).toEqual(third.outbox());
    expect(second.engine.view().invoices[0]!.id).toBe('HK-2026-0001');
  });
});

/** A two-Quote Cast for the driver's edge cases. */
function tinyCast(): typeof cast {
  return {
    company: { ...cast.company },
    customers: [{ id: 'C-1', name: 'Minta Kft.', kind: 'company', email: 'iroda@minta.example', note: 'Test customer.' }],
    quotes: [
      {
        id: 'Q-1',
        customerId: 'C-1',
        title: 'klíma tisztítása',
        netAmount: 100_000,
        sentOnDay: 0,
        replies: [{ day: 0, kind: 'accept', text: 'Elfogadjuk.' }],
        jobDoneDaysAfterWon: 1,
        payments: [
          { daysAfterIssue: 1, amount: 200_000 },
          { daysAfterIssue: 2, amount: 'full' },
        ],
        covers: ['clean-accept', 'sent-during-demo'],
      },
      {
        id: 'Q-2',
        customerId: 'C-1',
        title: 'klíma javítása',
        netAmount: 100_000,
        sentOnDay: 0,
        replies: [
          { day: 0, kind: 'decline', text: 'Nem kérjük.' },
          { day: 1, kind: 'counter', text: 'Mégis kérjük, ha olcsóbb.', approverDecision: { verdict: 'win', agreedNetAmount: 90_000 } },
        ],
        payments: [],
        covers: ['decline', 'sent-during-demo'],
      },
    ],
  };
}
