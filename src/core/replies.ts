// Replies: the Model's Reading of a customer's message, the reply Proposal every Reply raises,
// and the Approver's Decisions on it, the one way a Quote is won or lost (never-event 7). No
// Reading closes or wins a Quote by itself; its `kind` only decides which verdict the view
// offers first. The Reply's text and the Reading's `asks` are only ever stored and shown;
// nothing here branches on them (never-event 6).

import { closeQuote, isSend, raiseProposal, withdrawAbout } from './context';
import type { Core } from './context';
import type { QuoteState } from './ledger';
import { amountsFromNet, isWholePositiveAmount } from './money';
import type { Amounts } from './money';
import type { Amount, Decision, Proposal, QuoteStatus, Reading, ReplyKind, ReplyVerdict } from './types';

/**
 * The verdicts a reply Decision may have, by the status of its Quote when `decide` runs, in the
 * order a screen offers them unless the Reading points to one (see offeredReplyVerdicts). Only
 * those that take effect: an open Quote can be won, lost or kept open; an expired one can still
 * be won by a late accept; on a won or lost Quote the Approver can only note the Reply. `decide`
 * and the view both read this one table, so a screen can never offer a verdict that `decide`
 * refuses.
 */
const REPLY_VERDICTS: Readonly<Record<QuoteStatus, readonly ReplyVerdict[]>> = {
  open: ['win', 'lose', 'keep-open'],
  expired: ['win', 'noted'],
  won: ['noted'],
  lost: ['noted'],
};

export function replyVerdictsFor(status: QuoteStatus): readonly ReplyVerdict[] {
  return REPLY_VERDICTS[status];
}

/**
 * The verdicts a screen offers on a waiting reply Proposal: the table's for the Quote's status,
 * with the one the Reading points to first when it is among them (an accept points to win, a
 * decline to lose), so the button that confirms the Reading leads; otherwise the table's order.
 * A decline on an open Quote thus offers lose before win: a slip onto a highlighted win would
 * start a Job and an Invoice on a refused Quote. Only the order differs from what `decide` accepts.
 */
export function offeredReplyVerdicts(status: QuoteStatus, reading: ReplyKind): readonly ReplyVerdict[] {
  const accepted = replyVerdictsFor(status);
  const pointed = READING_POINTS_TO[reading];
  if (pointed === undefined || !accepted.includes(pointed)) return accepted;
  return [pointed, ...accepted.filter((verdict) => verdict !== pointed)];
}

/** The verdict that confirms what a Reading claims; the other kinds claim no outcome. */
const READING_POINTS_TO: Readonly<Partial<Record<ReplyKind, ReplyVerdict>>> = { accept: 'win', decline: 'lose' };

export async function receiveReply(core: Core, quoteId: string, text: string): Promise<void> {
  const { state } = core;
  const quote = state.quotes.get(quoteId);
  if (!quote) throw new Error(`There is no Quote ${quoteId}`);
  if (text.trim() === '') throw new Error(`A Reply about Quote ${quoteId} cannot be empty`);

  const answer = await askModelForReading(core, text, quote);
  if (!answer.ok) core.append({ type: 'reading-failed', day: state.day, quoteId, problem: answer.problem });
  const reading = answer.ok ? answer.reading : UNCLEAR;
  core.append({ type: 'reply-received', day: state.day, quoteId, text, reading });
  withdrawAbout(core, { quoteId }, isSend, 'reply-received');
  // The newest Reply is what the Approver must answer; an older one waiting beside it would
  // invite a Decision on stale words.
  withdrawAbout(core, { quoteId }, (proposal) => proposal.kind === 'reply', 'later-reply');
  // No Reading closes or wins a Quote by itself; every Reply is the Approver's call. An accept
  // is a claim (ADR 0004): a misread accept would start a Job and an Invoice nobody ordered. So
  // is a decline (ADR 0005): a misread one, such as a counter read as decline, would lose a
  // Quote the customer still wants, with nobody looking. On a closed Quote a late accept may
  // still be worth winning, and a decline of a won Quote may mean a cancelled Job.
  raiseProposal(core, { kind: 'reply', quoteId, replyText: text, reading });
}

