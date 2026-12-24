import {
  addDaysISO,
  compareISODates,
  listDateRange,
  type ISODateString,
} from '@/domain/dates';
import type {
  Basket,
  HorizonPreset,
  PlannedItem,
  RecurringRule,
  RiskLevel,
} from '@/domain/models';
import { assertIntegerCents, multiplyCents, type Cents } from '@/domain/money';
import { expandRecurringRules, type ProjectedRecurringOccurrence } from './recurrence';

export interface ProjectedPlannedEntry {
  itemId: string;
  basketId?: string;
  name: string;
  totalCents: Cents;
  scheduledDate: ISODateString;
  effectiveDate: ISODateString;
  isOverdue: boolean;
}

export interface DailyForecastPoint {
  date: ISODateString;
  openingBalanceCents: Cents;
  recurringIncomeCents: Cents;
  recurringExpenseCents: Cents;
  simulatedExpenseCents: Cents;
  closingBalanceCents: Cents;
  riskLevel: RiskLevel;
  recurringOccurrences: ProjectedRecurringOccurrence[];
  simulatedEntries: ProjectedPlannedEntry[];
}

export interface OverduePlanNotice {
  overdueBaskets: Basket[];
  overdueStandaloneItems: PlannedItem[];
  hasOverduePlans: boolean;
}

export interface ForecastResult {
  startDate: ISODateString;
  endDate: ISODateString;
  dayCount: number;
  startingBalanceCents: Cents;
  safetyBufferCents: Cents;
  endingBalanceCents: Cents;
  lowestBalanceCents: Cents;
  lowestBalanceDate: ISODateString;
  riskLevel: RiskLevel;
  safeToSpendCents: Cents;
  dailySafeToSpendCents: Cents;
  activeSimulatedTotalCents: Cents;
  days: DailyForecastPoint[];
  overdue: OverduePlanNotice;
}

export interface ComputeForecastInput {
  currentBalanceCents: Cents;
  safetyBufferCents: Cents;
  startDate: ISODateString;
  endDate: ISODateString;
  recurringRules: readonly RecurringRule[];
  baskets: readonly Basket[];
  plannedItems: readonly PlannedItem[];
  /**
   * Optional basket IDs to exclude from simulated deductions
   * (used by Shop Mode when linked to an active planned basket per US-08).
   */
  excludedBasketIds?: ReadonlySet<string>;
}

/**
 * Resolves the inclusive horizon end date from a preset (`7d`, `14d`, `30d`, or `custom`).
 * `7d` covers 7 calendar days starting on `startDate` (`startDate` .. `startDate + 6`).
 */
export function resolveHorizonEndDate(
  startDate: ISODateString,
  preset: HorizonPreset,
  customEndDate?: ISODateString,
): ISODateString {
  switch (preset) {
    case '7d':
      return addDaysISO(startDate, 6);
    case '14d':
      return addDaysISO(startDate, 13);
    case '30d':
      return addDaysISO(startDate, 29);
    case 'custom': {
      if (!customEndDate || compareISODates(customEndDate, startDate) < 0) {
        return startDate;
      }
      return customEndDate;
    }
  }
}

/**
 * Evaluates the semantic financial status token (`safe` | `warning` | `critical`)
 * for a balance relative to `safetyBufferCents` (`DESIGN.md` & `US-04`).
 */
export function evaluateRiskLevel(balanceCents: Cents, safetyBufferCents: Cents): RiskLevel {
  assertIntegerCents(balanceCents, 'balanceCents');
  assertIntegerCents(safetyBufferCents, 'safetyBufferCents');

  if (balanceCents < 0) {
    return 'critical';
  }
  if (balanceCents < safetyBufferCents) {
    return 'warning';
  }
  return 'safe';
}

/**
 * Computes the subtotal in cents for items belonging to `basketId` (US-07).
 */
export function calculateBasketSubtotalCents(
  basketId: string,
  plannedItems: readonly PlannedItem[],
  options: { activeOnly?: boolean } = {},
): Cents {
  const { activeOnly = true } = options;
  let total = 0;
  for (const item of plannedItems) {
    if (item.basketId !== basketId || item.status !== 'planned') {
      continue;
    }
    if (activeOnly && !item.active) {
      continue;
    }
    total += multiplyCents(item.unitPriceCents, item.quantity);
  }
  return assertIntegerCents(total, 'basketSubtotalCents');
}

/**
 * Identifies unpurchased planned baskets and standalone items whose scheduled date
 * has already passed (`< referenceDate`), allowing the UI to prompt the user
 * to reschedule or discard them.
 */
export function detectOverduePlans(
  referenceDate: ISODateString,
  baskets: readonly Basket[],
  plannedItems: readonly PlannedItem[],
  excludedBasketIds?: ReadonlySet<string>,
): OverduePlanNotice {
  const overdueBaskets = baskets.filter(
    (basket) =>
      basket.status === 'planned' &&
      !excludedBasketIds?.has(basket.id) &&
      compareISODates(basket.targetDate, referenceDate) < 0,
  );

  const overdueStandaloneItems = plannedItems.filter(
    (item) =>
      item.basketId === undefined &&
      item.status === 'planned' &&
      compareISODates(item.scheduledDate, referenceDate) < 0,
  );

  return {
    overdueBaskets,
    overdueStandaloneItems,
    hasOverduePlans: overdueBaskets.length > 0 || overdueStandaloneItems.length > 0,
  };
}

