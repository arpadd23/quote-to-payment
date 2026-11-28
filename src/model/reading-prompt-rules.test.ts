// Added by the mutation audit of 2026-11-26. The brief's rule "an accept that carries any
// condition is a counter" lives in only one place: the Reading prompt, since the core acts on
// the kind the Model returns. Rewording the accept line to drop "without any condition"
// changed nothing any test looked at (at the time the committed recording was a placeholder,
// so its prompt-version check did not run). These tests pin the rule's sentences in both languages.

import { describe, expect, it } from 'vitest';
import type { Language } from '../core/index';
import { readingPrompt } from './prompts';

const NL = String.fromCharCode(10);

function kindLine(language: Language, kind: string): string {
  const { system } = readingPrompt({ replyText: 'Elfogadjuk.', quoteTitle: 'egy split klíma telepítése', language });
  const line = system.split(NL).find((candidate) => candidate.startsWith(`- ${kind}:`));
  if (line === undefined) throw new Error(`the ${language} Reading prompt has no line for ${kind}`);
  return line;
}

describe('the Reading prompt carries the rule that a conditional accept is a counter', () => {
  it.each([
    ['en', 'without any condition', 'Every conditional acceptance is a counter'],
    ['hu', 'feltétel nélkül', 'Minden feltételes elfogadás counter'],
  ] as const)('%s: accept only without condition, and every conditional acceptance is a counter', (language, acceptWords, counterWords) => {
    expect(kindLine(language, 'accept')).toContain(acceptWords);
    expect(kindLine(language, 'counter')).toContain(counterWords);
  });
});

// ADR 0004: only a decline acts on its own; an accept waits for a person at the company.
describe('the Reading prompt says what happens after a decline and after an accept', () => {
  it.each([
    [
      'en',
      'After a decline the program acts on its own: it marks the quote lost, which closes it.',
      'After an accept a person at the company confirms it, and only then is the quote won',
      'After accept and decline the program acts on its own',
    ],
    [
      'hu',
      'A decline után a program magától lép: elveszettnek jelöli, és ezzel lezárja az ajánlatot.',
      'Az accept után a cég egyik munkatársa megerősíti az elfogadást, és az ajánlat csak ezután számít megnyertnek',
      'Az accept és a decline után a program magától lép',
    ],
  ] as const)('%s: a decline closes the Quote by itself, and a person confirms an accept before the Quote is won', (language, declineWords, acceptWords, oldWords) => {
    const { system } = readingPrompt({ replyText: 'Elfogadjuk.', quoteTitle: 'egy split klíma telepítése', language });
    expect(system).toContain(declineWords);
    expect(system).toContain(acceptWords);
    expect(system).not.toContain(oldWords);
  });
});