export async function decideReply(
  core: Core,
  proposal: Extract<Proposal, { kind: 'reply' }>,
  decision: Extract<Decision, { kind: 'reply' }>,
): Promise<void> {
  const { state } = core;
  const quote = state.quotes.get(proposal.quoteId);
  if (!quote) throw new Error(`Ledger is inconsistent: no Quote ${proposal.quoteId}`);
  // Recording a verdict that cannot take effect would make the Ledger say, for example, that a
  // won Quote was kept open.
  const accepted = replyVerdictsFor(quote.status);
  if (!accepted.includes(decision.verdict)) {
    throw new Error(`Quote ${quote.id} is ${quote.status}, so a reply Decision on it can only be ${accepted.join(', ')}, not ${decision.verdict}`);
  }
  const { agreedNetAmount } = decision;
  if (agreedNetAmount !== undefined) {
    // The one door through which a Quote's Amount changes, so it opens only with a win.
    if (decision.verdict !== 'win') throw new Error('agreedNetAmount goes with the verdict win only');
    if (!isWholePositiveAmount(agreedNetAmount)) {
      throw new Error('The agreed net Amount must be a positive whole number of forints');
    }
  }

  core.append({ type: 'proposal-decided', day: state.day, proposalId: proposal.id, decision });
  // keep-open and noted change nothing but the Proposal.
  if (decision.verdict === 'win') winQuote(core, quote, agreedNetAmount);
  if (decision.verdict === 'lose') closeQuote(core, { type: 'quote-lost', day: state.day, quoteId: quote.id });
}

const REPLY_KINDS: readonly ReplyKind[] = ['accept', 'decline', 'question', 'counter', 'unclear'];
const UNCLEAR: Reading = { kind: 'unclear', asks: '' };
// Enough for the Approver to see what was asked; a Model that echoes the whole Reply back
// should not fill the Proposal list with it.
const ASKS_MAX_CHARACTERS = 300;

type ReadingAnswer = { ok: true; reading: Reading } | { ok: false; problem: string };

/** A Model is a port; what it returns is checked like any outside input. */
async function askModelForReading(core: Core, replyText: string, quote: QuoteState): Promise<ReadingAnswer> {
  let value: unknown;
  try {
    value = await core.model.read({ replyText, quoteTitle: quote.title, language: core.language });
  } catch {
    return { ok: false, problem: 'the Model failed' };
  }
  if (typeof value !== 'object' || value === null) return { ok: false, problem: 'not a Reading' };
  const { kind, asks } = value as Record<string, unknown>;
  if (!REPLY_KINDS.some((known) => known === kind)) return { ok: false, problem: 'unknown kind' };
  if (typeof asks !== 'string') return { ok: false, problem: 'asks is not text' };
  // Cut by code point, so a cut never splits a character in two.
  return { ok: true, reading: { kind: kind as ReplyKind, asks: [...asks].slice(0, ASKS_MAX_CHARACTERS).join('') } };
}

/** Without an agreed net Amount the Quote is won at its own Amounts, untouched. */
function winQuote(core: Core, quote: QuoteState, agreedNetAmount?: Amount): void {
  const amounts: Amounts =
    agreedNetAmount === undefined
      ? { netAmount: quote.netAmount, vatAmount: quote.vatAmount, grossAmount: quote.grossAmount }
      : amountsFromNet(agreedNetAmount, core.rules.vatPercent);
  closeQuote(core, { type: 'quote-won', day: core.state.day, quoteId: quote.id, jobId: jobIdFor(quote.id), ...amounts });
}

/** One Job per won Quote, so the Quote id alone names it; the prefix keeps the two apart. */
function jobIdFor(quoteId: string): string {
  return `J-${quoteId}`;
}
