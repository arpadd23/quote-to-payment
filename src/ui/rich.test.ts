import { describe, expect, it } from 'vitest';
import { fill, mono, monoNumbers, placesOf, plainText } from './rich';

describe('fill', () => {
  it('puts text and mono values into the places of a template', () => {
    expect(fill('Kiment {customer} részére: {amount}.', { customer: 'Pálfi Gedeon', amount: mono('1 Ft') })).toEqual([
      'Kiment Pálfi Gedeon részére: ',
      { mono: '1 Ft' },
      '.',
    ]);
  });

  it('splices in a list of parts', () => {
    expect(fill('Vár: {what}!', { what: ['a ', mono('2'), ' b'] })).toEqual(['Vár: a ', { mono: '2' }, ' b!']);
  });

  it('keeps a single period when a value already ends with one', () => {
    expect(plainText(fill('Címzett: {customer}.', { customer: 'Rézkapu Könyvelőiroda Bt.' }))).toBe(
      'Címzett: Rézkapu Könyvelőiroda Bt.',
    );
    expect(plainText(fill('Határidő: {due}.', { due: mono('2026. június 9.') }))).toBe('Határidő: 2026. június 9.');
    expect(plainText(fill('{customer}, és', { customer: 'Bt.' }))).toBe('Bt., és');
  });

  it('throws when a place has no value, because that is a bug in the strings', () => {
    expect(() => fill('{missing}', {})).toThrow();
  });

  it('lists the places of a template', () => {
    expect(placesOf('{n} árajánlat, összesen {amount}.')).toEqual(['n', 'amount']);
  });
});

describe('monoNumbers', () => {
  it('sets the Demo day of a fixed line in mono, only its digits: a Hungarian ordinal’s period stays in the sans', () => {
    // In Plex Mono the period takes a whole digit cell and reads "2 . nap".
    expect(monoNumbers('A demóban: 2. nap')).toEqual(['A demóban: ', { mono: '2' }, '. nap']);
    expect(monoNumbers('Demóadat · 13. nap')).toEqual(['Demóadat · ', { mono: '13' }, '. nap']);
    expect(monoNumbers('In the demo: day 12')).toEqual(['In the demo: day ', { mono: '12' }]);
    expect(monoNumbers('Demo data, translated from Hungarian · day 3')).toEqual(['Demo data, translated from Hungarian · day ', { mono: '3' }]);
  });

  it('leaves a sentence’s own full stop after a number in the sans', () => {
    expect(monoNumbers('Az első nap 1.')).toEqual(['Az első nap ', { mono: '1' }, '.']);
  });

  it('leaves a line without a number as one piece of text', () => {
    expect(monoNumbers('A demóban: minden reggel')).toEqual(['A demóban: minden reggel']);
  });
});
