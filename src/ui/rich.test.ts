import { describe, expect, it } from 'vitest';
import { fill, mono, placesOf, plainText } from './rich';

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
