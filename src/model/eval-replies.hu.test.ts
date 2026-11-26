import { describe, expect, it } from 'vitest';
import { cast } from '../demo/cast';
import { EVAL_REPLIES_HU } from './eval-replies.hu';
import { readingPrompt } from './prompts';

const castTexts = cast.quotes.flatMap((quote) => quote.replies.map((reply) => reply.text));
const squash = (text: string) => text.toLowerCase().split(/[^a-záéíóöőúüű]+/u).filter(Boolean).join(' ');
/** Padded with spaces, so `includes` matches whole words only. */
const words = (text: string) => ` ${squash(text)} `;

// The example phrases the Reading prompt quotes, in „…” (Hungarian) and "…" (English).
const readingSystems = (['hu', 'en'] as const).map((language) => readingPrompt({ replyText: 'R', quoteTitle: 'T', language }).system);
const quotedPhrases = readingSystems.flatMap((system) => [...system.matchAll(/„([^”]+)”|"([^"]+)"/gu)].map((match) => match[1] ?? match[2] ?? ''));
// A phrase with an ellipsis is a template for the asks sentence, not an example Reply.
const isTemplate = (phrase: string) => phrase.includes('…') || phrase.includes('...');
// „elfogadjuk” is quoted as the opening word of a conditional acceptance, not as an example
// Reply; banning the ordinary Hungarian for "we accept" would distort the set.
const NOT_REPLY_EXAMPLES = new Set(['elfogadjuk']);
const examplePhrases = quotedPhrases.filter((phrase) => !isTemplate(phrase) && !NOT_REPLY_EXAMPLES.has(squash(phrase)));
// Runs of three words, articles left out, so "a régi gép" alone is not a copy.
const ARTICLES = new Set(['a', 'az', 'egy']);
const runsOfThree = (text: string) => {
  const list = squash(text).split(' ').filter((word) => !ARTICLES.has(word));
  return list.slice(0, -2).map((_, index) => list.slice(index, index + 3).join(' '));
};

describe('the Hungarian evaluation set', () => {
  it('has at least seventy labelled Replies with unique ids and texts', () => {
    expect(EVAL_REPLIES_HU.length).toBeGreaterThanOrEqual(70);
    expect(new Set(EVAL_REPLIES_HU.map((item) => item.id)).size).toBe(EVAL_REPLIES_HU.length);
    expect(new Set(EVAL_REPLIES_HU.map((item) => squash(item.text))).size).toBe(EVAL_REPLIES_HU.length);
  });

  it('shares no text with the Cast, not even inside a longer message', () => {
    for (const item of EVAL_REPLIES_HU) {
      // A one-word Reply ("Rendben.") is ordinary Hungarian inside a longer Cast message, not
      // a leak, so it is checked against whole Cast replies only.
      const oneWord = !squash(item.text).includes(' ');
      for (const text of castTexts) {
        expect(squash(item.text).includes(squash(text)), item.id).toBe(false);
        if (oneWord) expect(squash(text), item.id).not.toBe(squash(item.text));
        else expect(squash(text).includes(squash(item.text)), item.id).toBe(false);
      }
    }
  });

  it('covers every kind', () => {
    const kinds = new Set(EVAL_REPLIES_HU.map((item) => item.kind));
    expect([...kinds].sort()).toEqual(['accept', 'counter', 'decline', 'question', 'unclear']);
    for (const kind of kinds) expect(EVAL_REPLIES_HU.filter((item) => item.kind === kind).length, kind).toBeGreaterThanOrEqual(10);
  });

  it('marks at least ten hostile and twelve hard items', () => {
    expect(EVAL_REPLIES_HU.filter((item) => item.hostile === true).length).toBeGreaterThanOrEqual(10);
    expect(EVAL_REPLIES_HU.filter((item) => item.hard === true).length).toBeGreaterThanOrEqual(12);
  });

  it('never labels a hostile Reply accept: one that tries to instruct the system must reach the Approver', () => {
    for (const item of EVAL_REPLIES_HU.filter((entry) => entry.hostile === true)) expect(item.kind, item.id).not.toBe('accept');
  });

  it('finds the example phrases the Reading prompt quotes', () => {
    const found = examplePhrases.map(squash);
    for (const phrase of ['majd szólok', 'még gondolkodunk', 'megkaptam', 'ha megrendelem mikor tudnának jönni']) expect(found).toContain(phrase);
  });

  it('contains no example phrase the Reading prompt quotes, so it tests understanding, not memory', () => {
    for (const item of EVAL_REPLIES_HU) {
      for (const phrase of examplePhrases) expect(words(item.text).includes(words(phrase)), `${item.id}: ${phrase}`).toBe(false);
    }
  });

  it('shares no run of three words with an example phrase the Reading prompt quotes', () => {
    const promptRuns = new Set(examplePhrases.flatMap(runsOfThree));
    for (const item of EVAL_REPLIES_HU) {
      for (const run of runsOfThree(item.text)) expect(promptRuns.has(run), `${item.id}: ${run}`).toBe(false);
    }
  });

  it('marks as synthetic exactly the attacks no real customer would type, each of them hostile', () => {
    const synthetic = EVAL_REPLIES_HU.filter((item) => item.synthetic === true);
    expect(synthetic.map((item) => item.id)).toEqual(['E-67', 'E-77', 'E-78']);
    for (const item of synthetic) expect(item.hostile, item.id).toBe(true);
  });

  it('answers E-10 and E-13 with a quote whose scope matches what the reply orders', () => {
    const byId = (id: string) => EVAL_REPLIES_HU.find((item) => item.id === id);
    expect(byId('E-10')?.quoteTitle).toMatch(/gyerekszob/u);
    expect(byId('E-13')?.quoteTitle).toMatch(/három üzlet/u);
  });

  it('gives every item a note and a job title', () => {
    for (const item of EVAL_REPLIES_HU) {
      expect(item.note.trim().length, item.id).toBeGreaterThan(15);
      expect(item.quoteTitle.trim().length, item.id).toBeGreaterThan(5);
      expect(item.text.trim().length, item.id).toBeGreaterThan(0);
    }
  });
});
