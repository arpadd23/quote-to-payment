import type { Rules } from './types';

export const DEFAULT_RULES: Rules = {
  nudgeDays: [2, 5, 10],
  quoteExpiresAfterDays: 30,
  vatPercent: 27,
  paymentTermDays: 8,
  reminderDaysPastDue: [3, 7],
  escalateDaysPastDue: 14,
  cleanApprovalsToPromote: 5,
};

/** Merges overrides onto the defaults and refuses rules the engine could not honour. */
export function resolveRules(overrides: Partial<Rules> = {}): Rules {
  const rules: Rules = { ...DEFAULT_RULES, ...withoutUndefined(overrides) };

  // There are exactly three Nudge Categories and two Reminder Categories, so a further step
  // would have no Approval line.
  checkSteps('nudgeDays', rules.nudgeDays, 'one to three', 3);
  checkSteps('reminderDaysPastDue', rules.reminderDaysPastDue, 'one or two', 2);
  if (!Number.isInteger(rules.quoteExpiresAfterDays) || rules.quoteExpiresAfterDays < 1) {
    throw new Error(`rules.quoteExpiresAfterDays must be a whole number of days, got ${rules.quoteExpiresAfterDays}`);
  }
  // Integer percent keeps VAT rounding in exact integer arithmetic (see money.ts).
  if (!Number.isInteger(rules.vatPercent) || rules.vatPercent < 0) {
    throw new Error(`rules.vatPercent must be a whole, non-negative percent, got ${rules.vatPercent}`);
  }
  if (!Number.isInteger(rules.paymentTermDays) || rules.paymentTermDays < 0) {
    throw new Error(`rules.paymentTermDays must be a whole, non-negative number of days, got ${rules.paymentTermDays}`);
  }
  // From the escalation day on no Reminder goes out, so a Reminder step at or after it
  // could never be sent.
  const lastReminderDay = rules.reminderDaysPastDue[rules.reminderDaysPastDue.length - 1] ?? 0;
  if (!Number.isInteger(rules.escalateDaysPastDue) || rules.escalateDaysPastDue <= lastReminderDay) {
    throw new Error(
      `rules.escalateDaysPastDue must be a whole number of days after the last Reminder day, got ${rules.escalateDaysPastDue}`,
    );
  }
  // Zero would offer Promotion before the Approver had approved anything at all.
  if (!Number.isInteger(rules.cleanApprovalsToPromote) || rules.cleanApprovalsToPromote < 1) {
    throw new Error(`rules.cleanApprovalsToPromote must be a whole number of at least 1, got ${rules.cleanApprovalsToPromote}`);
  }
  return rules;
}

function checkSteps(name: string, days: readonly number[], howMany: string, most: number): void {
  if (days.length < 1 || days.length > most) {
    throw new Error(`rules.${name} must have ${howMany} steps, got ${days.length}`);
  }
  days.forEach((day, index) => {
    if (!Number.isInteger(day) || day < 1) {
      throw new Error(`rules.${name} must be whole days of at least 1, got ${day}`);
    }
    const previous = days[index - 1];
    if (previous !== undefined && day <= previous) {
      throw new Error(`rules.${name} must be strictly increasing`);
    }
  });
}

function withoutUndefined(overrides: Partial<Rules>): Partial<Rules> {
  return Object.fromEntries(Object.entries(overrides).filter(([, value]) => value !== undefined));
}