/**
 * Pure daily cash-flow projection engine (ADR-03, US-04, US-07).
 */
export function computeForecast(input: ComputeForecastInput): ForecastResult {
  const {
    currentBalanceCents,
    safetyBufferCents,
    startDate,
    recurringRules,
    baskets,
    plannedItems,
    excludedBasketIds,
  } = input;

  assertIntegerCents(currentBalanceCents, 'currentBalanceCents');
  assertIntegerCents(safetyBufferCents, 'safetyBufferCents');

  const endDate =
    compareISODates(input.endDate, startDate) < 0 ? startDate : input.endDate;
  const dates = listDateRange(startDate, endDate);

  const basketMap = new Map<string, Basket>();
  for (const basket of baskets) {
    basketMap.set(basket.id, basket);
  }

  const overdue = detectOverduePlans(startDate, baskets, plannedItems, excludedBasketIds);

  // Index recurring occurrences by date
  const recurringByDate = new Map<ISODateString, ProjectedRecurringOccurrence[]>();
  for (const occ of expandRecurringRules(recurringRules, startDate, endDate)) {
    const bucket = recurringByDate.get(occ.date);
    if (bucket) {
      bucket.push(occ);
    } else {
      recurringByDate.set(occ.date, [occ]);
    }
  }

  // Index active simulated items by effective date within [startDate, endDate]
  const simulatedByDate = new Map<ISODateString, ProjectedPlannedEntry[]>();
  let activeSimulatedTotalCents = 0;

  for (const item of plannedItems) {
    if (item.status !== 'planned' || !item.active) {
      continue;
    }

    let scheduledDate = item.scheduledDate;
    if (item.basketId !== undefined) {
      if (excludedBasketIds?.has(item.basketId)) {
        continue;
      }
      const parentBasket = basketMap.get(item.basketId);
      if (!parentBasket || parentBasket.status !== 'planned' || !parentBasket.active) {
        continue;
      }
      scheduledDate = parentBasket.targetDate;
    }

    const isOverdue = compareISODates(scheduledDate, startDate) < 0;
    const effectiveDate = isOverdue ? startDate : scheduledDate;

    // Items scheduled beyond the selected horizon end date do not affect this window
    if (compareISODates(effectiveDate, endDate) > 0) {
      continue;
    }

    const totalCents = multiplyCents(item.unitPriceCents, item.quantity);
    activeSimulatedTotalCents += totalCents;

    const entry: ProjectedPlannedEntry = {
      itemId: item.id,
      basketId: item.basketId,
      name: item.name,
      totalCents,
      scheduledDate,
      effectiveDate,
      isOverdue,
    };

    const bucket = simulatedByDate.get(effectiveDate);
    if (bucket) {
      bucket.push(entry);
    } else {
      simulatedByDate.set(effectiveDate, [entry]);
    }
  }

  const days: DailyForecastPoint[] = [];
  let runningBalance = currentBalanceCents;
  let lowestBalanceCents = Number.POSITIVE_INFINITY;
  let lowestBalanceDate = startDate;

  for (const date of dates) {
    const openingBalanceCents = runningBalance;
    const dayRecurring = recurringByDate.get(date) ?? [];
    const daySimulated = simulatedByDate.get(date) ?? [];

    let recurringIncomeCents = 0;
    let recurringExpenseCents = 0;
    for (const occ of dayRecurring) {
      if (occ.type === 'income') {
        recurringIncomeCents += occ.amountCents;
      } else {
        recurringExpenseCents += occ.amountCents;
      }
    }

    let simulatedExpenseCents = 0;
    for (const sim of daySimulated) {
      simulatedExpenseCents += sim.totalCents;
    }

    const closingBalanceCents = assertIntegerCents(
      openingBalanceCents + recurringIncomeCents - recurringExpenseCents - simulatedExpenseCents,
      `closingBalance(${date})`,
    );

    if (closingBalanceCents < lowestBalanceCents) {
      lowestBalanceCents = closingBalanceCents;
      lowestBalanceDate = date;
    }

    days.push({
      date,
      openingBalanceCents,
      recurringIncomeCents,
      recurringExpenseCents,
      simulatedExpenseCents,
      closingBalanceCents,
      riskLevel: evaluateRiskLevel(closingBalanceCents, safetyBufferCents),
      recurringOccurrences: dayRecurring,
      simulatedEntries: daySimulated,
    });

    runningBalance = closingBalanceCents;
  }

  const endingBalanceCents = days[days.length - 1].closingBalanceCents;
  const riskLevel = evaluateRiskLevel(lowestBalanceCents, safetyBufferCents);
  const safeToSpendCents = Math.max(0, lowestBalanceCents - safetyBufferCents);
  const dailySafeToSpendCents = Math.floor(safeToSpendCents / days.length);

  return {
    startDate,
    endDate,
    dayCount: days.length,
    startingBalanceCents: currentBalanceCents,
    safetyBufferCents,
    endingBalanceCents,
    lowestBalanceCents,
    lowestBalanceDate,
    riskLevel,
    safeToSpendCents,
    dailySafeToSpendCents,
    activeSimulatedTotalCents,
    days,
    overdue,
  };
}
