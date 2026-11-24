import { describe, expect, it } from 'vitest';
import { placesOf } from './rich';
import { strings } from './strings';

type Leaf = { path: string; value: unknown };

function leaves(node: unknown, path = ''): Leaf[] {
  if (typeof node === 'object' && node !== null) {
    return Object.entries(node).flatMap(([key, value]) => leaves(value, path ? `${path}.${key}` : key));
  }
  return [{ path, value: node }];
}

/** A Plural is checked with the counts that pick different forms. */
function textsOf(value: unknown): string[] {
  if (typeof value === 'function') return [0, 1, 2, 5].map((n) => (value as (n: number) => string)(n));
  return [value as string];
}

const hu = leaves(strings.hu);
const en = leaves(strings.en);

describe('strings', () => {
  it('has the same keys in both languages', () => {
    expect(hu.map((leaf) => leaf.path)).toEqual(en.map((leaf) => leaf.path));
  });

  it('has no empty value in either language', () => {
    for (const leaf of [...hu, ...en]) {
      for (const text of textsOf(leaf.value)) {
        expect(typeof text, leaf.path).toBe('string');
        expect(text.trim(), leaf.path).not.toBe('');
      }
    }
  });

  it('uses the same places in a template in both languages', () => {
    for (const [index, leaf] of hu.entries()) {
      const other = en[index];
      if (!other) throw new Error(`No English for ${leaf.path}`);
      const huPlaces = textsOf(leaf.value).map((text) => [...new Set(placesOf(text))].sort());
      const enPlaces = textsOf(other.value).map((text) => [...new Set(placesOf(text))].sort());
      expect(enPlaces, leaf.path).toEqual(huPlaces);
    }
  });

  it('has no digit inside a sentence, except where the plan words it so', () => {
    // Numbers belong in places, filled by code. The two exceptions are fixed examples.
    const allowed = new Set([
      'proposals.reply.agreedInvalid',
      'closing.restartHint',
    ]);
    for (const leaf of [...hu, ...en]) {
      if (allowed.has(leaf.path)) continue;
      for (const text of textsOf(leaf.value)) expect(/[0-9]/.test(text), `${leaf.path}: ${text}`).toBe(false);
    }
  });

  it('uses the page plan wording for the actions', () => {
    expect(strings.hu.header.nextDay).toBe('Következő nap');
    expect(strings.hu.header.restart).toBe('Újrakezdés');
    expect(strings.hu.header.autoplay).toBe('Lejátszás magától');
    expect(strings.hu.proposals.send.approve).toBe('Jóváhagyom és elküldöm');
    expect(strings.hu.proposals.send.edit).toBe('Szerkesztem');
    expect(strings.hu.proposals.send.reject).toBe('Nem küldöm');
    expect(strings.hu.proposals.reply.win).toBe('Megnyertük');
    expect(strings.hu.proposals.reply.lose).toBe('Elveszett');
    expect(strings.hu.proposals.reply.keepOpen).toBe('Nyitva marad');
    expect(strings.hu.proposals.empty).toBe('Ma nincs mit jóváhagynod. Nyomd meg a Következő nap gombot.');
  });
});
