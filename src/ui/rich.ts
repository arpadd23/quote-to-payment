// Sentences on the page mix words with numbers the code owns. A sentence is built as a list
// of parts: plain text, or a value that prints in Plex Mono. Interface strings hold the
// sentence as a template with named places in curly braces.

export type Part = string | { mono: string };

const PLACE = /[{]([a-zA-Z]+)[}]/g;

/** Fills a template's places. A place without a value is a bug in the strings, so it throws. */
export function fill(template: string, values: Readonly<Record<string, Part | readonly Part[]>>): Part[] {
  const parts: Part[] = [];
  let last = 0;
  for (const match of template.matchAll(PLACE)) {
    const name = match[1] ?? '';
    const value = values[name];
    if (value === undefined) throw new Error(`No value for {${name}} in "${template}"`);
    if (match.index > last) parts.push(template.slice(last, match.index));
    if (Array.isArray(value)) parts.push(...(value as readonly Part[]));
    else parts.push(value as Part);
    last = match.index + match[0].length;
    // "Kft." or "június 2." before the sentence's own period: written Hungarian keeps one.
    const inserted = parts[parts.length - 1];
    if (inserted !== undefined && textOf(inserted).endsWith('.') && template[last] === '.') last += 1;
  }
  if (last < template.length) parts.push(template.slice(last));
  return mergeText(parts);
}

function textOf(part: Part): string {
  return typeof part === 'string' ? part : part.mono;
}

/** The names of the places in a template, in order. */
export function placesOf(template: string): string[] {
  return [...template.matchAll(PLACE)].map((match) => match[1] ?? '');
}

export function plainText(parts: readonly Part[]): string {
  return parts.map((part) => (typeof part === 'string' ? part : part.mono)).join('');
}

export function mono(text: string): Part {
  return { mono: text };
}

/**
 * A run of digits, and only the digits: the period of a Hungarian ordinal ("2. nap") stays in
 * the sans, since in Plex Mono it takes a whole digit cell and reads "2 . nap".
 */
const NUMBER = /[0-9]+/g;

/**
 * A fixed line of copy with its numbers in mono: the Demo day in "A demóban: 2. nap". For a
 * line whose only numbers are ones the code owns; prose that states a rule keeps its numbers
 * in the sans.
 */
export function monoNumbers(text: string): Part[] {
  const parts: Part[] = [];
  let last = 0;
  for (const match of text.matchAll(NUMBER)) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    parts.push(mono(match[0]));
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

function mergeText(parts: Part[]): Part[] {
  const merged: Part[] = [];
  for (const part of parts) {
    const previous = merged[merged.length - 1];
    if (typeof part === 'string' && typeof previous === 'string') merged[merged.length - 1] = previous + part;
    else if (part !== '') merged.push(part);
  }
  return merged;
}
