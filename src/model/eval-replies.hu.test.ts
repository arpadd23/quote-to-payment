import { describe, expect, it } from 'vitest';
import { cast } from '../demo/cast';
import { EVAL_REPLIES_HU } from './eval-replies.hu';

const castTexts = cast.quotes.flatMap((quote) => quote.replies.map((reply) => reply.text));
const squash = (text: string) => text.toLowerCase().split(/[^a-záéíóöőúüű]+/u).filter(Boolean).join(' ');

describe('the Hungarian evaluation set', () => {
  it('has at least seventy labelled Replies with unique ids and texts', () => {
    expect(EVAL_REPLIES_HU.length).toBeGreaterThanOrEqual(70);
    expect(new Set(EVAL_REPLIES_HU.map((item) => item.id)).size).toBe(EVAL_REPLIES_HU.length);
    expect(new Set(EVAL_REPLIES_HU.map((item) => squash(item.text))).size).toBe(EVAL_REPLIES_HU.length);
  });

  it('shares no text with the Cast, not even inside a longer message', () => {
    for (const item of EVAL_REPLIES_HU) {
      for (const text of castTexts) {
        expect(squash(item.text).includes(squash(text)), item.id).toBe(false);
        expect(squash(text).includes(squash(item.text)), item.id).toBe(false);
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

  it('gives every item a note and a job title', () => {
    for (const item of EVAL_REPLIES_HU) {
      expect(item.note.trim().length, item.id).toBeGreaterThan(15);
      expect(item.quoteTitle.trim().length, item.id).toBeGreaterThan(5);
      expect(item.text.trim().length, item.id).toBeGreaterThan(0);
    }
  });
});
