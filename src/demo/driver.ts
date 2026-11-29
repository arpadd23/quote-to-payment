// The demo driver: plays the Cast into the engine one Demo day at a time. It owns the
// script (who sends, writes, finishes and pays when) and nothing else. Every Amount, date,
// status and message comes from the engine; the driver only adds the Cast's day offsets to
// days it reads back from the engine, so the story stays consistent however the visitor
// decides.

import { createEngine } from '../core/index';
import type { Customer, Decision, Engine, Language, Model, OutgoingMessage, ProposalView, Rules } from '../core/index';
import { cast as defaultCast } from './cast';
import type { Cast, CastQuote, CastReply } from './cast';
import { simulatedInvoicing, simulatedMail } from './simulated';

/** The last Demo day of the three weeks the visitor plays. */
export const DEMO_LAST_DAY = 21;

export interface Demo {
  /** The engine, for view(), ledger(), briefing(), decide(), demote(), checkEdit(). */
  readonly engine: Engine;
  /** Messages the engine handed to the Mail port, oldest first. */
  outbox(): readonly OutgoingMessage[];
  /** True once the last Demo day has been played. */
  isOver(): boolean;
  /** Advances one Demo day: the morning run, then that day's Cast events. */
  nextDay(): Promise<void>;
  /** Decides every waiting Proposal the way the Cast's Approver would. */
  decideAsCast(): Promise<void>;
}

export interface DemoOptions {
  model: Model;
  language: Language;
  /** Default: the Cast. */
  cast?: Cast;
  /** Default DEMO_LAST_DAY. */
  lastDay?: number;
  rules?: Partial<Rules>;
}

export async function startDemo(options: DemoOptions): Promise<Demo> {
  const theCast = options.cast ?? defaultCast;
  const lastDay = options.lastDay ?? DEMO_LAST_DAY;
  if (!Number.isInteger(lastDay) || lastDay < 0) throw new Error(`lastDay must be a whole Demo day from 0, got ${lastDay}`);

  const mail = simulatedMail();
  const { startDate, signature } = theCast.company;
  const engine = createEngine({
    model: options.model,
    mail,
    invoicing: simulatedInvoicing({ prefix: 'HK', year: Number(startDate.slice(0, 4)) }),
    language: options.language,
    startDate,
    signature,
    // One day before the earliest Quote, so even that Quote's day has a morning run and a Briefing.
    firstDay: Math.min(0, ...theCast.quotes.map((q) => q.sentOnDay)) - 1,
    ...(options.rules === undefined ? {} : { rules: options.rules }),
  });

  const play = cuePlayer(engine, theCast);
  const approve = approvers(theCast);

  // The history, played in before the visitor arrives, with the Cast's Approver at the desk.
  await play();
  while (engine.view().day < 0) {
    await decideAll(engine, approve.history);
    await engine.advanceDay();
    await play();
  }
  // Day 0 is the visitor's: whatever is waiting now is left for them.

  // The driver's own calls run one at a time, so a double click on "next day" cannot play a
  // day's events twice or advance past the last day.
  let tail: Promise<unknown> = Promise.resolve();
  function serially(command: () => Promise<void>): Promise<void> {
    const run = tail.then(command);
    tail = run.catch(() => undefined);
    return run;
  }
  let playedThrough = engine.view().day;

  return {
    engine,
    outbox: () => mail.outbox(),
    isOver: () => playedThrough >= lastDay,
    nextDay: () =>
      serially(async () => {
        if (engine.view().day >= lastDay) throw new Error(`The demo ends on day ${lastDay}`);
        await engine.advanceDay();
        await play();
        playedThrough = engine.view().day;
      }),
    decideAsCast: () => serially(() => decideAll(engine, approve.cast)),
  };
}

/**
 * Returns a function that plays every Cast event due by the engine's current day and not
 * played yet, in the order a day runs: Quotes sent, Replies received, Jobs completed,
 * Payments received. Each event is played once: its cue is spent before the command runs.
 */
function cuePlayer(engine: Engine, theCast: Cast): () => Promise<void> {
  const spent = new Set<string>();
  const spend = (cue: string) => (spent.has(cue) ? false : (spent.add(cue), true));
  const customers = new Map(theCast.customers.map((c): [string, Customer] => [c.id, { id: c.id, name: c.name, kind: c.kind, email: c.email }]));

  return async function play(): Promise<void> {
    const today = engine.view().day;

    for (const q of theCast.quotes) {
      if (q.sentOnDay > today || !spend(`quote:${q.id}`)) continue;
      const customer = customers.get(q.customerId);
      if (customer === undefined) throw new Error(`Quote ${q.id} names unknown customer ${q.customerId}`);
      await engine.sendQuote({ id: q.id, customer, title: q.title, netAmount: q.netAmount, sentOn: q.sentOnDay });
    }

    for (const q of theCast.quotes) {
      for (const [index, reply] of q.replies.entries()) {
        if (reply.day > today || !spend(`reply:${q.id}:${index}`)) continue;
        // Delivered whatever the Quote's state: a customer writes when they write, and the
        // engine is the one that knows what a Reply to a closed Quote means.
        await engine.receiveReply(q.id, reply.text);
      }
    }

    const won = wonOn(engine);
    const openJobs = new Set(engine.view().jobs.filter((job) => job.status === 'open').map((job) => job.id));
    for (const q of theCast.quotes) {
      const win = won.get(q.id);
      if (win === undefined || q.jobDoneDaysAfterWon === undefined) continue;
      if (win.day + q.jobDoneDaysAfterWon > today || !openJobs.has(win.jobId) || !spend(`job:${q.id}`)) continue;
      await engine.completeJob(win.jobId);
    }

    for (const q of theCast.quotes) {
      for (const [index, payment] of q.payments.entries()) {
        const invoice = invoiceOf(engine, q.id);
        if (invoice === undefined || invoice.issuedOn + payment.daysAfterIssue > today) continue;
        if (!spend(`payment:${q.id}:${index}`)) continue;
        // "Full" means whatever the engine says is still owed on the day the money arrives.
        const amount = payment.amount === 'full' ? invoice.outstandingAmount : payment.amount;
        if (amount > 0) await engine.receivePayment(invoice.id, amount);
      }
    }
  };
}

