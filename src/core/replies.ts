// Replies: the Model's Reading of a customer's message, what the core does on its `kind`
// alone (only a decline on an open Quote), and the Approver's Decisions on reply Proposals,
// the one way a Quote is won (never-event 7). The Reply's text and the Reading's `asks` are
// only ever stored and shown; nothing here branches on them (never-event 6).

import { closeQuote, isSend, raiseProposal, withdrawAbout } from './context';
import type { Core } from './context';
import type { QuoteState } from './ledger';
import { amountsFromNet, isWholePositiveAmount } from './money';
import type { Amounts } from './money';
import type { Amount, Decision, Proposal, Reading, ReplyKind } from './types';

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
  // A closed Quote is the Approver's call whatever the Reading says: a late accept may still
  // be worth winning, and a decline of a won Quote may mean a cancelled Job.
  if (quote.status !== 'open') {
    raiseProposal(core, { kind: 'reply', quoteId, replyText: text, reading });
    return;
  }
  // Only a decline acts alone: losing a Quote moves no money. An accept is a claim the Approver
  // confirms (ADR 0004), because a misread accept would start a Job and an Invoice nobody ordered.
  if (reading.kind === 'decline') {
    closeQuote(core, { type: 'quote-lost', day: state.day, quoteId });
    return;
  }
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
  // On a won or lost Quote the Decision only closes the Proposal.
  const canWin = quote.status === 'open' || quote.status === 'expired';
  const { agreedNetAmount } = decision;
  if (agreedNetAmount !== undefined) {
    // The one door through which a Quote's Amount changes, so it opens only with a win.
    if (decision.verdict !== 'win') throw new Error('agreedNetAmount goes with the verdict win only');
    if (!isWholePositiveAmount(agreedNetAmount)) {
      throw new Error('The agreed net Amount must be a positive whole number of forints');
    }
    // Accepting it and then dropping it would tell the Approver a price was agreed when nothing changed.
    if (!canWin) throw new Error(`Quote ${quote.id} is ${quote.status}, so an agreedNetAmount cannot take effect`);
  }

  core.append({ type: 'proposal-decided', day: state.day, proposalId: proposal.id, decision });
  if (decision.verdict === 'win' && canWin) winQuote(core, quote, agreedNetAmount);
  if (decision.verdict === 'lose' && quote.status === 'open') {
    closeQuote(core, { type: 'quote-lost', day: state.day, quoteId: quote.id });
  }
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
