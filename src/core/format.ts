// The core prints Amounts and dates with its own code instead of Intl, so a message reads
// the same in every browser and in Node, whatever locale data the runtime happens to ship.

import type { Amount, Day, Language } from './types';

// A non-breaking space, spelled as a char code because it is invisible in source.
// Every gap inside a printed Amount uses it, so a mail client cannot wrap a sum across lines.
const NO_BREAK = String.fromCharCode(160);

export function formatAmount(amount: Amount, language: Language): string {
  if (!Number.isSafeInteger(amount) || amount < 0) {
    throw new Error(`Cannot print ${amount} as an Amount`);
  }
  return language === 'hu'
    ? `${groupThousands(amount, NO_BREAK)}${NO_BREAK}Ft`
    : `HUF${NO_BREAK}${groupThousands(amount, ',')}`;
}

function groupThousands(amount: Amount, separator: string): string {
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

/** Prints the calendar date of a Demo day, counting from the engine's start date. */
export function formatDay(startDate: string, day: Day, language: Language): string {
  const { year, month, dayOfMonth } = civilFromDays(daysFromCivil(parseStartDate(startDate)) + day);
  return language === 'hu'
    ? `${year}. ${HU_MONTHS[month - 1]} ${dayOfMonth}.`
    : `${dayOfMonth} ${EN_MONTHS[month - 1]} ${year}`;
}

interface CivilDate {
  year: number;
  month: number;
  dayOfMonth: number;
}

/** Throws unless the text is a real calendar date written as YYYY-MM-DD. */
export function parseStartDate(text: string): CivilDate {
  const match = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(text);
  if (match) {
    const date = { year: Number(match[1]), month: Number(match[2]), dayOfMonth: Number(match[3]) };
    const roundTrip = civilFromDays(daysFromCivil(date));
    if (roundTrip.year === date.year && roundTrip.month === date.month && roundTrip.dayOfMonth === date.dayOfMonth) {
      return date;
    }
  }
  throw new Error(`startDate must be a real date written as YYYY-MM-DD, got "${text}"`);
}

// Proleptic Gregorian day numbers (days since 1970-01-01), after Howard Hinnant's
// "chrono-compatible low-level date algorithms". Pure integer arithmetic.
function daysFromCivil({ year, month, dayOfMonth }: CivilDate): number {
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yearOfEra = y - era * 400;
  const shiftedMonth = (month + 9) % 12;
  const dayOfYear = Math.floor((153 * shiftedMonth + 2) / 5) + dayOfMonth - 1;
  const dayOfEra = yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
  return era * 146097 + dayOfEra - 719468;
}

function civilFromDays(days: number): CivilDate {
  const z = days + 719468;
  const era = Math.floor(z / 146097);
  const dayOfEra = z - era * 146097;
  const yearOfEra = Math.floor(
    (dayOfEra - Math.floor(dayOfEra / 1460) + Math.floor(dayOfEra / 36524) - Math.floor(dayOfEra / 146096)) / 365,
  );
  const dayOfYear = dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
  const shiftedMonth = Math.floor((5 * dayOfYear + 2) / 153);
  const dayOfMonth = dayOfYear - Math.floor((153 * shiftedMonth + 2) / 5) + 1;
  const month = shiftedMonth < 10 ? shiftedMonth + 3 : shiftedMonth - 9;
  const year = yearOfEra + era * 400 + (month <= 2 ? 1 : 0);
  return { year, month, dayOfMonth };
}
