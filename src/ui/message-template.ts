// A message on screen is drawn from its Wording: words the model (or the Approver) wrote, and
// slots the core filled from the Ledger. Keeping the two apart is what lets the message box
// mark every inserted value, and lets the editor keep those values fixed.

import type { SlotName } from './model';

export type Segment = { kind: 'text'; text: string } | { kind: 'slot'; name: string; value?: string };

const SLOT = /[{]([a-zA-Z]+)[}]/g;

export function segmentsOf(template: string, slots: Partial<Record<SlotName, string>>): Segment[] {
  const segments: Segment[] = [];
  let last = 0;
  for (const match of template.matchAll(SLOT)) {
    const name = match[1] ?? '';
    if (match.index > last) segments.push({ kind: 'text', text: template.slice(last, match.index) });
    last = match.index + match[0].length;
    const raw = (slots as Record<string, string | undefined>)[name];
    if (raw === undefined) {
      segments.push({ kind: 'slot', name });
      continue;
    }
    // The same rule as the core's fillSlots: a Hungarian date ends in a period, and so does a
    // sentence that ends with one; the value gives up its own.
    const value = template[last] === '.' && raw.endsWith('.') ? raw.slice(0, -1) : raw;
    segments.push({ kind: 'slot', name, value });
  }
  if (last < template.length) segments.push({ kind: 'text', text: template.slice(last) });
  return segments;
}

export function templateOf(segments: readonly Segment[]): string {
  return segments.map((segment) => (segment.kind === 'text' ? segment.text : `{${segment.name}}`)).join('');
}
