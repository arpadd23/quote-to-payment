import { describe, expect, it } from 'vitest';
import { ALL_QUOTES, filterLedger, groupByDay } from './ledger-view';
import type { LedgerItem } from './model';

const quote = (id: string) => ({ id, customer: 'Pálfi Gedeon', title: 'klíma' });
const items: LedgerItem[] = [
  { seq: 1, day: 2, type: 'day-started' },
  { seq: 2, day: 2, type: 'quote-sent', quote: quote('Q-19'), grossAmount: 1, quoteId: 'Q-19' },
  { seq: 3, day: 3, type: 'day-started' },
  { seq: 5, day: 3, type: 'quote-lost', quote: quote('Q-19'), quoteId: 'Q-19' },
  { seq: 4, day: 3, type: 'quote-sent', quote: quote('Q-21'), grossAmount: 1, quoteId: 'Q-21' },
  // Recorded on day 3 about a Quote sent on day -2: its day is the day it was sent.
  { seq: 6, day: -2, type: 'quote-sent', quote: quote('Q-15'), grossAmount: 1, quoteId: 'Q-15' },
];

describe('groupByDay', () => {
  it('puts the newest day first and keeps each day in the order it was written', () => {
    const days = groupByDay(items);
    expect(days.map((d) => d.day)).toEqual([3, 2, -2]);
    expect(days[0]?.items.map((i) => i.seq)).toEqual([3, 4, 5]);
  });

  it('returns no days for an empty Ledger', () => {
    expect(groupByDay([])).toEqual([]);
  });
});

describe('filterLedger', () => {
  it('keeps everything for all Quotes', () => {
    expect(filterLedger(items, ALL_QUOTES)).toHaveLength(items.length);
  });

  it('follows a single Quote and drops the day lines', () => {
    expect(filterLedger(items, 'Q-19').map((i) => i.seq)).toEqual([2, 5]);
  });
});