/** The day each Quote was actually won in this run, and its Job, read off the Ledger. */
function wonOn(engine: Engine): Map<string, { day: number; jobId: string }> {
  const won = new Map<string, { day: number; jobId: string }>();
  for (const entry of engine.ledger()) {
    if (entry.type === 'quote-won') won.set(entry.quoteId, { day: entry.day, jobId: entry.jobId });
  }
  return won;
}

function invoiceOf(engine: Engine, quoteId: string) {
  return engine.view().invoices.find((invoice) => invoice.quoteId === quoteId);
}

type Approver = (proposal: ProposalView) => Decision | undefined;

/**
 * Decides, one at a time, every waiting Proposal the Approver has an answer for, until none
 * is left: a Decision can raise a new Proposal (a fifth clean approval raises a promote).
 */
async function decideAll(engine: Engine, approver: Approver): Promise<void> {
  for (;;) {
    let next: { id: string; decision: Decision } | undefined;
    for (const proposal of engine.view().proposals) {
      const decision = proposal.status === 'waiting' ? approver(proposal) : undefined;
      if (decision !== undefined) {
        next = { id: proposal.id, decision };
        break;
      }
    }
    if (next === undefined) return;
    await engine.decide(next.id, next.decision);
  }
}

/** The Cast's Approver: in history, and the stronger one that autoplays the demo. */
function approvers(theCast: Cast): { history: Approver; cast: Approver } {
  const quotes = new Map(theCast.quotes.map((q): [string, CastQuote] => [q.id, q]));

  /**
   * The Cast's verdict, with its agreed net Amount, when it is one of the verdicts the Proposal
   * offers; noted when it is not. The offered verdicts are the core's, as the view gives them
   * for the Quote as it stands now. The Cast's verdict falls outside them only when the Quote
   * is no longer open, after a visitor decided differently or let the Proposal wait until the
   * Quote expired: then that verdict could not take effect, and noted is what the Ledger can
   * truly say.
   */
  function replyDecision(proposal: Extract<ProposalView, { kind: 'reply' }>): Decision | undefined {
    const reply = quotes.get(proposal.quoteId)?.replies.find((r) => r.text === proposal.replyText);
    if (reply === undefined) return undefined;
    const verdict = verdictFor(reply);
    if (verdict === undefined) return undefined;
    return proposal.verdicts.includes(verdict.verdict) ? { kind: 'reply', ...verdict } : { kind: 'reply', verdict: 'noted' };
  }

  const history: Approver = (proposal) => {
    switch (proposal.kind) {
      case 'send':
        return { kind: 'send', verdict: 'approve' };
      case 'reply':
        return replyDecision(proposal);
      case 'promote':
        // In the weeks before the demo the owner trusted only the first Nudge to go alone;
        // every other promotion is the visitor's to give.
        return proposal.category === 'nudge-1' ? { kind: 'promote', verdict: 'approve' } : undefined;
      default:
        return undefined;
    }
  };

  const cast: Approver = (proposal) => {
    switch (proposal.kind) {
      case 'promote':
        return { kind: 'promote', verdict: 'approve' };
      case 'overpayment':
        return { kind: 'overpayment', verdict: 'refund' };
      case 'escalate':
        return { kind: 'escalate', verdict: 'hand-over' };
      default:
        return history(proposal);
    }
  };

  return { history, cast };
}

/**
 * What the Cast's Approver would say to a Reply about an open Quote. A scripted Decision wins.
 * Every Reply reaches the Approver, since no Reading wins or loses a Quote by itself (ADRs 0004
 * and 0005): a clean accept is confirmed with win and a clean decline with lose, both on the
 * day they arrive, in the history before day 0 as in the autoplay, so the Cast's Quotes are won
 * and lost on the days the Cast says. Whether the verdict can take effect is the core's to say:
 * when the Quote is no longer open and the verdict is not one it offers, replyDecision decides
 * noted instead.
 */
function verdictFor(reply: CastReply): Omit<Extract<Decision, { kind: 'reply' }>, 'kind'> | undefined {
  if (reply.approverDecision !== undefined) return reply.approverDecision;
  if (reply.kind === 'accept') return { verdict: 'win' };
  if (reply.kind === 'decline') return { verdict: 'lose' };
  return undefined;
}
