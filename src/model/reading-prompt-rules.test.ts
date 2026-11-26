// Added by the mutation audit of 2026-11-26. The brief's rule "an accept that carries any
// condition is a counter" lives in only one place: the Reading prompt, since the core acts on
// the kind the Model returns. Rewording the accept line to drop "without any condition"
// changed nothing any test looked at (the committed recording is a placeholder, so its
// prompt-version check does not run). These tests pin the rule's sentences in both languages.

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
