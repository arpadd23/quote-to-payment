import { describe, expect, it } from 'vitest';
import { segmentsOf, templateOf } from './message-template';

const LF = String.fromCharCode(10);

describe('segmentsOf', () => {
  it('splits a Wording into words and the slots code fills', () => {
    const body = ['Munka: klíma', 'Bruttó összeg: {grossAmount}', 'Köszönjük.'].join(LF);
    expect(segmentsOf(body, { grossAmount: '462 915 Ft' })).toEqual([
      { kind: 'text', text: `Munka: klíma${LF}Bruttó összeg: ` },
      { kind: 'slot', name: 'grossAmount', value: '462 915 Ft' },
      { kind: 'text', text: `${LF}Köszönjük.` },
    ]);
  });

  it('drops the date’s own period before a sentence period, as the core does when it fills slots', () => {
    expect(segmentsOf('Határidő: {dueDate}.', { dueDate: '2026. június 9.' })).toEqual([
      { kind: 'text', text: 'Határidő: ' },
      { kind: 'slot', name: 'dueDate', value: '2026. június 9' },
      { kind: 'text', text: '.' },
    ]);
  });

  it('keeps a slot the core gave no value for, so the screen can show it plainly', () => {
    expect(segmentsOf('{invoiceNumber}', {})).toEqual([{ kind: 'slot', name: 'invoiceNumber' }]);
  });
});

describe('templateOf', () => {
  it('turns edited segments back into a Wording body with the same slots', () => {
    const body = `Tisztelt Hölgyem/Uram!${LF}${LF}Összeg: {outstandingAmount}, határidő {dueDate}.`;
    const segments = segmentsOf(body, { outstandingAmount: '1 Ft', dueDate: '2026. június 9.' });
    expect(templateOf(segments)).toBe(body);
  });
});
