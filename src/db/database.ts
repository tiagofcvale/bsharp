import Dexie, { type EntityTable } from 'dexie';
import type {
  Basket,
  CatalogItem,
  CsvImportProfile,
  PlannedItem,
  RecurringRule,
  ShopSession,
  Transaction,
  WalletSettings,
} from '@/domain/models';

export class BSharpDatabase extends Dexie {
  wallet!: EntityTable<WalletSettings, 'id'>;
  transactions!: EntityTable<Transaction, 'id'>;
  recurringRules!: EntityTable<RecurringRule, 'id'>;
  catalogItems!: EntityTable<CatalogItem, 'id'>;
  baskets!: EntityTable<Basket, 'id'>;
  plannedItems!: EntityTable<PlannedItem, 'id'>;
  shopSession!: EntityTable<ShopSession, 'id'>;
  csvProfiles!: EntityTable<CsvImportProfile, 'id'>;

  constructor(name = 'BSharpDB') {
    super(name);

    this.version(1).stores({
      wallet: '&id',
      transactions: '&id, date, type, source, createdAt',
      recurringRules: '&id, frequency, active, type',
      catalogItems: '&id, barcode, name, category, updatedAt',
      baskets: '&id, targetDate, status, active',
      plannedItems: '&id, basketId, catalogItemId, scheduledDate, status, active',
      shopSession: '&id',
    });

    this.version(2).stores({
      wallet: '&id',
      transactions: '&id, date, type, source, externalHash, createdAt',
      recurringRules: '&id, frequency, active, type',
      catalogItems: '&id, barcode, name, category, updatedAt',
      baskets: '&id, targetDate, status, active',
      plannedItems: '&id, basketId, catalogItemId, scheduledDate, status, active',
      shopSession: '&id',
      csvProfiles: '&id, name',
    });
  }
}

export const db = new BSharpDatabase();

export function createDefaultWallet(nowIso = new Date().toISOString()): WalletSettings {
  return {
    id: 'primary',
    currentBalanceCents: 0,
    safetyBufferCents: 0,
    updatedAt: nowIso,
  };
}

export function createIdleShopSession(nowIso = new Date().toISOString()): ShopSession {
  return {
    id: 'active',
    status: 'idle',
    items: [],
    updatedAt: nowIso,
  };
}

/**
 * Ensures singleton records (`wallet: 'primary'` and `shopSession: 'active'`) exist.
 */
export async function ensureDefaultRecords(database: BSharpDatabase = db): Promise<void> {
  const nowIso = new Date().toISOString();
  await database.transaction('rw', [database.wallet, database.shopSession], async () => {
    const existingWallet = await database.wallet.get('primary');
    if (!existingWallet) {
      await database.wallet.put(createDefaultWallet(nowIso));
    }
    const existingSession = await database.shopSession.get('active');
    if (!existingSession) {
      await database.shopSession.put(createIdleShopSession(nowIso));
    }
  });
}
