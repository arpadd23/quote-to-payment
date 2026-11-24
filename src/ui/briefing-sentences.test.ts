import { describe, expect, it } from 'vitest';
import { yesterdaySentences } from './briefing-sentences';
import type { BriefingData } from './model';
import { plainText } from './rich';

const NBSP = String.fromCharCode(160);
const none = { count: 0, amount: 0 };
const quiet: BriefingData['yesterday'] = {
  nudgesSent: 0,
  remindersSent: 0,
  repliesReceived: 0,
  quotesSent: none,
  quotesWon: none,
  quotesLost: 0,
  quotesExpired: 0,
  invoicesIssued: none,
  paymentsReceived: none,
};

const say = (y: BriefingData['yesterday'], lang: 'hu' | 'en') =>
  yesterdaySentences(y, lang).map((parts) => plainText(parts).split(NBSP).join(' '));

describe('yesterdaySentences', () => {
  it('says nothing about what did not happen', () => {
    expect(say(quiet, 'hu')).toEqual([]);
  });

  it('says each thing that happened, in the order money travels', () => {
    const day2 = {
      ...quiet,
      repliesReceived: 1,
      quotesSent: { count: 2, amount: 485_839 },
      paymentsReceived: { count: 1, amount: 525_000 },
    };
    expect(say(day2, 'hu')).toEqual([
      '2 új árajánlat ment ki, összesen 485 839 Ft.',
      '1 válasz érkezett.',
      '1 befizetés érkezett, összesen 525 000 Ft.',
    ]);
    expect(say(day2, 'en')).toEqual([
      '2 new quotes went out, HUF 485,839 in total.',
      '1 reply arrived.',
      '1 payment arrived, HUF 525,000.',
    ]);
  });

  it('prints counts and Amounts as numbers the code owns', () => {
    const parts = yesterdaySentences({ ...quiet, quotesWon: { count: 3, amount: 1_000 } }, 'hu')[0] ?? [];
    expect(parts.filter((part) => typeof part !== 'string')).toHaveLength(2);
  });
});
