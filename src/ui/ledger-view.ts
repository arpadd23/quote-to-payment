// How the Ledger panel orders what it is given: grouped by day, newest day first, and inside
// a day in the order the Entries were written. The one-Quote filter follows a single story.

import type { Day, LedgerItem } from './model';

export interface LedgerDay {
  day: Day;
  items: LedgerItem[];
}

export const ALL_QUOTES = 'all';

export function filterLedger(items: readonly LedgerItem[], quoteFilter: string): LedgerItem[] {
  return quoteFilter === ALL_QUOTES ? [...items] : items.filter((item) => item.quoteId === quoteFilter);
}

export function groupByDay(items: readonly LedgerItem[]): LedgerDay[] {
  const byDay = new Map<Day, LedgerItem[]>();
  for (const item of items) {
    const list = byDay.get(item.day);
    if (list) list.push(item);
    else byDay.set(item.day, [item]);
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => b - a)
    .map(([day, list]) => ({ day, items: list.sort((a, b) => a.seq - b.seq) }));
}
