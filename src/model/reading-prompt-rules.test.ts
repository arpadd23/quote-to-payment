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

// ADR 0004 and ADR 0005: no Reading acts on its own; a person at the company confirms an accept
// and a decline. The two earlier wordings, which said the program acts alone after a decline
// (and, before ADR 0004, after an accept too), must not come back.
describe('the Reading prompt says that a person at the company confirms an accept and a decline', () => {
  it.each([
    [
      'en',
      'After an accept or a decline a person at the company confirms it, and only then is the quote won or lost; the other kinds are decided by a person at the company too.',
      ['After a decline the program acts on its own', 'After accept and decline the program acts on its own'],
    ],
    [
      'hu',
      'Az accept és a decline után a cég egyik munkatársa megerősíti a döntést, és az ajánlat csak ezután számít megnyertnek vagy elveszettnek; a többi fajtát is a cég munkatársa dönti el.',
      ['A decline után a program magától lép', 'Az accept és a decline után a program magától lép'],
    ],
  ] as const)('%s: only a person at the company makes the Quote won or lost, and the program never acts alone after a Reading', (language, rule, gone) => {
    const { system } = readingPrompt({ replyText: 'Elfogadjuk.', quoteTitle: 'egy split klíma telepítése', language });
    expect(system).toContain(rule);
    for (const old of gone) expect(system).not.toContain(old);
  });
});
