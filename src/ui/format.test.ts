import { describe, expect, it } from 'vitest';
import { formatAmount, formatDate, formatDayLabel, formatIsoDate, formatUsd, parseAmountInput } from './format';

const NBSP = String.fromCharCode(160);
const plain = (text: string) => text.split(NBSP).join(' ');

describe('formatAmount', () => {
  it('prints forints the way the core prints them in messages', () => {
    expect(plain(formatAmount(3_030_792, 'hu'))).toBe('3 030 792 Ft');
    expect(plain(formatAmount(3_030_792, 'en'))).toBe('HUF 3,030,792');
    expect(plain(formatAmount(0, 'hu'))).toBe('0 Ft');
    expect(plain(formatAmount(999, 'en'))).toBe('HUF 999');
  });

  it('keeps every gap inside an Amount non-breaking', () => {
    expect(formatAmount(1_379, 'hu')).toBe(`1${NBSP}379${NBSP}Ft`);
    expect(formatAmount(1_379, 'hu')).not.toContain(' ');
  });

  it('refuses something that is not a whole forint Amount', () => {
    expect(() => formatAmount(1.5, 'hu')).toThrow();
    expect(() => formatAmount(-1, 'hu')).toThrow();
  });
});

describe('formatDate', () => {
  it('counts Demo days from the start date, in both languages', () => {
    expect(formatDate('2026-06-01', 0, 'hu')).toBe('2026. június 1.');
    expect(formatDate('2026-06-01', 3, 'hu')).toBe('2026. június 4.');
    expect(formatDate('2026-06-01', 3, 'en')).toBe('4 June 2026');
    expect(formatDate('2026-06-01', 30, 'hu')).toBe('2026. július 1.');
  });

  it('works for days before the demo began', () => {
    expect(formatDate('2026-06-01', -29, 'hu')).toBe('2026. május 3.');
    expect(formatDate('2026-06-01', -1, 'en')).toBe('31 May 2026');
  });

  it('prints an ISO date on its own', () => {
    expect(formatIsoDate('2026-11-20', 'hu')).toBe('2026. november 20.');
    expect(formatIsoDate('2026-11-20', 'en')).toBe('20 November 2026');
  });
});

describe('formatDayLabel', () => {
  it('names the Demo day', () => {
    expect(formatDayLabel(3, 'hu')).toBe('3. nap');
    expect(formatDayLabel(3, 'en')).toBe('Day 3');
  });
});

describe('formatUsd', () => {
  it('prints a cost in dollars with two decimals', () => {
    expect(formatUsd(0.4, 'en')).toBe('$0.40');
    expect(formatUsd(0.4, 'hu')).toBe('0,40 USD'.split(' ').join(NBSP));
    expect(formatUsd(12.345, 'en')).toBe('$12.35');
  });
});

describe('parseAmountInput', () => {
  it('reads a whole forint Amount written the way people write it', () => {
    expect(parseAmountInput('527760', 'hu')).toEqual({ kind: 'ok', amount: 527_760 });
    expect(parseAmountInput('527 760', 'hu')).toEqual({ kind: 'ok', amount: 527_760 });
    expect(parseAmountInput(`527${NBSP}760 Ft`, 'hu')).toEqual({ kind: 'ok', amount: 527_760 });
    expect(parseAmountInput('527.760', 'hu')).toEqual({ kind: 'ok', amount: 527_760 });
    expect(parseAmountInput('527,760', 'en')).toEqual({ kind: 'ok', amount: 527_760 });
    expect(parseAmountInput('HUF 527,760', 'en')).toEqual({ kind: 'ok', amount: 527_760 });
  });

  it('treats an empty field as no agreed Amount', () => {
    expect(parseAmountInput('', 'hu')).toEqual({ kind: 'empty' });
    expect(parseAmountInput('   ', 'en')).toEqual({ kind: 'empty' });
  });

  it('refuses fractions, zero, negatives and words', () => {
    expect(parseAmountInput('527760,5', 'hu')).toEqual({ kind: 'invalid' });
    expect(parseAmountInput('527760.5', 'en')).toEqual({ kind: 'invalid' });
    expect(parseAmountInput('0', 'hu')).toEqual({ kind: 'invalid' });
    expect(parseAmountInput('-100', 'hu')).toEqual({ kind: 'invalid' });
    expect(parseAmountInput('tízezer', 'hu')).toEqual({ kind: 'invalid' });
    expect(parseAmountInput('52.77', 'hu')).toEqual({ kind: 'invalid' });
  });
});
