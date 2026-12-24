import {
  clampDayOfMonth,
  getDayOfWeekISO,
  listDateRange,
  parseISODateParts,
  toYearMonth,
  type ISODateString,
} from '@/domain/dates';
import type { RecurringRule } from '@/domain/models';
import { assertIntegerCents, type Cents } from '@/domain/money';

export interface ProjectedRecurringOccurrence {
  ruleId: string;
  title: string;
  type: 'income' | 'expense';
  amountCents: Cents;
  date: ISODateString;
  cycleKey: string;
  isSettled: boolean;
}

export interface ExpandRecurringOptions {
  /**
   * When `false` (default), occurrences already recorded in `rule.settledCycles`
   * are excluded to prevent double-counting in balance projections (US-03).
   */
  includeSettled?: boolean;
}

/**
 * Returns the cycle settlement key for a recurring rule occurrence on `date`:
 * - Monthly rules use `'YYYY-MM'`
 * - Weekly rules use `'YYYY-MM-DD'`
 */
export function getCycleKeyForRule(rule: RecurringRule, date: ISODateString): string {
  return rule.frequency === 'monthly' ? toYearMonth(date) : date;
}

/**
 * Checks whether an active or inactive recurring rule falls on `date`,
 * applying US-03 short-month clamping (days 29..31 -> last valid day of shorter months).
 */
export function doesRuleOccurOnDate(rule: RecurringRule, date: ISODateString): boolean {
  if (rule.frequency === 'monthly') {
    if (rule.dayOfMonth === undefined) {
      return false;
    }
    const { year, month, day } = parseISODateParts(date);
    return day === clampDayOfMonth(year, month, rule.dayOfMonth);
  }

  if (rule.dayOfWeek === undefined) {
    return false;
  }
  return getDayOfWeekISO(date) === rule.dayOfWeek;
}

/**
 * Expands active recurring rules into concrete dated occurrences across `[startDate, endDate]`.
 */
export function expandRecurringRules(
  rules: readonly RecurringRule[],
  startDate: ISODateString,
  endDate: ISODateString,
  options: ExpandRecurringOptions = {},
): ProjectedRecurringOccurrence[] {
  const { includeSettled = false } = options;
  const activeRules = rules.filter((rule) => rule.active);
  if (activeRules.length === 0) {
    return [];
  }

  const dates = listDateRange(startDate, endDate);
  const occurrences: ProjectedRecurringOccurrence[] = [];

  for (const date of dates) {
    for (const rule of activeRules) {
      assertIntegerCents(rule.amountCents, `recurringRule(${rule.id}).amountCents`);
      if (!doesRuleOccurOnDate(rule, date)) {
        continue;
      }
      const cycleKey = getCycleKeyForRule(rule, date);
      const isSettled = rule.settledCycles.includes(cycleKey);
      if (isSettled && !includeSettled) {
        continue;
      }
      occurrences.push({
        ruleId: rule.id,
        title: rule.title,
        type: rule.type,
        amountCents: rule.amountCents,
        date,
        cycleKey,
        isSettled,
      });
    }
  }

  return occurrences;
}
