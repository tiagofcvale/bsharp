import {
  addDaysISO,
  getDayOfWeekISO,
  parseISODateParts,
  todayISO,
  type ISODateString,
} from '@/domain/dates';
import {
  createIdleShopSession,
  db,
  type BSharpDatabase,
} from './database';
import { replaceDatabaseWithSnapshot, type BSharpSnapshot } from './backup';

/**
 * Generates a realistic, date-relative Demo Mode snapshot anchored to `referenceDate` (`todayISO()`).
 * Designed so portfolio reviewers and first-time users immediately see:
 * - Current wallet balance & Safety Buffer
 * - Upcoming recurring bills causing an intermediate dip before payday
 * - A personal grocery catalog with real EAN-13 barcodes and price history
 * - An active "What-If" weekend grocery basket + optional discretionary purchase
 */
export function buildDemoSnapshot(
  referenceDate: ISODateString = todayISO(),
): BSharpSnapshot {
  const stamp = `${referenceDate}T09:00:00.000Z`;
  const prevMonthStamp = `${addDaysISO(referenceDate, -28)}T10:00:00.000Z`;

  const upcomingBillDate = addDaysISO(referenceDate, 4);
  const upcomingSalaryDate = addDaysISO(referenceDate, 9);
  const basketTargetDate = addDaysISO(referenceDate, 2);
  const discretionaryDate = addDaysISO(referenceDate, 3);

  const billDay = parseISODateParts(upcomingBillDate).day;
  const salaryDay = parseISODateParts(upcomingSalaryDate).day;
  const weeklyTransitWeekday = getDayOfWeekISO(addDaysISO(referenceDate, 5));

  return {
    wallet: {
      id: 'primary',
      currentBalanceCents: 64500, // €645.00 current balance
      safetyBufferCents: 20000, // €200.00 Safety Buffer ("Hive Reserve")
      updatedAt: stamp,
    },
    transactions: [
      {
        id: 'demo-tx-1',
        type: 'income',
        amountCents: 165000,
        date: addDaysISO(referenceDate, -20),
        description: 'Monthly Salary',
        category: 'Income',
        source: 'recurring',
        createdAt: prevMonthStamp,
      },
      {
        id: 'demo-tx-2',
        type: 'expense',
        amountCents: 3840,
        date: addDaysISO(referenceDate, -3),
        description: 'Mid-week Groceries',
        category: 'Groceries',
        source: 'shop-mode',
        createdAt: `${addDaysISO(referenceDate, -3)}T18:20:00.000Z`,
      },
      {
        id: 'demo-tx-3',
        type: 'expense',
        amountCents: 245,
        date: addDaysISO(referenceDate, -1),
        description: 'Morning Espresso & Pastry',
        category: 'Dining',
        source: 'manual',
        createdAt: `${addDaysISO(referenceDate, -1)}T08:45:00.000Z`,
      },
    ],
    recurringRules: [
      {
        id: 'demo-rec-rent',
        title: 'Apartment Rent & Utilities',
        type: 'expense',
        amountCents: 35000, // €350.00 due in 4 days (creates a balance trough before salary!)
        frequency: 'monthly',
        dayOfMonth: billDay,
        active: true,
        settledCycles: [],
        createdAt: prevMonthStamp,
        updatedAt: stamp,
      },
      {
        id: 'demo-rec-salary',
        title: 'Monthly Net Salary',
        type: 'income',
        amountCents: 165000, // €1,650.00 arrives in 9 days
        frequency: 'monthly',
        dayOfMonth: salaryDay,
        active: true,
        settledCycles: [],
        createdAt: prevMonthStamp,
        updatedAt: stamp,
      },
      {
        id: 'demo-rec-transit',
        title: 'Weekly Fuel & Transit',
        type: 'expense',
        amountCents: 2500, // €25.00 weekly
        frequency: 'weekly',
        dayOfWeek: weeklyTransitWeekday,
        active: true,
        settledCycles: [],
        createdAt: prevMonthStamp,
        updatedAt: stamp,
      },
    ],
    catalogItems: [
      {
        id: 'demo-cat-milk',
        barcode: '5601234567890',
        name: 'Semi-Skimmed Milk 1L',
        brand: 'Mimosa',
        category: 'Dairy',
        currentPriceCents: 99,
        priceHistory: [
          { priceCents: 89, recordedAt: prevMonthStamp },
          { priceCents: 99, recordedAt: stamp },
        ],
        createdAt: prevMonthStamp,
        updatedAt: stamp,
      },
      {
        id: 'demo-cat-olive-oil',
        barcode: '5601009988776',
        name: 'Extra Virgin Olive Oil 75cl',
        brand: 'Gallo',
        category: 'Pantry',
        currentPriceCents: 749,
        priceHistory: [
          { priceCents: 829, recordedAt: prevMonthStamp },
          { priceCents: 749, recordedAt: stamp },
        ],
        createdAt: prevMonthStamp,
        updatedAt: stamp,
      },
      {
        id: 'demo-cat-eggs',
        barcode: '5602223334445',
        name: 'Free-Range Eggs (12 pack)',
        brand: 'Matinados',
        category: 'Dairy',
        currentPriceCents: 319,
        priceHistory: [{ priceCents: 319, recordedAt: stamp }],
        createdAt: prevMonthStamp,
        updatedAt: stamp,
      },
      {
        id: 'demo-cat-coffee',
        barcode: '5601045123456',
        name: 'Roasted Ground Coffee 250g',
        brand: 'Delta Lote Chávena',
        category: 'Beverages',
        currentPriceCents: 389,
        priceHistory: [
          { priceCents: 349, recordedAt: prevMonthStamp },
          { priceCents: 389, recordedAt: stamp },
        ],
        createdAt: prevMonthStamp,
        updatedAt: stamp,
      },
      {
        id: 'demo-cat-chicken',
        name: 'Chicken Breast Fillets (1kg)',
        category: 'Butcher',
        currentPriceCents: 699,
        priceHistory: [{ priceCents: 699, recordedAt: stamp }],
        createdAt: prevMonthStamp,
        updatedAt: stamp,
      },
      {
        id: 'demo-cat-pasta',
        barcode: '8076809513753',
        name: 'Spaghetti No.5 500g',
        brand: 'Barilla',
        category: 'Pantry',
        currentPriceCents: 139,
        priceHistory: [{ priceCents: 139, recordedAt: stamp }],
        createdAt: prevMonthStamp,
        updatedAt: stamp,
      },
    ],
    baskets: [
      {
        id: 'demo-basket-weekend',
        name: 'Weekend Supermarket Run',
        targetDate: basketTargetDate,
        active: true,
        status: 'planned',
        createdAt: stamp,
        updatedAt: stamp,
      },
    ],
    plannedItems: [
      {
        id: 'demo-plan-1',
        basketId: 'demo-basket-weekend',
        catalogItemId: 'demo-cat-milk',
        barcode: '5601234567890',
        name: 'Semi-Skimmed Milk 1L',
        quantity: 6,
        unitPriceCents: 99,
        scheduledDate: basketTargetDate,
        active: true,
        status: 'planned',
        createdAt: stamp,
        updatedAt: stamp,
      },
      {
        id: 'demo-plan-2',
        basketId: 'demo-basket-weekend',
        catalogItemId: 'demo-cat-olive-oil',
        barcode: '5601009988776',
        name: 'Extra Virgin Olive Oil 75cl',
        quantity: 1,
        unitPriceCents: 749,
        scheduledDate: basketTargetDate,
        active: true,
        status: 'planned',
        createdAt: stamp,
        updatedAt: stamp,
      },
      {
        id: 'demo-plan-3',
        basketId: 'demo-basket-weekend',
        catalogItemId: 'demo-cat-chicken',
        name: 'Chicken Breast Fillets (1kg)',
        quantity: 2,
        unitPriceCents: 699,
        scheduledDate: basketTargetDate,
        active: true,
        status: 'planned',
        createdAt: stamp,
        updatedAt: stamp,
      },
      {
        id: 'demo-plan-4',
        basketId: 'demo-basket-weekend',
        catalogItemId: 'demo-cat-coffee',
        barcode: '5601045123456',
        name: 'Roasted Ground Coffee 250g',
        quantity: 1,
        unitPriceCents: 389,
        scheduledDate: basketTargetDate,
        active: true,
        status: 'planned',
        createdAt: stamp,
        updatedAt: stamp,
      },
      {
        id: 'demo-plan-shoes',
        name: 'Running Shoes (What-If Test)',
        quantity: 1,
        unitPriceCents: 6500, // €65.00: toggling this ON pushes trough near/below Safety Buffer!
        scheduledDate: discretionaryDate,
        active: false,
        status: 'planned',
        createdAt: stamp,
        updatedAt: stamp,
      },
    ],
    shopSession: createIdleShopSession(stamp),
    csvProfiles: [],
  };
}

export async function loadDemoModeData(
  referenceDate: ISODateString = todayISO(),
  database: BSharpDatabase = db,
): Promise<BSharpSnapshot> {
  const snapshot = buildDemoSnapshot(referenceDate);
  await replaceDatabaseWithSnapshot(snapshot, database);
  return snapshot;
}
