// Printing for the screen. Amounts print exactly as the core prints them inside messages
// (src/core/format.ts), so a number on the page and the same number in a sent message
// look the same. No Intl: the output must not depend on the browser's locale data.
// Nothing here computes an Amount; it only prints or reads one.

import type { Amount, Day, Language } from './model';

const NO_BREAK = String.fromCharCode(160);

export function formatAmount(amount: Amount, lang: Language): string {
  if (!Number.isSafeInteger(amount) || amount < 0) {
    throw new Error(`Cannot print ${amount} as an Amount`);
  }
  return lang === 'hu'
    ? `${groupThousands(amount, NO_BREAK)}${NO_BREAK}Ft`
    : `HUF${NO_BREAK}${groupThousands(amount, ',')}`;
}

function groupThousands(amount: number, separator: string): string {
  const digits = String(amount);
  let out = '';
  for (let i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 === 0) out += separator;
    out += digits[i];
  }
  return out;
}

const HU_MONTHS = [
  'január', 'február', 'március', 'április', 'május', 'június',
  'július', 'augusztus', 'szeptember', 'október', 'november', 'december',
];
const EN_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** The calendar date of a Demo day, counting from the start date (YYYY-MM-DD). */
export function formatDate(startDate: string, day: Day, lang: Language): string {
  const match = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(startDate);
  if (!match) throw new Error(`Expected a date written as YYYY-MM-DD, got "${startDate}"`);
  // UTC arithmetic only, so no time zone or daylight saving can shift the day.
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + day));
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const dayOfMonth = date.getUTCDate();
  return lang === 'hu'
    ? `${year}. ${HU_MONTHS[month]} ${dayOfMonth}.`
    : `${dayOfMonth} ${EN_MONTHS[month]} ${year}`;
}

export function formatIsoDate(isoDate: string, lang: Language): string {
  return formatDate(isoDate, 0, lang);
}

export function formatDayLabel(day: Day, lang: Language): string {
  return lang === 'hu' ? `${day}. nap` : `Day ${day}`;
}

export function formatUsd(cost: number, lang: Language): string {
  const cents = Math.round(cost * 100);
  const whole = Math.floor(cents / 100);
  const rest = String(cents % 100).padStart(2, '0');
  return lang === 'hu' ? `${whole},${rest}${NO_BREAK}USD` : `$${whole}.${rest}`;
}

export type AmountInput = { kind: 'empty' } | { kind: 'ok'; amount: Amount } | { kind: 'invalid' };

/**
 * Reads what the Approver typed into an Amount field. Accepts the grouping people use
 * (spaces, and dots in Hungarian or commas in English between groups of three) and an
 * optional currency; anything with a fraction is refused, because Amounts are whole forints.
 */
export function parseAmountInput(text: string, lang: Language): AmountInput {
  let compact = text.split(NO_BREAK).join(' ').trim();
  if (compact === '') return { kind: 'empty' };
  compact = compact.replace(/^HUF/i, '').replace(/Ft$/i, '').split(' ').join('');
  const grouping = lang === 'hu' ? '.' : ',';
  const grouped = lang === 'hu' ? /^[0-9]{1,3}([.][0-9]{3})+$/ : /^[0-9]{1,3}([,][0-9]{3})+$/;
  if (grouped.test(compact)) compact = compact.split(grouping).join('');
  if (!/^[0-9]+$/.test(compact)) return { kind: 'invalid' };
  const amount = Number(compact);
  if (!Number.isSafeInteger(amount) || amount <= 0) return { kind: 'invalid' };
  return { kind: 'ok', amount };
}
