// The money path and the Briefing. Both are sums over the Ledger's Entries and the state
// folded from them; nothing here keeps a counter of its own that could drift from the record.

import { apply, emptyState, outstandingOf } from './ledger';
import type { Entry, State } from './ledger';
import type { Briefing, Day, MoneyPath, Tally, Totals } from './types';

export function moneyPathOf(state: State, entries: readonly Entry[]): MoneyPath {
  const quotes = [...state.quotes.values()];
  const jobsInProgress = [...state.jobs.values()].filter((job) => job.status === 'open');
  const owing = [...state.invoices.values()].filter((invoice) => outstandingOf(invoice) > 0);
  return {
    openQuotes: tallyOf(quotes.filter((quote) => quote.status === 'open').map((quote) => quote.grossAmount)),
    jobsInProgress: tallyOf(jobsInProgress.map((job) => state.quotes.get(job.quoteId)?.grossAmount ?? 0)),
    invoicesNotDue: tallyOf(owing.filter((invoice) => state.day <= invoice.dueOn).map(outstandingOf)),
    invoicesOverdue: tallyOf(owing.filter((invoice) => state.day > invoice.dueOn).map(outstandingOf)),
    paid: tallyOf(entries.flatMap((entry) => (entry.type === 'payment-received' ? [entry.amount] : []))),
  };
}

/**
 * The Briefing for the morning of `day`. It reads only Entries that cannot change once that
 * morning is over, so it gives the same answer on `day` and any day after; the one exception
 * the brief accepts is a Quote recorded later with a `sentOn` in the past, which counts on
 * the day it was sent.
 */
export function briefingOf(entries: readonly Entry[], currentDay: Day, day: Day): Briefing {
  const firstDay = entries[0]?.day ?? 0;
  if (!Number.isInteger(day)) throw new Error(`A Briefing is for a whole Day, got ${day}`);
  if (day > currentDay) throw new Error(`No Briefing for day ${day} yet: the current Demo day is ${currentDay}`);
  // The opening day has no morning run, so its first Briefing is the morning after.
  if (day < firstDay + 1) throw new Error(`No Briefing for day ${day}: the Ledger opened on day ${firstDay}`);

  const atStart = stateAtStartOf(entries, day);
  const owing = [...atStart.invoices.values()].filter((invoice) => outstandingOf(invoice) > 0);

  return {
    day,
    yesterday: sumOf(entries.filter((entry) => entry.day === day - 1)),
    atStartOfDay: {
      outstanding: tallyOf(owing.map(outstandingOf)),
      overdue: tallyOf(owing.filter((invoice) => day > invoice.dueOn).map(outstandingOf)),
      waitingProposals: [...atStart.proposals.values()].filter((proposal) => proposal.status === 'waiting').length,
    },
  };
}

/**
 * The Entries dated `fromDay` to `toDay`, both included, counted and summed by the same code
 * as a Briefing's `yesterday`, so a span and the days in it cannot disagree.
 */
export function totalsOf(entries: readonly Entry[], currentDay: Day, fromDay: Day, toDay: Day): Totals {
  const firstDay = entries[0]?.day ?? 0;
  if (!Number.isInteger(fromDay) || !Number.isInteger(toDay)) {
    throw new Error(`A span is of whole Days, got ${fromDay} to ${toDay}`);
  }
  if (fromDay > toDay) throw new Error(`The span ${fromDay} to ${toDay} is reversed`);
  if (fromDay < firstDay) throw new Error(`The span starts on day ${fromDay}, before the Ledger opened on day ${firstDay}`);
  if (toDay > currentDay) throw new Error(`The span ends on day ${toDay}, after the current Demo day ${currentDay}`);
  return sumOf(entries.filter((entry) => entry.day >= fromDay && entry.day <= toDay));
}

function sumOf(span: readonly Entry[]): Totals {
  const count = (type: Entry['type']) => span.filter((entry) => entry.type === type).length;
  const grossOf = (type: 'quote-sent' | 'quote-won' | 'invoice-issued') =>
    tallyOf(span.flatMap((entry) => (entry.type === type ? [entry.grossAmount] : [])));
  return {
    nudgesSent: count('nudge-sent'),
    remindersSent: count('reminder-sent'),
    repliesReceived: count('reply-received'),
    quotesSent: grossOf('quote-sent'),
    quotesWon: grossOf('quote-won'),
    quotesLost: count('quote-lost'),
    quotesExpired: count('quote-expired'),
    invoicesIssued: grossOf('invoice-issued'),
    paymentsReceived: tallyOf(span.flatMap((entry) => (entry.type === 'payment-received' ? [entry.amount] : []))),
  };
}

/**
 * The Entries the morning run appends. The morning of a day is its `day-started` Entry and
 * the run of these that follows it; the first Entry of any other kind belongs to a command
 * of that day. A Record over every Entry type, so a new type cannot be left unclassified.
 */
const MORNING_RUN: Record<Entry['type'], boolean> = {
  'ledger-opened': false,
  'day-started': false,
  'quote-sent': false,
  'quote-expired': true,
  'quote-lost': false,
  'reading-failed': false,
  'reply-received': false,
  'quote-won': false,
  'model-failed': true,
  'wording-rejected': true,
  'mail-failed': true,
  'nudge-sent': true,
  'reminder-sent': true,
  'invoice-issued': false,
  'payment-received': false,
  'invoice-handed-over': false,
  'invoice-written-off': false,
  'overpayment-resolved': false,
  'proposal-raised': true,
  'proposal-decided': false,
  'category-promoted': false,
  'category-demoted': false,
  'proposal-withdrawn': true,
};

/** The state after the morning run of `day`, folded from the Ledger's prefix up to there. */
function stateAtStartOf(entries: readonly Entry[], day: Day): State {
  const start = entries.findIndex((entry) => entry.type === 'day-started' && entry.day === day);
  if (start === -1) throw new Error(`Ledger is inconsistent: no morning for day ${day}`);
  let end = start + 1;
  while (end < entries.length && MORNING_RUN[entries[end]!.type]) end++;
  const state = emptyState();
  for (const entry of entries.slice(0, end)) apply(state, entry);
  return state;
}

function tallyOf(amounts: readonly number[]): Tally {
  return { count: amounts.length, amount: amounts.reduce((total, amount) => total + amount, 0) };
}
