import type { BSharpDatabase } from '@/db/database';
import {
  commitCsvImportBatch,
  deleteCsvProfile,
  listCsvProfiles,
  saveCsvProfile,
  type CsvImportDecision,
} from '@/db/repositories';
import type {
  Basket,
  CsvImportProfile,
  PlannedItem,
  RecurringRule,
  Transaction,
  WalletSettings,
} from '@/domain/models';
import { computeExternalRowHash, type NormalizedCsvRow } from '@/engine/csvParser';

/**
 * Lightweight in-memory table harness matching the Dexie methods used by
 * `commitCsvImportBatch` and `csvProfiles` CRUD in jsdom (where IndexedDB is absent).
 */
function createInMemoryTable<T extends { id: string }>(initial: T[] = []) {
  const store = new Map<string, T>(initial.map((item) => [item.id, { ...item }]));
  return {
    store,
    async get(id: string) {
      const found = store.get(id);
      return found ? { ...found } : undefined;
    },
    async add(item: T) {
      store.set(item.id, { ...item });
      return item.id;
    },
    async put(item: T) {
      store.set(item.id, { ...item });
      return item.id;
    },
    async delete(id: string) {
      store.delete(id);
    },
    async toArray() {
      return [...store.values()].map((item) => ({ ...item }));
    },
    orderBy(field: keyof T) {
      return {
        async toArray() {
          return [...store.values()]
            .map((item) => ({ ...item }))
            .sort((a, b) => String(a[field]).localeCompare(String(b[field])));
        },
      };
    },
    where(field: keyof T) {
      return {
        equals(value: unknown) {
          return {
            async toArray() {
              return [...store.values()]
                .filter((item) => item[field] === value)
                .map((item) => ({ ...item }));
            },
          };
        },
      };
    },
  };
}

function createMockDb(seed?: {
  wallet?: WalletSettings;
  transactions?: Transaction[];
  recurringRules?: RecurringRule[];
  baskets?: Basket[];
  plannedItems?: PlannedItem[];
  csvProfiles?: CsvImportProfile[];
}) {
  const wallet = createInMemoryTable<WalletSettings>(
    seed?.wallet
      ? [seed.wallet]
      : [
          {
            id: 'primary',
            currentBalanceCents: 100000, // €1,000.00
            safetyBufferCents: 20000,
            updatedAt: '2026-12-24T00:00:00Z',
          },
        ],
  );
  const transactions = createInMemoryTable<Transaction>(seed?.transactions);
  const recurringRules = createInMemoryTable<RecurringRule>(seed?.recurringRules);
  const baskets = createInMemoryTable<Basket>(seed?.baskets);
  const plannedItems = createInMemoryTable<PlannedItem>(seed?.plannedItems);
  const csvProfiles = createInMemoryTable<CsvImportProfile>(seed?.csvProfiles);

  const mockDb = {
    wallet,
    transactions,
    recurringRules,
    baskets,
    plannedItems,
    csvProfiles,
    async transaction<R>(_mode: string, _tables: unknown, callback: () => Promise<R>) {
      return callback();
    },
  };

  return mockDb as unknown as BSharpDatabase & {
    wallet: typeof wallet;
    transactions: typeof transactions;
    recurringRules: typeof recurringRules;
    baskets: typeof baskets;
    plannedItems: typeof plannedItems;
    csvProfiles: typeof csvProfiles;
  };
}

function makeCsvRow(
  rowIndex: number,
  date: string,
  type: 'expense' | 'income',
  amountCents: number,
  description: string,
): NormalizedCsvRow {
  return {
    rowIndex,
    date,
    type,
    amountCents,
    description,
    externalHash: computeExternalRowHash(date, type, amountCents, description, 0),
    rawCells: [],
  };
}

