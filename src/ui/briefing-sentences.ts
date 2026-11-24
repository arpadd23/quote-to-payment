// "Yesterday in sentences with numbers": one sentence for each thing that happened, in the
// order money travels, and nothing for what did not happen.

import { formatAmount } from './format';
import type { BriefingData, Language, Tally } from './model';
import { fill, mono, type Part } from './rich';
import { strings, type Plural } from './strings';

type Yesterday = BriefingData['yesterday'];
type Key = keyof Yesterday;

const ORDER: Key[] = [
  'quotesSent',
  'nudgesSent',
  'repliesReceived',
  'quotesWon',
  'quotesLost',
  'quotesExpired',
  'invoicesIssued',
  'remindersSent',
  'paymentsReceived',
];

export function yesterdaySentences(yesterday: Yesterday, lang: Language): Part[][] {
  const t = strings[lang].briefing.yesterday;
  const sentences: Part[][] = [];
  for (const key of ORDER) {
    const value: number | Tally = yesterday[key];
    const count = typeof value === 'number' ? value : value.count;
    if (count === 0) continue;
    const template = (t[key] as Plural)(count);
    const values: Record<string, Part> = { n: mono(String(count)) };
    if (typeof value !== 'number') values['amount'] = mono(formatAmount(value.amount, lang));
    sentences.push(fill(template, values));
  }
  return sentences;
}
