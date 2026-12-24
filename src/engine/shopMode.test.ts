import type {
  Basket,
  PlannedItem,
  RecurringRule,
  WalletSettings,
} from '@/domain/models';
import {
  calculateShopCartTotalCents,
  evaluateShopMode,
  shouldTriggerBuzzAlert,
} from '@/engine/shopMode';

const TS = '2026-12-24T12:00:00Z';

const baseWallet: WalletSettings = {
  id: 'primary',
  currentBalanceCents: 15000, // €150.00
  safetyBufferCents: 3000, // €30.00
  updatedAt: TS,
};

describe('engine/shopMode (US-08)', () => {
  it('excludes linked planned basket from horizon forecast to prevent double-counting', () => {
    const saturdayBasket: Basket = {
      id: 'b-groceries',
      name: 'Planned Groceries',
      targetDate: '2026-12-24',
      active: true,
      status: 'planned',
      createdAt: TS,
      updatedAt: TS,
    };
    const plannedItems: PlannedItem[] = [
      {
        id: 'p1',
        basketId: 'b-groceries',
        name: 'Planned Basket Items',
        quantity: 1,
        unitPriceCents: 4000, // €40.00 planned
        scheduledDate: '2026-12-24',
        active: true,
        status: 'planned',
        createdAt: TS,
        updatedAt: TS,
      },
      {
        id: 'p2',
        name: 'Unrelated Sunday Dinner',
        quantity: 1,
        unitPriceCents: 2000, // €20.00 standalone
        scheduledDate: '2026-12-27',
        active: true,
        status: 'planned',
        createdAt: TS,
        updatedAt: TS,
      },
    ];

    const liveItems = [
      {
        id: 'c1',
        name: 'Olive Oil',
        quantity: 2,
        unitPriceCents: 850, // €17.00
        addedAt: TS,
      },
      {
        id: 'c2',
        name: 'Apples (weighted)',
        quantity: 1.5,
        unitPriceCents: 200, // €3.00
        addedAt: TS,
      },
    ];

    expect(calculateShopCartTotalCents(liveItems)).toBe(2000);

    const evaluation = evaluateShopMode({
      wallet: baseWallet,
      session: {
        linkedBasketId: 'b-groceries',
        tripLimitCents: 5000,
        items: liveItems,
      },
      startDate: '2026-12-24',
      endDate: '2026-12-30',
      recurringRules: [],
      baskets: [saturdayBasket],
      plannedItems,
    });

    // €150.00 wallet - €20.00 live cart = €130.00 post-purchase wallet balance
    expect(evaluation.cartTotalCents).toBe(2000);
    expect(evaluation.postPurchaseBalanceCents).toBe(13000);
    // Horizon subtracts ONLY the €20.00 Sunday Dinner (NOT the €40.00 linked basket!) -> €110.00
    expect(evaluation.forecast.endingBalanceCents).toBe(11000);
    expect(evaluation.alertLevel).toBe('safe');
    expect(evaluation.alertReasons).toEqual([]);
  });

  it('triggers exact >= 85% warning and > 100% critical alerts on Trip Spending Limit', () => {
    // 84.99% of €100.00 (€84.99) -> safe
    const below85 = evaluateShopMode({
      wallet: { ...baseWallet, currentBalanceCents: 50000 },
      session: {
        tripLimitCents: 10000,
        items: [{ id: '1', name: 'Cart', quantity: 1, unitPriceCents: 8499, addedAt: TS }],
      },
      startDate: '2026-12-24',
      endDate: '2026-12-30',
      recurringRules: [],
      baskets: [],
      plannedItems: [],
    });
    expect(below85.alertLevel).toBe('safe');

    // Exact 85.00% (€85.00) -> warning ('near-trip-limit')
    const at85 = evaluateShopMode({
      wallet: { ...baseWallet, currentBalanceCents: 50000 },
      session: {
        tripLimitCents: 10000,
        items: [{ id: '1', name: 'Cart', quantity: 1, unitPriceCents: 8500, addedAt: TS }],
      },
      startDate: '2026-12-24',
      endDate: '2026-12-30',
      recurringRules: [],
      baskets: [],
      plannedItems: [],
    });
    expect(at85.alertLevel).toBe('warning');
    expect(at85.alertReasons).toContain('near-trip-limit');

    // 100.01% (€100.01) -> critical ('exceeded-trip-limit')
    const over100 = evaluateShopMode({
      wallet: { ...baseWallet, currentBalanceCents: 50000 },
      session: {
        tripLimitCents: 10000,
        items: [{ id: '1', name: 'Cart', quantity: 1, unitPriceCents: 10001, addedAt: TS }],
      },
      startDate: '2026-12-24',
      endDate: '2026-12-30',
      recurringRules: [],
      baskets: [],
      plannedItems: [],
    });
    expect(over100.alertLevel).toBe('critical');
    expect(over100.alertReasons).toContain('exceeded-trip-limit');
  });

  it('detects horizon safety-buffer breaches caused by upcoming bills and gates haptic Buzz escalation', () => {
    const upcomingBill: RecurringRule = {
      id: 'bill-elec',
      title: 'Electricity Bill',
      type: 'expense',
      amountCents: 10000, // €100.00 due Dec 27
      frequency: 'monthly',
      dayOfMonth: 27,
      active: true,
      settledCycles: [],
      createdAt: TS,
      updatedAt: TS,
    };

    // Wallet has €150.00, buffer is €30.00. Spending €30.00 in-store leaves €120.00 today (safe),
    // BUT after the €100.00 bill on Dec 27, lowest balance drops to €20.00 (< €30.00 buffer -> warning!)
    const evaluation = evaluateShopMode({
      wallet: baseWallet,
      session: {
        items: [{ id: '1', name: 'Groceries', quantity: 1, unitPriceCents: 3000, addedAt: TS }],
      },
      startDate: '2026-12-24',
      endDate: '2026-12-30',
      recurringRules: [upcomingBill],
      baskets: [],
      plannedItems: [],
    });

    expect(evaluation.postPurchaseBalanceCents).toBe(12000);
    expect(evaluation.forecast.lowestBalanceCents).toBe(2000);
    expect(evaluation.alertLevel).toBe('warning');
    expect(evaluation.alertReasons).toEqual(['horizon-below-safety-buffer']);

    expect(shouldTriggerBuzzAlert('safe', 'warning')).toBe(true);
    expect(shouldTriggerBuzzAlert('warning', 'warning')).toBe(false);
    expect(shouldTriggerBuzzAlert('warning', 'critical')).toBe(true);
    expect(shouldTriggerBuzzAlert('critical', 'warning')).toBe(false);
  });
});
