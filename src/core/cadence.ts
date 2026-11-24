import type { Category, MessagePurpose, Rules } from './types';

/**
 * The latest 1-based step due after `daysSince` days, given the day each step comes due, or
 * undefined if none is due yet. Returning only the latest is the catch-up rule, for Nudges
 * and Reminders alike: earlier steps that were never handled stay unhandled for good.
 */
export function latestDueStep(daysSince: number, stepDays: readonly number[]): number | undefined {
  let latest: number | undefined;
  stepDays.forEach((dueAfter, index) => {
    if (daysSince >= dueAfter) latest = index + 1;
  });
  return latest;
}

export function quoteHasExpired(daysSinceSent: number, rules: Rules): boolean {
  return daysSinceSent >= rules.quoteExpiresAfterDays;
}

/** The once-only key. It names what the message is about, its purpose and its step, nothing else. */
export function messageKey(purpose: MessagePurpose, about: string, step: number): string {
  return `${purpose}:${about}:${step}`;
}

export function categoryOf(purpose: MessagePurpose, step: number): Category {
  const category = `${purpose}-${step}`;
  if (!isCategory(category)) throw new Error(`No Category for ${purpose} step ${step}`);
  return category;
}

export const CATEGORIES: readonly Category[] = ['nudge-1', 'nudge-2', 'nudge-3', 'reminder-1', 'reminder-2'];

export function isCategory(value: string): value is Category {
  return (CATEGORIES as readonly string[]).includes(value);
}
