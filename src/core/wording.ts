// What a Wording may contain, and how the core turns one into the text that is sent.
// The model writes words; every Amount and date enters through a slot filled here (ADR 0001).

import { findClaim } from './claim-rules';
import { allowedTokensOf, findNumberOfItsOwn } from './number-guard';
import type { MessagePurpose, SlotName, Slots, Wording, WordingCheck, WordingRequest } from './types';

const KNOWN_SLOTS: readonly SlotName[] = ['grossAmount', 'outstandingAmount', 'quoteDate', 'dueDate', 'daysOverdue', 'invoiceNumber'];

const SLOTS_ALLOWED: Record<MessagePurpose, readonly SlotName[]> = {
  nudge: ['grossAmount', 'quoteDate'],
  reminder: ['outstandingAmount', 'grossAmount', 'dueDate', 'daysOverdue', 'invoiceNumber'],
};

/**
 * The slots a Wording of each purpose must carry, in the subject or the body, so the customer
 * always gets the facts that matter: a Reminder names what is still to pay, never only the
 * gross. When several are missing, checkWording names the first in this order.
 */
export const REQUIRED_SLOTS: Readonly<Record<MessagePurpose, readonly SlotName[]>> = {
  nudge: ['quoteDate', 'grossAmount'],
  reminder: ['invoiceNumber', 'outstandingAmount', 'dueDate', 'daysOverdue'],
};

export type SlotValues = Readonly<Partial<Record<SlotName, string>>>;

const SLOT_PATTERN = /[{]([^{}]*)[}]/g;

/**
 * The single gate every Wording passes before it is filled, whoever wrote it: the Model,
 * or the Approver through an edit. A failure is never fatal for a due message; the caller
 * falls back to the standard Wording and asks the Approver.
 *
 * The request says which slots the purpose allows and requires, which claims it may not
 * make, and which words the core itself puts into a message (the customer name and the job
 * title), which the Number guard and the claim rules let through.
 */
export function checkWording(wording: Wording, request: WordingRequest): WordingCheck {
  const texts = [wording.subject, wording.body];
  for (const text of texts) {
    if (text.trim() === '') return { ok: false, problem: { code: 'empty', found: '' } };
    for (const match of text.matchAll(SLOT_PATTERN)) {
      const name = match[1] ?? '';
      if (!isKnownSlot(name)) return { ok: false, problem: { code: 'unknown-slot', found: match[0] } };
      if (!SLOTS_ALLOWED[request.purpose].includes(name)) {
        return { ok: false, problem: { code: 'slot-not-allowed', found: match[0] } };
      }
    }
    // A stray brace would reach the customer verbatim and usually means a slot was mistyped.
    const stray = [...text.replace(SLOT_PATTERN, '')].find((ch) => ch === '{' || ch === '}');
    if (stray !== undefined) return { ok: false, problem: { code: 'unmatched-brace', found: stray } };
  }

  const allowed = allowedTokensOf([request.customer.name, request.jobTitle]);
  // A slot becomes a gap, not nothing, so the words on either side of it stay apart.
  const withoutSlots = texts.map((text) => text.replace(SLOT_PATTERN, ' '));
  for (const text of withoutSlots) {
    const problem = findNumberOfItsOwn(text, allowed);
    if (problem !== undefined) return { ok: false, problem };
  }
  // The claim rules report something written in the text, as the Number guard does.
  for (const text of withoutSlots) {
    const problem = findClaim(text, request.purpose, allowed);
    if (problem !== undefined) return { ok: false, problem };
  }

  // Last, so a Wording that breaks an earlier rule is still named by that rule.
  const used = new Set(texts.flatMap((text) => [...text.matchAll(SLOT_PATTERN)].map((match) => match[1] ?? '')));
  const missing = REQUIRED_SLOTS[request.purpose].find((name) => !used.has(name));
  if (missing !== undefined) return { ok: false, problem: { code: 'missing-slot', found: `{${missing}}` } };
  return { ok: true };
}

/**
 * Fills every slot and reports what went into each one the Wording uses. Call only with a
 * Wording that passed checkWording for the same purpose.
 */
export function fillSlots(wording: Wording, values: SlotValues): { filled: Wording; slots: Slots } {
  const slots: Partial<Record<SlotName, string>> = {};
  const fill = (text: string) =>
    text.replace(SLOT_PATTERN, (_whole, name: string, offset: number) => {
      if (!isKnownSlot(name)) throw new Error(`Unknown slot {${name}}`);
      const value = values[name];
      if (value === undefined) throw new Error(`No value for slot {${name}}`);
      // Recorded as formatted, before any period is dropped below: the screen marks the value.
      slots[name] = value;
      // A Hungarian date ends in a period ("2026. június 3."), and so does a sentence that
      // ends with one; written Hungarian keeps a single period, so the value gives up its own.
      const followedByPeriod = text[offset + name.length + 2] === '.';
      return followedByPeriod && value.endsWith('.') ? value.slice(0, -1) : value;
    });
  const filled = { subject: fill(wording.subject), body: fill(wording.body) };
  return { filled, slots };
}

const LINE_BREAK = String.fromCharCode(10);

/**
 * Puts the signature under a filled body after exactly one blank line. Trailing blank lines
 * in the Wording are dropped first, so the gap does not depend on how the Wording ended.
 */
export function signBody(body: string, signature: string): string {
  return body.trimEnd() + LINE_BREAK + LINE_BREAK + signature;
}

/** A Model is a port; what it returns is checked like any outside input. */
export function isWording(value: unknown): value is Wording {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate['subject'] === 'string' && typeof candidate['body'] === 'string';
}

function isKnownSlot(name: string): name is SlotName {
  return (KNOWN_SLOTS as readonly string[]).includes(name);
}