describe('db/repositories CSV import profiles & atomic batch commit (Phase 2 — Step 4)', () => {
  it('saves, lists, updates, and deletes CSV import profiles', async () => {
    const mockDb = createMockDb();

    const saved = await saveCsvProfile(
      {
        name: '  EU Bank  ',
        delimiter: ';',
        hasHeader: true,
        skipRows: 1,
        dateColumn: 0,
        dateFormat: 'DD/MM/YYYY',
        descriptionColumn: 1,
        amountMode: 'signed',
        amountColumn: 2,
        decimalSeparator: ',',
      },
      mockDb,
    );

    expect(saved.name).toBe('EU Bank');
    expect(saved.amountColumn).toBe(2);

    const listed = await listCsvProfiles(mockDb);
    expect(listed).toHaveLength(1);
    expect(listed[0].id).toBe(saved.id);

    await deleteCsvProfile(saved.id, mockDb);
    expect(await listCsvProfiles(mockDb)).toHaveLength(0);
  });

  it('atomically commits new imports, recurring settlements, baskets, and planned items with wallet balance update', async () => {
    const mockDb = createMockDb({
      recurringRules: [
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
      ],
      baskets: [
        {
          id: 'bsk-groceries',
          name: 'Weekend Groceries',
          targetDate: '2026-12-26',
          active: true,
          status: 'planned',
          createdAt: '2026-12-20T00:00:00Z',
          updatedAt: '2026-12-20T00:00:00Z',
        },
      ],
      plannedItems: [
        {
          id: 'pln-basket-item',
          basketId: 'bsk-groceries',
          name: 'Milk',
          quantity: 2,
          unitPriceCents: 1000,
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
      ],
    });

    const decisions: CsvImportDecision[] = [
      {
        action: 'skip',
        row: makeCsvRow(1, '2026-12-20', 'expense', 500, 'Duplicate Coffee'),
      },
      {
        action: 'import-new',
        row: makeCsvRow(2, '2026-12-22', 'expense', 1200, 'Pharmacy'),
        category: 'Health',
      },
      {
        action: 'settle-recurring',
        row: makeCsvRow(3, '2026-12-24', 'income', 165000, 'Employer Salary'),
        ruleId: 'rec-salary',
        occurrenceDate: '2026-12-25',
      },
      {
        action: 'complete-basket',
        row: makeCsvRow(4, '2026-12-26', 'expense', 2150, 'Continente'),
        basketId: 'bsk-groceries',
      },
      {
        action: 'purchase-planned-item',
        row: makeCsvRow(5, '2026-12-27', 'expense', 6300, 'Decathlon'),
        itemId: 'pln-shoes',
      },
    ];

    const result = await commitCsvImportBatch(
      decisions,
      { applyToWalletBalance: true, importBatchId: 'batch-test-1' },
      mockDb,
    );

    expect(result).toMatchObject({
      importBatchId: 'batch-test-1',
      importedNewCount: 1,
      settledRecurringCount: 1,
      completedBasketsCount: 1,
      purchasedPlannedItemsCount: 1,
      skippedCount: 1,
      // +165000 - 1200 - 2150 - 6300 = +155350
      netBalanceDeltaCents: 155350,
      appliedToWalletBalance: true,
    });
    expect(result.createdTransactionIds).toHaveLength(4);

    // Wallet updated once with net delta: 100000 + 155350 = 255350
    const updatedWallet = await mockDb.wallet.get('primary');
    expect(updatedWallet?.currentBalanceCents).toBe(255350);

    // Recurring cycle marked settled
    const updatedRule = await mockDb.recurringRules.get('rec-salary');
    expect(updatedRule?.settledCycles).toContain('2026-12');

    // Basket & its active item marked completed / purchased
    const updatedBasket = await mockDb.baskets.get('bsk-groceries');
    expect(updatedBasket?.status).toBe('completed');
    const updatedBasketItem = await mockDb.plannedItems.get('pln-basket-item');
    expect(updatedBasketItem?.status).toBe('purchased');

    // Standalone planned item marked purchased
    const updatedShoes = await mockDb.plannedItems.get('pln-shoes');
    expect(updatedShoes?.status).toBe('purchased');
  });

  it('supports historical-only imports without changing current wallet balance', async () => {
    const mockDb = createMockDb();

    const result = await commitCsvImportBatch(
      [
        {
          action: 'import-new',
          row: makeCsvRow(1, '2026-11-15', 'expense', 4500, 'Past Groceries'),
        },
      ],
      { applyToWalletBalance: false },
      mockDb,
    );

    expect(result.importedNewCount).toBe(1);
    expect(result.netBalanceDeltaCents).toBe(-4500);
    expect(result.appliedToWalletBalance).toBe(false);

    const wallet = await mockDb.wallet.get('primary');
    expect(wallet?.currentBalanceCents).toBe(100000); // Unchanged!
  });
});
