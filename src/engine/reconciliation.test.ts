import type {
  Basket,
  PlannedItem,
  RecurringRule,
  Transaction,
} from '@/domain/models';
import { computeExternalRowHash, type NormalizedCsvRow } from '@/engine/csvParser';
import { buildReconciliationPlan } from '@/engine/reconciliation';

function makeRow(
  overrides: Partial<NormalizedCsvRow> & {
    rowIndex: number;
    date: string;
    type: 'expense' | 'income';
    amountCents: number;
    description: string;
  },
): NormalizedCsvRow {
  return {
    externalHash:
      overrides.externalHash ??
      computeExternalRowHash(
        overrides.date,
        overrides.type,
        overrides.amountCents,
        overrides.description,
        0,
      ),
    rawCells: [],
    ...overrides,
  };
}

describe('engine/reconciliation (Phase 2 — Step 3)', () => {
  it('flags exact-hash and possible-duplicate rows and defaults them to skip', () => {
    const exactRow = makeRow({
      rowIndex: 1,
      date: '2026-12-20',
      type: 'expense',
      amountCents: 1850,
      description: 'Supermarket Card',
    });

    const possibleDupRow = makeRow({
      rowIndex: 2,
      date: '2026-12-22',
      type: 'expense',
      amountCents: 450,
      description: 'BAKERY POS 1234',
    });

    const newRow = makeRow({
      rowIndex: 3,
      date: '2026-12-23',
      type: 'expense',
      amountCents: 990,
      description: 'Bookstore',
    });

    const existingTransactions: Transaction[] = [
      {
        id: 'tx-existing-exact',
        type: 'expense',
        amountCents: 1850,
        date: '2026-12-20',
        description: 'Supermarket Card',
        source: 'csv-import',
        externalHash: exactRow.externalHash,
        createdAt: '2026-12-20T10:00:00Z',
      },
      {
        id: 'tx-existing-manual',
        type: 'expense',
        amountCents: 450,
        date: '2026-12-21', // 1 day earlier, exact same amount
        description: 'Morning Bakery',
        source: 'manual',
        createdAt: '2026-12-21T08:00:00Z',
      },
    ];

    const plan = buildReconciliationPlan({
      rows: [exactRow, possibleDupRow, newRow],
      existingTransactions,
      recurringRules: [],
      baskets: [],
      plannedItems: [],
    });

    expect(plan.rows[0]).toMatchObject({
      duplicateStatus: 'exact-hash',
      duplicateOfTransactionId: 'tx-existing-exact',
      suggestedAction: 'skip',
      confidence: 'high',
    });
    expect(plan.rows[1]).toMatchObject({
      duplicateStatus: 'possible-duplicate',
      duplicateOfTransactionId: 'tx-existing-manual',
      suggestedAction: 'skip',
      confidence: 'medium',
    });
    expect(plan.rows[2]).toMatchObject({
      duplicateStatus: 'none',
      suggestedAction: 'import-new',
      confidence: 'none',
    });
    expect(plan.summary).toEqual({
      totalRows: 3,
      exactDuplicates: 1,
      possibleDuplicates: 1,
      matchedRecurring: 0,
      matchedBaskets: 0,
      matchedPlannedItems: 0,
      newTransactions: 1,
    });
  });

  it('matches recurring rules, planned baskets, and standalone planned items within tolerance', () => {
    const recurringRules: RecurringRule[] = [
      {
        id: 'rec-salary',
        title: 'Monthly Salary',
        type: 'income',
        amountCents: 165000,
        frequency: 'monthly',
        dayOfMonth: 25,
        active: true,
        settledCycles: [],
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
      {
        id: 'rec-already-settled',
        title: 'Gym Membership',
        type: 'expense',
        amountCents: 3500,
        frequency: 'monthly',
        dayOfMonth: 20,
        active: true,
        settledCycles: ['2026-12'],
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ];

    const baskets: Basket[] = [
      {
        id: 'bsk-weekend',
        name: 'Weekend Groceries',
        targetDate: '2026-12-26',
        active: true,
        status: 'planned',
        createdAt: '2026-12-20T00:00:00Z',
        updatedAt: '2026-12-20T00:00:00Z',
      },
    ];

    const plannedItems: PlannedItem[] = [
      {
        id: 'pln-milk',
        basketId: 'bsk-weekend',
        name: 'Milk & Produce',
        quantity: 1,
        unitPriceCents: 4000, // €40.00 basket subtotal
        scheduledDate: '2026-12-26',
        active: true,
        status: 'planned',
        createdAt: '2026-12-20T00:00:00Z',
        updatedAt: '2026-12-20T00:00:00Z',
      },
      {
        id: 'pln-shoes',
        name: 'Running Shoes',
        quantity: 1,
        unitPriceCents: 6500,
        scheduledDate: '2026-12-27',
        active: true,
        status: 'planned',
        createdAt: '2026-12-20T00:00:00Z',
        updatedAt: '2026-12-20T00:00:00Z',
      },
    ];

    const rows = [
      makeRow({
        rowIndex: 1,
        date: '2026-12-24', // 1 day before payday
        type: 'income',
        amountCents: 165000,
        description: 'Monthly Salary Transfer',
      }),
      makeRow({
        rowIndex: 2,
        date: '2026-12-26',
        type: 'expense',
        amountCents: 4320, // +8% vs €40.00 basket (within ±15%)
        description: 'Continente Groceries',
      }),
      makeRow({
        rowIndex: 3,
        date: '2026-12-28',
        type: 'expense',
        amountCents: 6299, // -3% vs €65.00 shoes (within ±10%)
        description: 'Decathlon Running Shoes',
      }),
      makeRow({
        rowIndex: 4,
        date: '2026-12-20',
        type: 'expense',
        amountCents: 3500, // Already settled recurring rule -> must NOT match again
        description: 'Gym Membership',
      }),
    ];

    const plan = buildReconciliationPlan({
      rows,
      existingTransactions: [],
      recurringRules,
      baskets,
      plannedItems,
    });

    expect(plan.rows[0].suggestedAction).toBe('settle-recurring');
    expect(plan.rows[0].suggestedCandidate?.kind).toBe('settle-recurring');
    expect(plan.rows[0].confidence).toBe('high');

    expect(plan.rows[1].suggestedAction).toBe('complete-basket');
    expect(plan.rows[1].suggestedCandidate?.kind).toBe('complete-basket');

    expect(plan.rows[2].suggestedAction).toBe('purchase-planned-item');
    expect(plan.rows[2].suggestedCandidate?.kind).toBe('purchase-planned-item');

    // Already settled rule is excluded from candidates
    expect(plan.rows[3].suggestedAction).toBe('import-new');
    expect(plan.rows[3].candidates).toHaveLength(0);

    expect(plan.summary).toEqual({
      totalRows: 4,
      exactDuplicates: 0,
      possibleDuplicates: 0,
      matchedRecurring: 1,
      matchedBaskets: 1,
      matchedPlannedItems: 1,
      newTransactions: 1,
    });
  });

  it('enforces 1-to-1 greedy assignment so two rows cannot auto-reconcile the same planned item', () => {
    const plannedItems: PlannedItem[] = [
      {
        id: 'pln-headphones',
        name: 'Wireless Headphones',
        quantity: 1,
        unitPriceCents: 5000,
        scheduledDate: '2026-12-24',
        active: true,
        status: 'planned',
        createdAt: '2026-12-20T00:00:00Z',
        updatedAt: '2026-12-20T00:00:00Z',
      },
    ];

    const worseRow = makeRow({
      rowIndex: 1,
      date: '2026-12-26', // 2 days off, €53.00
      type: 'expense',
      amountCents: 5300,
      description: 'Electronics Store',
    });

    const betterRow = makeRow({
      rowIndex: 2,
      date: '2026-12-24', // exact day, exact amount, matching keywords
      type: 'expense',
      amountCents: 5000,
      description: 'Wireless Headphones Shop',
    });

    const plan = buildReconciliationPlan({
      rows: [worseRow, betterRow],
      existingTransactions: [],
      recurringRules: [],
      baskets: [],
      plannedItems,
    });

    // Better-scoring row wins the 1-to-1 assignment; other row stays import-new (still keeps candidate for manual override)
    expect(plan.rows[1].suggestedAction).toBe('purchase-planned-item');
    expect(plan.rows[0].suggestedAction).toBe('import-new');
    expect(plan.rows[0].candidates).toHaveLength(1);
    expect(plan.summary.matchedPlannedItems).toBe(1);
    expect(plan.summary.newTransactions).toBe(1);
  });
});
