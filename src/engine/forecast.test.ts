import type { Basket, PlannedItem, RecurringRule } from '@/domain/models';
import {
  calculateBasketSubtotalCents,
  computeForecast,
  resolveHorizonEndDate,
} from '@/engine/forecast';

const TS = '2026-12-24T10:00:00Z';

describe('engine/forecast (US-04 & US-07)', () => {
  it('resolves 7d, 14d, 30d, and custom horizon end dates inclusively', () => {
    expect(resolveHorizonEndDate('2026-12-24', '7d')).toBe('2026-12-30');
    expect(resolveHorizonEndDate('2026-12-24', '14d')).toBe('2027-01-06');
    expect(resolveHorizonEndDate('2026-12-24', '30d')).toBe('2027-01-22');
    expect(resolveHorizonEndDate('2026-12-24', 'custom', '2027-02-01')).toBe('2027-02-01');
    // Clamps custom date earlier than startDate back to startDate
    expect(resolveHorizonEndDate('2026-12-24', 'custom', '2026-12-20')).toBe('2026-12-24');
  });

  it('bounds Safe-to-Spend strictly by intermediate Lowest Balance (trough before payday)', () => {
    // Start with €300.00 and a €100.00 Safety Buffer.
    // Day 3 (Dec 26): Rent of €250.00 drops balance to €50.00 (below €100 buffer -> warning!).
    // Day 6 (Dec 29): Salary of €1,200.00 brings balance to €1,250.00.
    const rules: RecurringRule[] = [
      {
        id: 'rent',
        title: 'Rent',
        type: 'expense',
        amountCents: 25000,
        frequency: 'monthly',
        dayOfMonth: 26,
        active: true,
        settledCycles: [],
        createdAt: TS,
        updatedAt: TS,
      },
      {
        id: 'salary',
        title: 'Salary',
        type: 'income',
        amountCents: 120000,
        frequency: 'monthly',
        dayOfMonth: 29,
        active: true,
        settledCycles: [],
        createdAt: TS,
        updatedAt: TS,
      },
    ];

    const result = computeForecast({
      currentBalanceCents: 30000,
      safetyBufferCents: 10000,
      startDate: '2026-12-24',
      endDate: resolveHorizonEndDate('2026-12-24', '7d'),
      recurringRules: rules,
      baskets: [],
      plannedItems: [],
    });

    expect(result.dayCount).toBe(7);
    expect(result.endingBalanceCents).toBe(125000);
    expect(result.lowestBalanceCents).toBe(5000);
    expect(result.lowestBalanceDate).toBe('2026-12-26');
    expect(result.riskLevel).toBe('warning');
    // Crucial US-04 rule: Safe-to-Spend cannot use future salary needed to survive Dec 26 dip!
    expect(result.safeToSpendCents).toBe(0);
    expect(result.dailySafeToSpendCents).toBe(0);
  });

  it('recalculates metrics in real time across What-If basket and item toggles (US-07)', () => {
    const basket: Basket = {
      id: 'b-sat',
      name: 'Saturday Groceries',
      targetDate: '2026-12-26',
      active: true,
      status: 'planned',
      createdAt: TS,
      updatedAt: TS,
    };

    const items: PlannedItem[] = [
      {
        id: 'i-milk',
        basketId: 'b-sat',
        name: 'Milk',
        quantity: 4,
        unitPriceCents: 100, // €4.00
        scheduledDate: '2026-12-26',
        active: true,
        status: 'planned',
        createdAt: TS,
        updatedAt: TS,
      },
      {
        id: 'i-steak',
        basketId: 'b-sat',
        name: 'Ribeye Steak',
        quantity: 1,
        unitPriceCents: 2600, // €26.00
        scheduledDate: '2026-12-26',
        active: true,
        status: 'planned',
        createdAt: TS,
        updatedAt: TS,
      },
      {
        id: 'i-purchased',
        name: 'Already Bought Bread',
        quantity: 1,
        unitPriceCents: 150,
        scheduledDate: '2026-12-25',
        active: true,
        status: 'purchased', // Must NOT be deducted again
        createdAt: TS,
        updatedAt: TS,
      },
    ];

    expect(calculateBasketSubtotalCents('b-sat', items)).toBe(3000);

    const withAllActive = computeForecast({
      currentBalanceCents: 10000, // €100.00
      safetyBufferCents: 2000, // €20.00
      startDate: '2026-12-24',
      endDate: resolveHorizonEndDate('2026-12-24', '7d'),
      recurringRules: [],
      baskets: [basket],
      plannedItems: items,
    });

    expect(withAllActive.activeSimulatedTotalCents).toBe(3000);
    expect(withAllActive.endingBalanceCents).toBe(7000);
    expect(withAllActive.safeToSpendCents).toBe(5000); // €70.00 - €20.00 buffer
    expect(withAllActive.dailySafeToSpendCents).toBe(714); // floor(5000 / 7)

    // Toggle off the €26.00 steak ("What-If")
    const withoutSteak = computeForecast({
      currentBalanceCents: 10000,
      safetyBufferCents: 2000,
      startDate: '2026-12-24',
      endDate: resolveHorizonEndDate('2026-12-24', '7d'),
      recurringRules: [],
      baskets: [basket],
      plannedItems: items.map((it) =>
        it.id === 'i-steak' ? { ...it, active: false } : it,
      ),
    });

    expect(withoutSteak.activeSimulatedTotalCents).toBe(400);
    expect(withoutSteak.endingBalanceCents).toBe(9600);
    expect(withoutSteak.safeToSpendCents).toBe(7600);

    // Toggle off the entire Saturday basket
    const withBasketPaused = computeForecast({
      currentBalanceCents: 10000,
      safetyBufferCents: 2000,
      startDate: '2026-12-24',
      endDate: resolveHorizonEndDate('2026-12-24', '7d'),
      recurringRules: [],
      baskets: [{ ...basket, active: false }],
      plannedItems: items,
    });

    expect(withBasketPaused.activeSimulatedTotalCents).toBe(0);
    expect(withBasketPaused.endingBalanceCents).toBe(10000);
  });

  it('flags overdue planned baskets/items and projects active ones onto today', () => {
    const overdueBasket: Basket = {
      id: 'b-old',
      name: 'Yesterday Pharmacy',
      targetDate: '2026-12-23',
      active: true,
      status: 'planned',
      createdAt: TS,
      updatedAt: TS,
    };
    const overdueItems: PlannedItem[] = [
      {
        id: 'i-meds',
        basketId: 'b-old',
        name: 'Vitamins',
        quantity: 1,
        unitPriceCents: 1500,
        scheduledDate: '2026-12-23',
        active: true,
        status: 'planned',
        createdAt: TS,
        updatedAt: TS,
      },
      {
        id: 'i-fuel',
        name: 'Overdue Fuel Plan',
        quantity: 1,
        unitPriceCents: 3000,
        scheduledDate: '2026-12-20',
        active: true,
        status: 'planned',
        createdAt: TS,
        updatedAt: TS,
      },
    ];

    const result = computeForecast({
      currentBalanceCents: 4000,
      safetyBufferCents: 0,
      startDate: '2026-12-24',
      endDate: '2026-12-30',
      recurringRules: [],
      baskets: [overdueBasket],
      plannedItems: overdueItems,
    });

    expect(result.overdue.hasOverduePlans).toBe(true);
    expect(result.overdue.overdueBaskets).toHaveLength(1);
    expect(result.overdue.overdueStandaloneItems).toHaveLength(1);

    // Projected on today (2026-12-24): 4000 - 1500 - 3000 = -500 (critical!)
    expect(result.days[0].simulatedExpenseCents).toBe(4500);
    expect(result.days[0].closingBalanceCents).toBe(-500);
    expect(result.riskLevel).toBe('critical');
  });
});
