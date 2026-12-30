import { isValidISODate, todayISO, type ISODateString } from '@/domain/dates';
import type {
  Basket,
  CatalogItem,
  CsvImportProfile,
  PlannedItem,
  ProductNutrition,
  RecurringFrequency,
  RecurringRule,
  ShopCartItem,
  ShopSession,
  Transaction,
  TransactionSource,
  WalletSettings,
} from '@/domain/models';
import { assertIntegerCents, multiplyCents, type Cents } from '@/domain/money';
import type { NormalizedCsvRow } from '@/engine/csvParser';
import { calculateBasketSubtotalCents } from '@/engine/forecast';
import { getCycleKeyForRule } from '@/engine/recurrence';
import { calculateShopCartTotalCents } from '@/engine/shopMode';
import {
  createDefaultWallet,
  createIdleShopSession,
  db,
  type BSharpDatabase,
} from './database';

export function generateId(prefix: string): string {
  const randomUuid =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${randomUuid}`;
}

/**
 * Computes the signed impact of a transaction on `wallet.currentBalanceCents`.
 */
export function getTransactionBalanceEffectCents(
  tx: Pick<Transaction, 'type' | 'amountCents'>,
): Cents {
  assertIntegerCents(tx.amountCents, 'transaction.amountCents');
  if (tx.type === 'income') {
    return tx.amountCents;
  }
  if (tx.type === 'expense') {
    return -tx.amountCents;
  }
  // 'adjustment' stores a signed delta directly
  return tx.amountCents;
}

/**
 * Pure helper that builds or updates a `CatalogItem`, preserving historical prices
 * whenever the price changes (US-05 & US-06).
 */
export function buildUpdatedCatalogRecord(
  existing: CatalogItem | undefined,
  input: {
    id?: string;
    barcode?: string;
    name: string;
    brand?: string;
    category?: string;
    imageUrl?: string | null;
    nutrition?: ProductNutrition;
    priceCents: Cents;
    store?: string;
  },
  nowIso = new Date().toISOString(),
): CatalogItem {
  assertIntegerCents(input.priceCents, 'catalogItem.priceCents');
  if (input.priceCents < 0) {
    throw new RangeError('Catalog item price cannot be negative.');
  }
  const cleanName = input.name.trim();
  if (!cleanName) {
    throw new Error('Catalog item name is required.');
  }
  const cleanBarcode = input.barcode?.trim() || undefined;
  const cleanBrand = input.brand?.trim() || undefined;
  const cleanCategory = input.category?.trim() || undefined;
  const cleanImageUrl =
    input.imageUrl === null ? undefined : input.imageUrl?.trim() || undefined;

  if (!existing) {
    return {
      id: input.id ?? generateId('cat'),
      barcode: cleanBarcode,
      name: cleanName,
      brand: cleanBrand,
      category: cleanCategory,
      imageUrl: cleanImageUrl,
      nutrition: input.nutrition,
      currentPriceCents: input.priceCents,
      priceHistory: [
        {
          priceCents: input.priceCents,
          recordedAt: nowIso,
          store: input.store,
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  }

  const priceChanged = existing.currentPriceCents !== input.priceCents;
  const nextHistory =
    existing.priceHistory.length === 0 || priceChanged
      ? [
          ...existing.priceHistory,
          {
            priceCents: input.priceCents,
            recordedAt: nowIso,
            store: input.store,
          },
        ]
      : existing.priceHistory;

  return {
    ...existing,
    barcode: cleanBarcode ?? existing.barcode,
    name: cleanName,
    brand: cleanBrand ?? existing.brand,
    category: cleanCategory ?? existing.category,
    imageUrl:
      input.imageUrl === null
        ? undefined
        : cleanImageUrl ?? existing.imageUrl,
    nutrition: input.nutrition ?? existing.nutrition,
    currentPriceCents: input.priceCents,
    priceHistory: nextHistory,
    updatedAt: nowIso,
  };
}

// ============================================================================
// US-01: Wallet Balance & Safety Buffer
// ============================================================================

export async function getOrInitWallet(
  database: BSharpDatabase = db,
): Promise<WalletSettings> {
  const existing = await database.wallet.get('primary');
  if (existing) {
    return existing;
  }
  const created = createDefaultWallet();
  await database.wallet.put(created);
  return created;
}

export async function updateSafetyBuffer(
  safetyBufferCents: Cents,
  database: BSharpDatabase = db,
): Promise<WalletSettings> {
  assertIntegerCents(safetyBufferCents, 'safetyBufferCents');
  if (safetyBufferCents < 0) {
    throw new RangeError('Safety Buffer cannot be negative.');
  }
  const nowIso = new Date().toISOString();
  return database.transaction('rw', database.wallet, async () => {
    const wallet = (await database.wallet.get('primary')) ?? createDefaultWallet(nowIso);
    const updated: WalletSettings = {
      ...wallet,
      safetyBufferCents,
      updatedAt: nowIso,
    };
    await database.wallet.put(updated);
    return updated;
  });
}

/**
 * Overrides `currentBalanceCents` and automatically records a `"Balance Adjustment"`
 * audit entry in `transactions` whenever the balance changes (US-01).
 */
export async function overrideCurrentBalance(
  newBalanceCents: Cents,
  options: { note?: string; date?: ISODateString } = {},
  database: BSharpDatabase = db,
): Promise<WalletSettings> {
  assertIntegerCents(newBalanceCents, 'newBalanceCents');
  const nowIso = new Date().toISOString();
  const date = options.date ?? todayISO();

  return database.transaction(
    'rw',
    [database.wallet, database.transactions],
    async () => {
      const wallet = (await database.wallet.get('primary')) ?? createDefaultWallet(nowIso);
      const deltaCents = newBalanceCents - wallet.currentBalanceCents;

      const updated: WalletSettings = {
        ...wallet,
        currentBalanceCents: newBalanceCents,
        updatedAt: nowIso,
      };
      await database.wallet.put(updated);

      if (deltaCents !== 0) {
        const adjustmentTx: Transaction = {
          id: generateId('tx'),
          type: 'adjustment',
          amountCents: deltaCents,
          date,
          description: options.note?.trim() || 'Balance Adjustment',
          category: 'Adjustment',
          source: 'balance-adjustment',
          createdAt: nowIso,
        };
        await database.transactions.add(adjustmentTx);
      }

      return updated;
    },
  );
}

// ============================================================================
// US-02: Actual Transactions (Expenses & Income)
// ============================================================================

export interface RecordTransactionInput {
  type: 'expense' | 'income';
  amountCents: Cents;
  date?: ISODateString;
  description?: string;
  category?: string;
  source?: TransactionSource;
}

export async function recordTransaction(
  input: RecordTransactionInput,
  database: BSharpDatabase = db,
): Promise<Transaction> {
  assertIntegerCents(input.amountCents, 'transaction.amountCents');
  if (input.amountCents <= 0) {
    throw new RangeError('Transaction amount must be greater than zero.');
  }
  const date = input.date ?? todayISO();
  if (!isValidISODate(date)) {
    throw new RangeError(`Invalid transaction date: "${date}"`);
  }
  const nowIso = new Date().toISOString();

  const tx: Transaction = {
    id: generateId('tx'),
    type: input.type,
    amountCents: input.amountCents,
    date,
    description:
      input.description?.trim() || (input.type === 'income' ? 'Income' : 'Expense'),
    category: input.category?.trim() || undefined,
    source: input.source ?? 'manual',
    createdAt: nowIso,
  };

  await database.transaction(
    'rw',
    [database.wallet, database.transactions],
    async () => {
      const wallet = (await database.wallet.get('primary')) ?? createDefaultWallet(nowIso);
      const effectCents = getTransactionBalanceEffectCents(tx);
      await database.transactions.add(tx);
      await database.wallet.put({
        ...wallet,
        currentBalanceCents: wallet.currentBalanceCents + effectCents,
        updatedAt: nowIso,
      });
    },
  );

  return tx;
}

export async function updateTransaction(
  id: string,
  patch: {
    type?: 'expense' | 'income';
    amountCents?: Cents;
    date?: ISODateString;
    description?: string;
    category?: string;
  },
  database: BSharpDatabase = db,
): Promise<Transaction> {
  const nowIso = new Date().toISOString();

  return database.transaction(
    'rw',
    [database.wallet, database.transactions],
    async () => {
      const existing = await database.transactions.get(id);
      if (!existing) {
        throw new Error(`Transaction not found: ${id}`);
      }

      const nextType =
        existing.type === 'adjustment'
          ? 'adjustment'
          : (patch.type ?? existing.type);
      const nextAmount = patch.amountCents ?? existing.amountCents;
      assertIntegerCents(nextAmount, 'transaction.amountCents');
      if (nextType !== 'adjustment' && nextAmount <= 0) {
        throw new RangeError('Transaction amount must be greater than zero.');
      }

      const nextDate = patch.date ?? existing.date;
      if (!isValidISODate(nextDate)) {
        throw new RangeError(`Invalid transaction date: "${nextDate}"`);
      }

      const updated: Transaction = {
        ...existing,
        type: nextType,
        amountCents: nextAmount,
        date: nextDate,
        description:
          patch.description !== undefined
            ? patch.description.trim() || existing.description
            : existing.description,
        category:
          patch.category !== undefined
            ? patch.category.trim() || undefined
            : existing.category,
      };

      const oldEffect = getTransactionBalanceEffectCents(existing);
      const newEffect = getTransactionBalanceEffectCents(updated);
      const netDelta = newEffect - oldEffect;

      await database.transactions.put(updated);

      if (netDelta !== 0) {
        const wallet = (await database.wallet.get('primary')) ?? createDefaultWallet(nowIso);
        await database.wallet.put({
          ...wallet,
          currentBalanceCents: wallet.currentBalanceCents + netDelta,
          updatedAt: nowIso,
        });
      }

      return updated;
    },
  );
}

export async function deleteTransaction(
  id: string,
  database: BSharpDatabase = db,
): Promise<void> {
  const nowIso = new Date().toISOString();
  await database.transaction(
    'rw',
    [database.wallet, database.transactions],
    async () => {
      const existing = await database.transactions.get(id);
      if (!existing) {
        return;
      }
      const previousEffect = getTransactionBalanceEffectCents(existing);
      await database.transactions.delete(id);

      const wallet = (await database.wallet.get('primary')) ?? createDefaultWallet(nowIso);
      await database.wallet.put({
        ...wallet,
        currentBalanceCents: wallet.currentBalanceCents - previousEffect,
        updatedAt: nowIso,
      });
    },
  );
}

// ============================================================================
// US-03: Recurring Commitments
// ============================================================================

export interface SaveRecurringRuleInput {
  id?: string;
  title: string;
  type: 'income' | 'expense';
  amountCents: Cents;
  frequency: RecurringFrequency;
  dayOfMonth?: number;
  dayOfWeek?: number;
  active?: boolean;
}

export async function saveRecurringRule(
  input: SaveRecurringRuleInput,
  database: BSharpDatabase = db,
): Promise<RecurringRule> {
  assertIntegerCents(input.amountCents, 'recurringRule.amountCents');
  if (input.amountCents <= 0) {
    throw new RangeError('Recurring amount must be greater than zero.');
  }
  const cleanTitle = input.title.trim();
  if (!cleanTitle) {
    throw new Error('Recurring commitment title is required.');
  }

  if (input.frequency === 'monthly') {
    if (
      input.dayOfMonth === undefined ||
      !Number.isInteger(input.dayOfMonth) ||
      input.dayOfMonth < 1 ||
      input.dayOfMonth > 31
    ) {
      throw new RangeError('Monthly recurring rule requires dayOfMonth between 1 and 31.');
    }
  } else if (
    input.dayOfWeek === undefined ||
    !Number.isInteger(input.dayOfWeek) ||
    input.dayOfWeek < 0 ||
    input.dayOfWeek > 6
  ) {
    throw new RangeError('Weekly recurring rule requires dayOfWeek between 0 and 6.');
  }

  const nowIso = new Date().toISOString();
  const existing = input.id ? await database.recurringRules.get(input.id) : undefined;

  const rule: RecurringRule = {
    id: existing?.id ?? input.id ?? generateId('rec'),
    title: cleanTitle,
    type: input.type,
    amountCents: input.amountCents,
    frequency: input.frequency,
    dayOfMonth: input.frequency === 'monthly' ? input.dayOfMonth : undefined,
    dayOfWeek: input.frequency === 'weekly' ? input.dayOfWeek : undefined,
    active: input.active ?? existing?.active ?? true,
    settledCycles: existing?.settledCycles ?? [],
    createdAt: existing?.createdAt ?? nowIso,
    updatedAt: nowIso,
  };

  await database.recurringRules.put(rule);
  return rule;
}

export async function toggleRecurringRuleActive(
  id: string,
  active: boolean,
  database: BSharpDatabase = db,
): Promise<void> {
  await database.recurringRules.update(id, {
    active,
    updatedAt: new Date().toISOString(),
  });
}

export async function deleteRecurringRule(
  id: string,
  database: BSharpDatabase = db,
): Promise<void> {
  await database.recurringRules.delete(id);
}

/**
 * Marks a specific due/today recurring cycle occurrence as Paid / Received,
 * logging the actual transaction and recording the cycle key so it is not deducted twice (US-03).
 */
export async function settleRecurringOccurrence(
  ruleId: string,
  occurrenceDate: ISODateString,
  options: { actualAmountCents?: Cents; transactionDate?: ISODateString } = {},
  database: BSharpDatabase = db,
): Promise<Transaction | null> {
  const nowIso = new Date().toISOString();

  return database.transaction(
    'rw',
    [database.wallet, database.transactions, database.recurringRules],
    async () => {
      const rule = await database.recurringRules.get(ruleId);
      if (!rule) {
        throw new Error(`Recurring rule not found: ${ruleId}`);
      }

      const cycleKey = getCycleKeyForRule(rule, occurrenceDate);
      if (rule.settledCycles.includes(cycleKey)) {
        return null;
      }

      const amountCents = options.actualAmountCents ?? rule.amountCents;
      assertIntegerCents(amountCents, 'settledAmountCents');
      if (amountCents <= 0) {
        throw new RangeError('Settled amount must be greater than zero.');
      }

      const tx: Transaction = {
        id: generateId('tx'),
        type: rule.type,
        amountCents,
        date: options.transactionDate ?? todayISO(),
        description: rule.title,
        category: 'Recurring',
        source: 'recurring',
        createdAt: nowIso,
      };

      const wallet = (await database.wallet.get('primary')) ?? createDefaultWallet(nowIso);
      const effectCents = getTransactionBalanceEffectCents(tx);

      await database.recurringRules.put({
        ...rule,
        settledCycles: [...rule.settledCycles, cycleKey],
        updatedAt: nowIso,
      });
      await database.transactions.add(tx);
      await database.wallet.put({
        ...wallet,
        currentBalanceCents: wallet.currentBalanceCents + effectCents,
        updatedAt: nowIso,
      });

      return tx;
    },
  );
}

// ============================================================================
// US-05 & US-06: Local Product Catalog & Price History
// ============================================================================

export async function findCatalogItemByBarcode(
  barcode: string,
  database: BSharpDatabase = db,
): Promise<CatalogItem | undefined> {
  const normalized = barcode.trim();
  if (!normalized) {
    return undefined;
  }
  return database.catalogItems.where('barcode').equals(normalized).first();
}

export async function searchCatalogItems(
  query: string,
  database: BSharpDatabase = db,
): Promise<CatalogItem[]> {
  const normalized = query.trim().toLowerCase();
  const all = await database.catalogItems.toArray();
  const filtered = normalized
    ? all.filter(
        (item) =>
          item.name.toLowerCase().includes(normalized) ||
          (item.brand && item.brand.toLowerCase().includes(normalized)) ||
          (item.barcode && item.barcode.includes(normalized)) ||
          (item.category && item.category.toLowerCase().includes(normalized)),
      )
    : all;

  return filtered.sort((a, b) => a.name.localeCompare(b.name));
}

export async function upsertCatalogItem(
  input: {
    id?: string;
    barcode?: string;
    name: string;
    brand?: string;
    category?: string;
    imageUrl?: string | null;
    nutrition?: ProductNutrition;
    priceCents: Cents;
    store?: string;
  },
  database: BSharpDatabase = db,
): Promise<CatalogItem> {
  const nowIso = new Date().toISOString();
  return database.transaction('rw', database.catalogItems, async () => {
    let existing = input.id
      ? await database.catalogItems.get(input.id)
      : undefined;

    if (!existing && input.barcode?.trim()) {
      existing = await database.catalogItems
        .where('barcode')
        .equals(input.barcode.trim())
        .first();
    }

    const record = buildUpdatedCatalogRecord(existing, input, nowIso);
    await database.catalogItems.put(record);
    return record;
  });
}

export async function deleteCatalogItem(
  id: string,
  database: BSharpDatabase = db,
): Promise<void> {
  await database.catalogItems.delete(id);
}

// ============================================================================
// US-07: Shopping Plans, Baskets, What-If Toggles & Overdue Management
// ============================================================================

export async function createBasket(
  input: { name: string; targetDate: ISODateString },
  database: BSharpDatabase = db,
): Promise<Basket> {
  const cleanName = input.name.trim();
  if (!cleanName) {
    throw new Error('Basket name is required.');
  }
  if (!isValidISODate(input.targetDate)) {
    throw new RangeError(`Invalid basket targetDate: "${input.targetDate}"`);
  }
  const nowIso = new Date().toISOString();
  const basket: Basket = {
    id: generateId('bsk'),
    name: cleanName,
    targetDate: input.targetDate,
    active: true,
    status: 'planned',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  await database.baskets.add(basket);
  return basket;
}

export async function toggleBasketActive(
  basketId: string,
  active: boolean,
  database: BSharpDatabase = db,
): Promise<void> {
  await database.baskets.update(basketId, {
    active,
    updatedAt: new Date().toISOString(),
  });
}

export async function rescheduleBasket(
  basketId: string,
  newTargetDate: ISODateString,
  database: BSharpDatabase = db,
): Promise<void> {
  if (!isValidISODate(newTargetDate)) {
    throw new RangeError(`Invalid targetDate: "${newTargetDate}"`);
  }
  const nowIso = new Date().toISOString();
  await database.transaction(
    'rw',
    [database.baskets, database.plannedItems],
    async () => {
      await database.baskets.update(basketId, {
        targetDate: newTargetDate,
        updatedAt: nowIso,
      });
      await database.plannedItems
        .where('basketId')
        .equals(basketId)
        .filter((item) => item.status === 'planned')
        .modify({ scheduledDate: newTargetDate, updatedAt: nowIso });
    },
  );
}

export async function discardBasket(
  basketId: string,
  database: BSharpDatabase = db,
): Promise<void> {
  const nowIso = new Date().toISOString();
  await database.transaction(
    'rw',
    [database.baskets, database.plannedItems],
    async () => {
      await database.baskets.update(basketId, {
        status: 'discarded',
        active: false,
        updatedAt: nowIso,
      });
      await database.plannedItems
        .where('basketId')
        .equals(basketId)
        .filter((item) => item.status === 'planned')
        .modify({ status: 'discarded', active: false, updatedAt: nowIso });
    },
  );
}

export async function deleteBasket(
  basketId: string,
  database: BSharpDatabase = db,
): Promise<void> {
  await database.transaction(
    'rw',
    [database.baskets, database.plannedItems],
    async () => {
      await database.plannedItems.where('basketId').equals(basketId).delete();
      await database.baskets.delete(basketId);
    },
  );
}

export interface AddPlannedItemInput {
  basketId?: string;
  catalogItemId?: string;
  barcode?: string;
  name: string;
  quantity: number;
  unitPriceCents: Cents;
  scheduledDate: ISODateString;
  active?: boolean;
}

export async function addPlannedItem(
  input: AddPlannedItemInput,
  database: BSharpDatabase = db,
): Promise<PlannedItem> {
  assertIntegerCents(input.unitPriceCents, 'plannedItem.unitPriceCents');
  if (input.unitPriceCents < 0) {
    throw new RangeError('Unit price cannot be negative.');
  }
  if (!Number.isFinite(input.quantity) || input.quantity <= 0) {
    throw new RangeError('Quantity must be greater than zero.');
  }
  if (!isValidISODate(input.scheduledDate)) {
    throw new RangeError(`Invalid scheduledDate: "${input.scheduledDate}"`);
  }
  const cleanName = input.name.trim();
  if (!cleanName) {
    throw new Error('Planned item name is required.');
  }

  const nowIso = new Date().toISOString();
  const item: PlannedItem = {
    id: generateId('pln'),
    basketId: input.basketId,
    catalogItemId: input.catalogItemId,
    barcode: input.barcode?.trim() || undefined,
    name: cleanName,
    quantity: input.quantity,
    unitPriceCents: input.unitPriceCents,
    scheduledDate: input.scheduledDate,
    active: input.active ?? true,
    status: 'planned',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  await database.plannedItems.add(item);
  return item;
}

export async function updatePlannedItem(
  itemId: string,
  patch: Partial<Pick<PlannedItem, 'name' | 'quantity' | 'unitPriceCents' | 'scheduledDate' | 'active' | 'basketId'>>,
  database: BSharpDatabase = db,
): Promise<void> {
  if (patch.unitPriceCents !== undefined) {
    assertIntegerCents(patch.unitPriceCents, 'plannedItem.unitPriceCents');
  }
  if (patch.scheduledDate !== undefined && !isValidISODate(patch.scheduledDate)) {
    throw new RangeError(`Invalid scheduledDate: "${patch.scheduledDate}"`);
  }
  await database.plannedItems.update(itemId, {
    ...patch,
    updatedAt: new Date().toISOString(),
  });
}

export async function togglePlannedItemActive(
  itemId: string,
  active: boolean,
  database: BSharpDatabase = db,
): Promise<void> {
  await updatePlannedItem(itemId, { active }, database);
}

export async function reschedulePlannedItem(
  itemId: string,
  newDate: ISODateString,
  database: BSharpDatabase = db,
): Promise<void> {
  await updatePlannedItem(itemId, { scheduledDate: newDate }, database);
}

export async function discardPlannedItem(
  itemId: string,
  database: BSharpDatabase = db,
): Promise<void> {
  await database.plannedItems.update(itemId, {
    status: 'discarded',
    active: false,
    updatedAt: new Date().toISOString(),
  });
}

export async function deletePlannedItem(
  itemId: string,
  database: BSharpDatabase = db,
): Promise<void> {
  await database.plannedItems.delete(itemId);
}

/**
 * Converts a single planned item into an actual expense transaction without double-counting (US-07).
 */
export async function markPlannedItemPurchased(
  itemId: string,
  options: { finalAmountCents?: Cents; date?: ISODateString } = {},
  database: BSharpDatabase = db,
): Promise<Transaction> {
  const nowIso = new Date().toISOString();
  return database.transaction(
    'rw',
    [database.wallet, database.transactions, database.plannedItems],
    async () => {
      const item = await database.plannedItems.get(itemId);
      if (!item) {
        throw new Error(`Planned item not found: ${itemId}`);
      }
      if (item.status === 'purchased') {
        throw new Error('Planned item is already marked as purchased.');
      }

      const computedTotal = multiplyCents(item.unitPriceCents, item.quantity);
      const finalAmount = options.finalAmountCents ?? computedTotal;
      assertIntegerCents(finalAmount, 'finalAmountCents');
      if (finalAmount <= 0) {
        throw new RangeError('Final purchase amount must be greater than zero.');
      }

      const tx: Transaction = {
        id: generateId('tx'),
        type: 'expense',
        amountCents: finalAmount,
        date: options.date ?? todayISO(),
        description: item.name,
        category: 'Planned Purchase',
        source: 'planned-item',
        createdAt: nowIso,
      };

      const wallet = (await database.wallet.get('primary')) ?? createDefaultWallet(nowIso);

      await database.plannedItems.put({
        ...item,
        status: 'purchased',
        purchasedAt: nowIso,
        updatedAt: nowIso,
      });
      await database.transactions.add(tx);
      await database.wallet.put({
        ...wallet,
        currentBalanceCents: wallet.currentBalanceCents - finalAmount,
        updatedAt: nowIso,
      });

      return tx;
    },
  );
}

/**
 * Marks a planned basket as completed, creating the real expense transaction (with optional
 * receipt total adjustment) and removing active items from pending simulated deductions (US-07).
 */
export async function markBasketCompleted(
  basketId: string,
  options: { finalReceiptTotalCents?: Cents; date?: ISODateString } = {},
  database: BSharpDatabase = db,
): Promise<Transaction> {
  const nowIso = new Date().toISOString();
  return database.transaction(
    'rw',
    [database.wallet, database.transactions, database.baskets, database.plannedItems],
    async () => {
      const basket = await database.baskets.get(basketId);
      if (!basket) {
        throw new Error(`Basket not found: ${basketId}`);
      }
      if (basket.status === 'completed') {
        throw new Error('Basket is already marked as completed.');
      }

      const basketItems = await database.plannedItems
        .where('basketId')
        .equals(basketId)
        .toArray();
      const computedSubtotal = calculateBasketSubtotalCents(basketId, basketItems, {
        activeOnly: true,
      });
      const finalTotal = options.finalReceiptTotalCents ?? computedSubtotal;
      assertIntegerCents(finalTotal, 'finalReceiptTotalCents');
      if (finalTotal <= 0) {
        throw new RangeError('Final receipt total must be greater than zero.');
      }

      const tx: Transaction = {
        id: generateId('tx'),
        type: 'expense',
        amountCents: finalTotal,
        date: options.date ?? todayISO(),
        description: basket.name,
        category: 'Groceries',
        source: 'basket',
        createdAt: nowIso,
      };

      const wallet = (await database.wallet.get('primary')) ?? createDefaultWallet(nowIso);

      await database.baskets.put({
        ...basket,
        status: 'completed',
        completedAt: nowIso,
        updatedAt: nowIso,
      });

      for (const item of basketItems) {
        if (item.status === 'planned' && item.active) {
          await database.plannedItems.put({
            ...item,
            status: 'purchased',
            purchasedAt: nowIso,
            updatedAt: nowIso,
          });
        }
      }

      await database.transactions.add(tx);
      await database.wallet.put({
        ...wallet,
        currentBalanceCents: wallet.currentBalanceCents - finalTotal,
        updatedAt: nowIso,
      });

      return tx;
    },
  );
}

// ============================================================================
// US-08: Live In-Store Shop Mode Persistence & Atomic Checkout
// ============================================================================

export async function getOrInitShopSession(
  database: BSharpDatabase = db,
): Promise<ShopSession> {
  const existing = await database.shopSession.get('active');
  if (existing) {
    return existing;
  }
  const idle = createIdleShopSession();
  await database.shopSession.put(idle);
  return idle;
}

export async function startShopSession(
  options: { linkedBasketId?: string; tripLimitCents?: Cents } = {},
  database: BSharpDatabase = db,
): Promise<ShopSession> {
  if (options.tripLimitCents !== undefined) {
    assertIntegerCents(options.tripLimitCents, 'tripLimitCents');
    if (options.tripLimitCents < 0) {
      throw new RangeError('Trip spending limit cannot be negative.');
    }
  }

  const nowIso = new Date().toISOString();

  return database.transaction(
    'rw',
    [database.shopSession, database.plannedItems],
    async () => {
      let initialItems: ShopCartItem[] = [];

      if (options.linkedBasketId) {
        const basketItems = await database.plannedItems
          .where('basketId')
          .equals(options.linkedBasketId)
          .toArray();
        initialItems = basketItems
          .filter((item) => item.status === 'planned' && item.active)
          .map((item) => ({
            id: generateId('cart'),
            catalogItemId: item.catalogItemId,
            barcode: item.barcode,
            name: item.name,
            quantity: item.quantity,
            unitPriceCents: item.unitPriceCents,
            addedAt: nowIso,
          }));
      }

      const session: ShopSession = {
        id: 'active',
        status: 'active',
        linkedBasketId: options.linkedBasketId,
        tripLimitCents: options.tripLimitCents,
        items: initialItems,
        startedAt: nowIso,
        updatedAt: nowIso,
      };

      await database.shopSession.put(session);
      return session;
    },
  );
}

export async function addOrIncrementShopCartItem(
  input: {
    catalogItemId?: string;
    barcode?: string;
    name: string;
    brand?: string;
    quantity?: number;
    unitPriceCents: Cents;
  },
  database: BSharpDatabase = db,
): Promise<ShopSession> {
  assertIntegerCents(input.unitPriceCents, 'cartItem.unitPriceCents');
  if (input.unitPriceCents < 0) {
    throw new RangeError('Cart item unit price cannot be negative.');
  }
  const addQty = input.quantity ?? 1;
  if (!Number.isFinite(addQty) || addQty <= 0) {
    throw new RangeError('Cart item quantity must be greater than zero.');
  }

  const nowIso = new Date().toISOString();
  const cleanBarcode = input.barcode?.trim() || undefined;

  return database.transaction('rw', database.shopSession, async () => {
    const session = (await database.shopSession.get('active')) ?? {
      ...createIdleShopSession(nowIso),
      status: 'active' as const,
      startedAt: nowIso,
    };

    const matchIndex = session.items.findIndex(
      (it) =>
        (cleanBarcode && it.barcode === cleanBarcode) ||
        (input.catalogItemId && it.catalogItemId === input.catalogItemId),
    );

    let nextItems: ShopCartItem[];
    if (matchIndex >= 0) {
      nextItems = session.items.map((it, idx) =>
        idx === matchIndex
          ? {
              ...it,
              name: input.name.trim() || it.name,
              brand: input.brand?.trim() || it.brand,
              quantity: Math.round((it.quantity + addQty) * 1000) / 1000,
              unitPriceCents: input.unitPriceCents,
            }
          : it,
      );
    } else {
      nextItems = [
        ...session.items,
        {
          id: generateId('cart'),
          catalogItemId: input.catalogItemId,
          barcode: cleanBarcode,
          name: input.name.trim(),
          brand: input.brand?.trim() || undefined,
          quantity: addQty,
          unitPriceCents: input.unitPriceCents,
          addedAt: nowIso,
        },
      ];
    }

    const updated: ShopSession = {
      ...session,
      status: 'active',
      items: nextItems,
      updatedAt: nowIso,
    };
    await database.shopSession.put(updated);
    return updated;
  });
}

export async function updateShopCartItem(
  cartItemId: string,
  patch: { quantity?: number; unitPriceCents?: Cents; name?: string },
  database: BSharpDatabase = db,
): Promise<ShopSession> {
  if (patch.unitPriceCents !== undefined) {
    assertIntegerCents(patch.unitPriceCents, 'cartItem.unitPriceCents');
  }
  const nowIso = new Date().toISOString();

  return database.transaction('rw', database.shopSession, async () => {
    const session = await getOrInitShopSession(database);
    let nextItems: ShopCartItem[];

    if (patch.quantity !== undefined && patch.quantity <= 0) {
      nextItems = session.items.filter((it) => it.id !== cartItemId);
    } else {
      nextItems = session.items.map((it) =>
        it.id === cartItemId
          ? {
              ...it,
              name: patch.name !== undefined ? patch.name.trim() || it.name : it.name,
              quantity: patch.quantity ?? it.quantity,
              unitPriceCents: patch.unitPriceCents ?? it.unitPriceCents,
            }
          : it,
      );
    }

    const updated: ShopSession = {
      ...session,
      items: nextItems,
      updatedAt: nowIso,
    };
    await database.shopSession.put(updated);
    return updated;
  });
}

export async function updateShopTripLimit(
  tripLimitCents: Cents | undefined,
  database: BSharpDatabase = db,
): Promise<ShopSession> {
  if (tripLimitCents !== undefined) {
    assertIntegerCents(tripLimitCents, 'tripLimitCents');
    if (tripLimitCents < 0) {
      throw new RangeError('Trip spending limit cannot be negative.');
    }
  }
  const nowIso = new Date().toISOString();
  return database.transaction('rw', database.shopSession, async () => {
    const session = await getOrInitShopSession(database);
    const updated: ShopSession = {
      ...session,
      tripLimitCents,
      updatedAt: nowIso,
    };
    await database.shopSession.put(updated);
    return updated;
  });
}

export async function cancelShopSession(
  database: BSharpDatabase = db,
): Promise<void> {
  await database.shopSession.put(createIdleShopSession());
}

/**
 * Saves an active Shop Mode cart as a planned Basket without modifying actual wallet balance (US-08).
 */
export async function saveShopSessionAsPlannedBasket(
  input: { name: string; targetDate: ISODateString },
  database: BSharpDatabase = db,
): Promise<Basket> {
  const cleanName = input.name.trim();
  if (!cleanName) {
    throw new Error('Basket name is required.');
  }
  if (!isValidISODate(input.targetDate)) {
    throw new RangeError(`Invalid targetDate: "${input.targetDate}"`);
  }
  const nowIso = new Date().toISOString();

  return database.transaction(
    'rw',
    [database.baskets, database.plannedItems, database.shopSession],
    async () => {
      const session = await getOrInitShopSession(database);
      if (session.items.length === 0) {
        throw new Error('Cannot save an empty cart as a basket.');
      }

      const basket: Basket = {
        id: generateId('bsk'),
        name: cleanName,
        targetDate: input.targetDate,
        active: true,
        status: 'planned',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await database.baskets.add(basket);

      const planned: PlannedItem[] = session.items.map((it) => ({
        id: generateId('pln'),
        basketId: basket.id,
        catalogItemId: it.catalogItemId,
        barcode: it.barcode,
        name: it.name,
        quantity: it.quantity,
        unitPriceCents: it.unitPriceCents,
        scheduledDate: input.targetDate,
        active: true,
        status: 'planned',
        createdAt: nowIso,
        updatedAt: nowIso,
      }));
      await database.plannedItems.bulkAdd(planned);
      await database.shopSession.put(createIdleShopSession(nowIso));

      return basket;
    },
  );
}

/**
 * Completes an active Shop Mode session atomically (US-08):
 * 1. Logs the actual expense transaction (supporting optional receipt total adjustment) & updates wallet balance.
 * 2. Saves/updates barcoded or catalog-linked items and price history in the Local Catalog.
 * 3. Marks any linked planned basket as completed to prevent double-counting.
 * 4. Resets the active Shop Mode session.
 */
export async function checkoutShopSession(
  options: {
    finalReceiptTotalCents?: Cents;
    description?: string;
    date?: ISODateString;
    saveAllItemsToCatalog?: boolean;
  } = {},
  database: BSharpDatabase = db,
): Promise<Transaction> {
  const nowIso = new Date().toISOString();

  return database.transaction(
    'rw',
    [
      database.wallet,
      database.transactions,
      database.catalogItems,
      database.baskets,
      database.plannedItems,
      database.shopSession,
    ],
    async () => {
      const session = await getOrInitShopSession(database);
      if (session.status !== 'active' || session.items.length === 0) {
        throw new Error('Cannot checkout an empty or inactive Shop Mode session.');
      }

      const computedTotal = calculateShopCartTotalCents(session.items);
      const finalTotal = options.finalReceiptTotalCents ?? computedTotal;
      assertIntegerCents(finalTotal, 'finalReceiptTotalCents');
      if (finalTotal <= 0) {
        throw new RangeError('Checkout total must be greater than zero.');
      }

      let defaultDescription = 'In-Store Shopping Trip';
      if (session.linkedBasketId) {
        const linkedBasket = await database.baskets.get(session.linkedBasketId);
        if (linkedBasket) {
          defaultDescription = linkedBasket.name;
          await database.baskets.put({
            ...linkedBasket,
            status: 'completed',
            completedAt: nowIso,
            updatedAt: nowIso,
          });
          await database.plannedItems
            .where('basketId')
            .equals(linkedBasket.id)
            .filter((it) => it.status === 'planned')
            .modify({
              status: 'purchased',
              purchasedAt: nowIso,
              updatedAt: nowIso,
            });
        }
      }

      // Sync scanned or catalog-linked items back to Local Catalog + price history
      for (const item of session.items) {
        const shouldSync =
          Boolean(options.saveAllItemsToCatalog) ||
          Boolean(item.barcode) ||
          Boolean(item.catalogItemId);
        if (!shouldSync) {
          continue;
        }

        let existing = item.catalogItemId
          ? await database.catalogItems.get(item.catalogItemId)
          : undefined;
        if (!existing && item.barcode) {
          existing = await database.catalogItems
            .where('barcode')
            .equals(item.barcode)
            .first();
        }

        const updatedCatalog = buildUpdatedCatalogRecord(
          existing,
          {
            id: existing?.id ?? item.catalogItemId,
            barcode: item.barcode,
            name: item.name,
            brand: item.brand,
            priceCents: item.unitPriceCents,
          },
          nowIso,
        );
        await database.catalogItems.put(updatedCatalog);
      }

      const tx: Transaction = {
        id: generateId('tx'),
        type: 'expense',
        amountCents: finalTotal,
        date: options.date ?? todayISO(),
        description: options.description?.trim() || defaultDescription,
        category: 'Groceries',
        source: 'shop-mode',
        createdAt: nowIso,
      };

      const wallet = (await database.wallet.get('primary')) ?? createDefaultWallet(nowIso);
      await database.transactions.add(tx);
      await database.wallet.put({
        ...wallet,
        currentBalanceCents: wallet.currentBalanceCents - finalTotal,
        updatedAt: nowIso,
      });
      await database.shopSession.put(createIdleShopSession(nowIso));

      return tx;
    },
  );
}

// ============================================================================
// Phase 2: CSV Import Profiles & Atomic Batch Reconciliation
// ============================================================================

export type SaveCsvProfileInput = Omit<
  CsvImportProfile,
  'id' | 'createdAt' | 'updatedAt'
> & { id?: string };

export async function listCsvProfiles(
  database: BSharpDatabase = db,
): Promise<CsvImportProfile[]> {
  return database.csvProfiles.orderBy('name').toArray();
}

export async function saveCsvProfile(
  input: SaveCsvProfileInput,
  database: BSharpDatabase = db,
): Promise<CsvImportProfile> {
  const cleanName = input.name.trim();
  if (!cleanName) {
    throw new Error('CSV profile name is required.');
  }
  if (!Number.isInteger(input.skipRows) || input.skipRows < 0) {
    throw new RangeError('skipRows must be a non-negative integer.');
  }
  if (!Number.isInteger(input.dateColumn) || input.dateColumn < 0) {
    throw new RangeError('dateColumn must be a non-negative integer.');
  }
  if (!Number.isInteger(input.descriptionColumn) || input.descriptionColumn < 0) {
    throw new RangeError('descriptionColumn must be a non-negative integer.');
  }
  if (input.amountMode === 'signed') {
    if (
      input.amountColumn === undefined ||
      !Number.isInteger(input.amountColumn) ||
      input.amountColumn < 0
    ) {
      throw new RangeError('Signed amount mode requires a valid amountColumn.');
    }
  } else if (
    input.debitColumn === undefined ||
    input.creditColumn === undefined ||
    !Number.isInteger(input.debitColumn) ||
    !Number.isInteger(input.creditColumn) ||
    input.debitColumn < 0 ||
    input.creditColumn < 0
  ) {
    throw new RangeError('Split amount mode requires valid debitColumn and creditColumn.');
  }

  const nowIso = new Date().toISOString();
  const existing = input.id ? await database.csvProfiles.get(input.id) : undefined;

  const profile: CsvImportProfile = {
    id: existing?.id ?? input.id ?? generateId('csvp'),
    name: cleanName,
    delimiter: input.delimiter,
    hasHeader: input.hasHeader,
    skipRows: input.skipRows,
    dateColumn: input.dateColumn,
    dateFormat: input.dateFormat,
    descriptionColumn: input.descriptionColumn,
    amountMode: input.amountMode,
    amountColumn: input.amountMode === 'signed' ? input.amountColumn : undefined,
    debitColumn: input.amountMode === 'split' ? input.debitColumn : undefined,
    creditColumn: input.amountMode === 'split' ? input.creditColumn : undefined,
    decimalSeparator: input.decimalSeparator,
    categoryColumn: input.categoryColumn,
    createdAt: existing?.createdAt ?? nowIso,
    updatedAt: nowIso,
  };

  await database.csvProfiles.put(profile);
  return profile;
}

export async function deleteCsvProfile(
  id: string,
  database: BSharpDatabase = db,
): Promise<void> {
  await database.csvProfiles.delete(id);
}

export type CsvImportDecision =
  | { action: 'skip'; row: NormalizedCsvRow }
  | { action: 'import-new'; row: NormalizedCsvRow; category?: string }
  | {
      action: 'settle-recurring';
      row: NormalizedCsvRow;
      ruleId: string;
      occurrenceDate: ISODateString;
    }
  | { action: 'complete-basket'; row: NormalizedCsvRow; basketId: string }
  | { action: 'purchase-planned-item'; row: NormalizedCsvRow; itemId: string };

export interface CommitCsvImportOptions {
  /**
   * When `true`, updates `wallet.currentBalanceCents` by the net delta of all
   * imported/reconciled transactions. When `false`, imports historically without
   * changing the current wallet balance.
   */
  applyToWalletBalance: boolean;
  importBatchId?: string;
}

export interface CommitCsvImportResult {
  importBatchId: string;
  importedNewCount: number;
  settledRecurringCount: number;
  completedBasketsCount: number;
  purchasedPlannedItemsCount: number;
  skippedCount: number;
  netBalanceDeltaCents: Cents;
  appliedToWalletBalance: boolean;
  createdTransactionIds: string[];
}

/**
 * Atomically executes all user-approved CSV import and reconciliation decisions
 * inside a single IndexedDB read-write transaction (Phase 2 — Step 4).
 */
export async function commitCsvImportBatch(
  decisions: readonly CsvImportDecision[],
  options: CommitCsvImportOptions,
  database: BSharpDatabase = db,
): Promise<CommitCsvImportResult> {
  const nowIso = new Date().toISOString();
  const importBatchId = options.importBatchId ?? generateId('batch');

  return database.transaction(
    'rw',
    [
      database.wallet,
      database.transactions,
      database.recurringRules,
      database.baskets,
      database.plannedItems,
    ],
    async () => {
      let importedNewCount = 0;
      let settledRecurringCount = 0;
      let completedBasketsCount = 0;
      let purchasedPlannedItemsCount = 0;
      let skippedCount = 0;
      let netBalanceDeltaCents: Cents = 0;
      const createdTransactionIds: string[] = [];

      for (const decision of decisions) {
        if (decision.action === 'skip') {
          skippedCount += 1;
          continue;
        }

        const { row } = decision;
        assertIntegerCents(row.amountCents, 'csvRow.amountCents');
        if (row.amountCents <= 0) {
          throw new RangeError('Imported transaction amount must be greater than zero.');
        }
        if (!isValidISODate(row.date)) {
          throw new RangeError(`Invalid imported transaction date: "${row.date}"`);
        }

        if (decision.action === 'import-new') {
          const tx: Transaction = {
            id: generateId('tx'),
            type: row.type,
            amountCents: row.amountCents,
            date: row.date,
            description:
              row.description.trim() ||
              (row.type === 'income' ? 'Imported Income' : 'Imported Expense'),
            category: decision.category?.trim() || row.category || undefined,
            source: 'csv-import',
            externalHash: row.externalHash,
            importBatchId,
            createdAt: nowIso,
          };
          await database.transactions.add(tx);
          createdTransactionIds.push(tx.id);
          netBalanceDeltaCents += getTransactionBalanceEffectCents(tx);
          importedNewCount += 1;
          continue;
        }

        if (decision.action === 'settle-recurring') {
          const rule = await database.recurringRules.get(decision.ruleId);
          if (!rule) {
            throw new Error(`Recurring rule not found: ${decision.ruleId}`);
          }
          const cycleKey = getCycleKeyForRule(rule, decision.occurrenceDate);
          if (!rule.settledCycles.includes(cycleKey)) {
            await database.recurringRules.put({
              ...rule,
              settledCycles: [...rule.settledCycles, cycleKey],
              updatedAt: nowIso,
            });
          }

          const tx: Transaction = {
            id: generateId('tx'),
            type: row.type,
            amountCents: row.amountCents,
            date: row.date,
            description: row.description.trim() || rule.title,
            category: row.category || 'Recurring',
            source: 'csv-import',
            externalHash: row.externalHash,
            importBatchId,
            createdAt: nowIso,
          };
          await database.transactions.add(tx);
          createdTransactionIds.push(tx.id);
          netBalanceDeltaCents += getTransactionBalanceEffectCents(tx);
          settledRecurringCount += 1;
          continue;
        }

        if (decision.action === 'complete-basket') {
          const basket = await database.baskets.get(decision.basketId);
          if (!basket) {
            throw new Error(`Basket not found: ${decision.basketId}`);
          }
          if (basket.status !== 'completed') {
            await database.baskets.put({
              ...basket,
              status: 'completed',
              completedAt: nowIso,
              updatedAt: nowIso,
            });
            const basketItems = await database.plannedItems
              .where('basketId')
              .equals(basket.id)
              .toArray();
            for (const item of basketItems) {
              if (item.status === 'planned' && item.active) {
                await database.plannedItems.put({
                  ...item,
                  status: 'purchased',
                  purchasedAt: nowIso,
                  updatedAt: nowIso,
                });
              }
            }
          }

          const tx: Transaction = {
            id: generateId('tx'),
            type: 'expense',
            amountCents: row.amountCents,
            date: row.date,
            description: row.description.trim() || basket.name,
            category: row.category || 'Groceries',
            source: 'csv-import',
            externalHash: row.externalHash,
            importBatchId,
            createdAt: nowIso,
          };
          await database.transactions.add(tx);
          createdTransactionIds.push(tx.id);
          netBalanceDeltaCents += getTransactionBalanceEffectCents(tx);
          completedBasketsCount += 1;
          continue;
        }

        if (decision.action === 'purchase-planned-item') {
          const item = await database.plannedItems.get(decision.itemId);
          if (!item) {
            throw new Error(`Planned item not found: ${decision.itemId}`);
          }
          if (item.status !== 'purchased') {
            await database.plannedItems.put({
              ...item,
              status: 'purchased',
              purchasedAt: nowIso,
              updatedAt: nowIso,
            });
          }

          const tx: Transaction = {
            id: generateId('tx'),
            type: 'expense',
            amountCents: row.amountCents,
            date: row.date,
            description: row.description.trim() || item.name,
            category: row.category || 'Planned Purchase',
            source: 'csv-import',
            externalHash: row.externalHash,
            importBatchId,
            createdAt: nowIso,
          };
          await database.transactions.add(tx);
          createdTransactionIds.push(tx.id);
          netBalanceDeltaCents += getTransactionBalanceEffectCents(tx);
          purchasedPlannedItemsCount += 1;
        }
      }

      if (options.applyToWalletBalance && netBalanceDeltaCents !== 0) {
        const wallet = (await database.wallet.get('primary')) ?? createDefaultWallet(nowIso);
        await database.wallet.put({
          ...wallet,
          currentBalanceCents: wallet.currentBalanceCents + netBalanceDeltaCents,
          updatedAt: nowIso,
        });
      }

      return {
        importBatchId,
        importedNewCount,
        settledRecurringCount,
        completedBasketsCount,
        purchasedPlannedItemsCount,
        skippedCount,
        netBalanceDeltaCents,
        appliedToWalletBalance: options.applyToWalletBalance,
        createdTransactionIds,
      };
    },
  );
}

// ============================================================================
// Phase 2: Digital Receipt Catalog Sync & Optional Expense Reconciliation
// ============================================================================

export interface ReceiptImportLineInput {
  name: string;
  quantity: number;
  unitPriceCents: Cents;
  matchedCatalogItemId?: string;
}

export interface CommitReceiptImportInput {
  items: readonly ReceiptImportLineInput[];
  storeName?: string;
  date: ISODateString;
  logExpenseTransaction: boolean;
  finalReceiptTotalCents?: Cents;
  reconcileBasketId?: string;
}

export interface CommitReceiptImportResult {
  catalogCreatedCount: number;
  catalogUpdatedCount: number;
  loggedTransactionId?: string;
  reconciledBasketId?: string;
}

/**
 * Atomically upserts extracted receipt line items into the Local Catalog (preserving
 * timestamped price history with store metadata) and optionally logs the receipt total
 * as an actual expense transaction or completes a linked planned basket (Phase 2 — Step 7).
 */
export async function commitReceiptImport(
  input: CommitReceiptImportInput,
  database: BSharpDatabase = db,
): Promise<CommitReceiptImportResult> {
  if (!isValidISODate(input.date)) {
    throw new RangeError(`Invalid receipt date: "${input.date}"`);
  }
  const nowIso = new Date().toISOString();
  const cleanStore = input.storeName?.trim() || undefined;

  return database.transaction(
    'rw',
    [
      database.catalogItems,
      database.wallet,
      database.transactions,
      database.baskets,
      database.plannedItems,
    ],
    async () => {
      let catalogCreatedCount = 0;
      let catalogUpdatedCount = 0;

      for (const item of input.items) {
        const cleanName = item.name.trim();
        if (!cleanName) continue;
        assertIntegerCents(item.unitPriceCents, 'receiptItem.unitPriceCents');
        if (item.unitPriceCents < 0) {
          throw new RangeError('Receipt item price cannot be negative.');
        }

        const existing = item.matchedCatalogItemId
          ? await database.catalogItems.get(item.matchedCatalogItemId)
          : undefined;

        const record = buildUpdatedCatalogRecord(
          existing,
          {
            id: existing?.id,
            name: existing ? existing.name : cleanName,
            priceCents: item.unitPriceCents,
            store: cleanStore,
          },
          nowIso,
        );
        await database.catalogItems.put(record);
        if (existing) {
          catalogUpdatedCount += 1;
        } else {
          catalogCreatedCount += 1;
        }
      }

      let loggedTransactionId: string | undefined;
      let reconciledBasketId: string | undefined;

      if (input.logExpenseTransaction) {
        const computedSum = input.items.reduce(
          (sum, it) => sum + multiplyCents(it.unitPriceCents, it.quantity),
          0,
        );
        const finalTotal = input.finalReceiptTotalCents ?? computedSum;
        assertIntegerCents(finalTotal, 'finalReceiptTotalCents');
        if (finalTotal <= 0) {
          throw new RangeError('Receipt total must be greater than zero.');
        }

        let description = cleanStore ? `${cleanStore} Receipt` : 'Digital Receipt';
        if (input.reconcileBasketId) {
          const basket = await database.baskets.get(input.reconcileBasketId);
          if (basket && basket.status !== 'completed') {
            description = cleanStore ? `${cleanStore} · ${basket.name}` : basket.name;
            await database.baskets.put({
              ...basket,
              status: 'completed',
              completedAt: nowIso,
              updatedAt: nowIso,
            });
            const basketItems = await database.plannedItems
              .where('basketId')
              .equals(basket.id)
              .toArray();
            for (const pItem of basketItems) {
              if (pItem.status === 'planned' && pItem.active) {
                await database.plannedItems.put({
                  ...pItem,
                  status: 'purchased',
                  purchasedAt: nowIso,
                  updatedAt: nowIso,
                });
              }
            }
            reconciledBasketId = basket.id;
          }
        }

        const tx: Transaction = {
          id: generateId('tx'),
          type: 'expense',
          amountCents: finalTotal,
          date: input.date,
          description,
          category: 'Groceries',
          source: 'receipt-import',
          createdAt: nowIso,
        };
        await database.transactions.add(tx);
        loggedTransactionId = tx.id;

        const wallet = (await database.wallet.get('primary')) ?? createDefaultWallet(nowIso);
        await database.wallet.put({
          ...wallet,
          currentBalanceCents: wallet.currentBalanceCents - finalTotal,
          updatedAt: nowIso,
        });
      }

      return {
        catalogCreatedCount,
        catalogUpdatedCount,
        loggedTransactionId,
        reconciledBasketId,
      };
    },
  );
}
