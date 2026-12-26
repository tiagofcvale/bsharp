import { isValidISODate } from '@/domain/dates';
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
import { isValidCents } from '@/domain/money';
import {
  createDefaultWallet,
  createIdleShopSession,
  db,
  type BSharpDatabase,
} from './database';

export const BACKUP_SCHEMA_VERSION = 2 as const;

export interface BSharpSnapshot {
  wallet: WalletSettings;
  transactions: Transaction[];
  recurringRules: RecurringRule[];
  catalogItems: CatalogItem[];
  baskets: Basket[];
  plannedItems: PlannedItem[];
  shopSession: ShopSession;
  csvProfiles: CsvImportProfile[];
}

export interface BSharpBackupEnvelope {
  app: 'bsharp';
  schemaVersion: typeof BACKUP_SCHEMA_VERSION;
  exportedAt: string;
  data: BSharpSnapshot;
}

export type BackupValidationResult =
  | { ok: true; envelope: BSharpBackupEnvelope }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function validateWallet(raw: unknown): raw is WalletSettings {
  if (!isRecord(raw)) return false;
  return (
    raw.id === 'primary' &&
    isValidCents(raw.currentBalanceCents) &&
    isValidCents(raw.safetyBufferCents) &&
    raw.safetyBufferCents >= 0 &&
    isNonEmptyString(raw.updatedAt)
  );
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function validateTransaction(raw: unknown): raw is Transaction {
  if (!isRecord(raw)) return false;
  const validTypes = ['expense', 'income', 'adjustment'];
  const validSources = [
    'manual',
    'balance-adjustment',
    'recurring',
    'planned-item',
    'basket',
    'shop-mode',
    'csv-import',
    'receipt-import',
  ];
  if (
    !isNonEmptyString(raw.id) ||
    typeof raw.type !== 'string' ||
    !validTypes.includes(raw.type) ||
    !isValidCents(raw.amountCents) ||
    !isValidISODate(raw.date) ||
    typeof raw.description !== 'string' ||
    typeof raw.source !== 'string' ||
    !validSources.includes(raw.source) ||
    !isNonEmptyString(raw.createdAt)
  ) {
    return false;
  }
  if (raw.externalHash !== undefined && !isNonEmptyString(raw.externalHash)) {
    return false;
  }
  if (raw.importBatchId !== undefined && !isNonEmptyString(raw.importBatchId)) {
    return false;
  }
  if ((raw.type === 'expense' || raw.type === 'income') && raw.amountCents <= 0) {
    return false;
  }
  return true;
}

function validateRecurringRule(raw: unknown): raw is RecurringRule {
  if (!isRecord(raw)) return false;
  if (
    !isNonEmptyString(raw.id) ||
    !isNonEmptyString(raw.title) ||
    (raw.type !== 'income' && raw.type !== 'expense') ||
    !isValidCents(raw.amountCents) ||
    raw.amountCents <= 0 ||
    (raw.frequency !== 'monthly' && raw.frequency !== 'weekly') ||
    typeof raw.active !== 'boolean' ||
    !Array.isArray(raw.settledCycles) ||
    !raw.settledCycles.every((c) => typeof c === 'string') ||
    !isNonEmptyString(raw.createdAt) ||
    !isNonEmptyString(raw.updatedAt)
  ) {
    return false;
  }
  if (raw.frequency === 'monthly') {
    return (
      typeof raw.dayOfMonth === 'number' &&
      Number.isInteger(raw.dayOfMonth) &&
      raw.dayOfMonth >= 1 &&
      raw.dayOfMonth <= 31
    );
  }
  return (
    typeof raw.dayOfWeek === 'number' &&
    Number.isInteger(raw.dayOfWeek) &&
    raw.dayOfWeek >= 0 &&
    raw.dayOfWeek <= 6
  );
}

function validateCatalogItem(raw: unknown): raw is CatalogItem {
  if (!isRecord(raw)) return false;
  if (
    !isNonEmptyString(raw.id) ||
    !isNonEmptyString(raw.name) ||
    !isValidCents(raw.currentPriceCents) ||
    raw.currentPriceCents < 0 ||
    !Array.isArray(raw.priceHistory) ||
    !isNonEmptyString(raw.createdAt) ||
    !isNonEmptyString(raw.updatedAt)
  ) {
    return false;
  }
  return raw.priceHistory.every(
    (pt) =>
      isRecord(pt) &&
      isValidCents(pt.priceCents) &&
      pt.priceCents >= 0 &&
      isNonEmptyString(pt.recordedAt),
  );
}

function validateBasket(raw: unknown): raw is Basket {
  if (!isRecord(raw)) return false;
  const validStatuses = ['planned', 'completed', 'discarded'];
  return (
    isNonEmptyString(raw.id) &&
    isNonEmptyString(raw.name) &&
    isValidISODate(raw.targetDate) &&
    typeof raw.active === 'boolean' &&
    typeof raw.status === 'string' &&
    validStatuses.includes(raw.status) &&
    isNonEmptyString(raw.createdAt) &&
    isNonEmptyString(raw.updatedAt)
  );
}

function validatePlannedItem(raw: unknown): raw is PlannedItem {
  if (!isRecord(raw)) return false;
  const validStatuses = ['planned', 'purchased', 'discarded'];
  return (
    isNonEmptyString(raw.id) &&
    isNonEmptyString(raw.name) &&
    typeof raw.quantity === 'number' &&
    Number.isFinite(raw.quantity) &&
    raw.quantity > 0 &&
    isValidCents(raw.unitPriceCents) &&
    raw.unitPriceCents >= 0 &&
    isValidISODate(raw.scheduledDate) &&
    typeof raw.active === 'boolean' &&
    typeof raw.status === 'string' &&
    validStatuses.includes(raw.status) &&
    isNonEmptyString(raw.createdAt) &&
    isNonEmptyString(raw.updatedAt)
  );
}

function validateShopSession(raw: unknown): raw is ShopSession {
  if (!isRecord(raw)) return false;
  if (
    raw.id !== 'active' ||
    (raw.status !== 'idle' && raw.status !== 'active') ||
    !Array.isArray(raw.items) ||
    !isNonEmptyString(raw.updatedAt)
  ) {
    return false;
  }
  if (raw.tripLimitCents !== undefined && (!isValidCents(raw.tripLimitCents) || raw.tripLimitCents < 0)) {
    return false;
  }
  return raw.items.every(
    (item) =>
      isRecord(item) &&
      isNonEmptyString(item.id) &&
      isNonEmptyString(item.name) &&
      typeof item.quantity === 'number' &&
      Number.isFinite(item.quantity) &&
      item.quantity > 0 &&
      isValidCents(item.unitPriceCents) &&
      item.unitPriceCents >= 0 &&
      isNonEmptyString(item.addedAt),
  );
}

function validateCsvImportProfile(raw: unknown): raw is CsvImportProfile {
  if (!isRecord(raw)) return false;
  const validDelimiters = [',', ';', '\t'];
  const validDateFormats = ['YYYY-MM-DD', 'DD/MM/YYYY', 'DD-MM-YYYY', 'MM/DD/YYYY'];
  const validAmountModes = ['signed', 'split'];
  const validDecimalSeps = ['.', ','];

  if (
    !isNonEmptyString(raw.id) ||
    !isNonEmptyString(raw.name) ||
    typeof raw.delimiter !== 'string' ||
    !validDelimiters.includes(raw.delimiter) ||
    typeof raw.hasHeader !== 'boolean' ||
    !isNonNegativeInt(raw.skipRows) ||
    !isNonNegativeInt(raw.dateColumn) ||
    typeof raw.dateFormat !== 'string' ||
    !validDateFormats.includes(raw.dateFormat) ||
    !isNonNegativeInt(raw.descriptionColumn) ||
    typeof raw.amountMode !== 'string' ||
    !validAmountModes.includes(raw.amountMode) ||
    typeof raw.decimalSeparator !== 'string' ||
    !validDecimalSeps.includes(raw.decimalSeparator) ||
    !isNonEmptyString(raw.createdAt) ||
    !isNonEmptyString(raw.updatedAt)
  ) {
    return false;
  }

  if (raw.categoryColumn !== undefined && !isNonNegativeInt(raw.categoryColumn)) {
    return false;
  }

  if (raw.amountMode === 'signed') {
    return isNonNegativeInt(raw.amountColumn);
  }

  return isNonNegativeInt(raw.debitColumn) && isNonNegativeInt(raw.creditColumn);
}

/**
 * Validates the schema and integer-cent integrity of an imported backup object (US-09).
 * Accepts schemaVersion 1 (migrated automatically with `csvProfiles: []`) and schemaVersion 2.
 */
export function validateBackupPayload(raw: unknown): BackupValidationResult {
  if (!isRecord(raw)) {
    return { ok: false, error: 'Backup file must contain a JSON object.' };
  }
  if (raw.app !== 'bsharp') {
    return { ok: false, error: 'Unrecognized backup file (missing app: "bsharp").' };
  }
  if (raw.schemaVersion !== 1 && raw.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Unsupported backup schemaVersion: ${String(raw.schemaVersion)}.`,
    };
  }
  if (!isNonEmptyString(raw.exportedAt)) {
    return { ok: false, error: 'Missing exportedAt timestamp in backup envelope.' };
  }
  if (!isRecord(raw.data)) {
    return { ok: false, error: 'Missing data payload in backup envelope.' };
  }

  const { data } = raw;
  if (!validateWallet(data.wallet)) {
    return { ok: false, error: 'Invalid wallet settings in backup.' };
  }
  if (!Array.isArray(data.transactions) || !data.transactions.every(validateTransaction)) {
    return { ok: false, error: 'Invalid transactions list in backup.' };
  }
  if (!Array.isArray(data.recurringRules) || !data.recurringRules.every(validateRecurringRule)) {
    return { ok: false, error: 'Invalid recurring rules list in backup.' };
  }
  if (!Array.isArray(data.catalogItems) || !data.catalogItems.every(validateCatalogItem)) {
    return { ok: false, error: 'Invalid catalog items list in backup.' };
  }
  if (!Array.isArray(data.baskets) || !data.baskets.every(validateBasket)) {
    return { ok: false, error: 'Invalid baskets list in backup.' };
  }
  if (!Array.isArray(data.plannedItems) || !data.plannedItems.every(validatePlannedItem)) {
    return { ok: false, error: 'Invalid planned items list in backup.' };
  }
  if (!validateShopSession(data.shopSession)) {
    return { ok: false, error: 'Invalid Shop Mode session state in backup.' };
  }

  let csvProfiles: CsvImportProfile[] = [];
  if (raw.schemaVersion === 1) {
    if (data.csvProfiles !== undefined) {
      if (!Array.isArray(data.csvProfiles) || !data.csvProfiles.every(validateCsvImportProfile)) {
        return { ok: false, error: 'Invalid CSV import profiles list in backup.' };
      }
      csvProfiles = data.csvProfiles;
    }
  } else {
    if (!Array.isArray(data.csvProfiles) || !data.csvProfiles.every(validateCsvImportProfile)) {
      return { ok: false, error: 'Invalid CSV import profiles list in backup.' };
    }
    csvProfiles = data.csvProfiles;
  }

  return {
    ok: true,
    envelope: {
      app: 'bsharp',
      schemaVersion: BACKUP_SCHEMA_VERSION,
      exportedAt: raw.exportedAt,
      data: {
        wallet: data.wallet,
        transactions: data.transactions,
        recurringRules: data.recurringRules,
        catalogItems: data.catalogItems,
        baskets: data.baskets,
        plannedItems: data.plannedItems,
        shopSession: data.shopSession,
        csvProfiles,
      },
    },
  };
}

export function createBackupEnvelope(
  snapshot: BSharpSnapshot,
  exportedAt = new Date().toISOString(),
): BSharpBackupEnvelope {
  return {
    app: 'bsharp',
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt,
    data: snapshot,
  };
}

export function serializeBackupEnvelope(
  snapshot: BSharpSnapshot,
  exportedAt = new Date().toISOString(),
): string {
  return JSON.stringify(createBackupEnvelope(snapshot, exportedAt), null, 2);
}

export function parseAndValidateBackupJson(jsonText: string): BackupValidationResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: 'File is not valid JSON.' };
  }
  return validateBackupPayload(parsed);
}

export function buildBackupFilename(now = new Date()): string {
  const stamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
  return `bsharp-backup-v${BACKUP_SCHEMA_VERSION}-${stamp}.json`;
}

export async function readDatabaseSnapshot(
  database: BSharpDatabase = db,
): Promise<BSharpSnapshot> {
  const [
    wallet,
    transactions,
    recurringRules,
    catalogItems,
    baskets,
    plannedItems,
    shopSession,
    csvProfiles,
  ] = await Promise.all([
    database.wallet.get('primary'),
    database.transactions.toArray(),
    database.recurringRules.toArray(),
    database.catalogItems.toArray(),
    database.baskets.toArray(),
    database.plannedItems.toArray(),
    database.shopSession.get('active'),
    database.csvProfiles.toArray(),
  ]);

  return {
    wallet: wallet ?? createDefaultWallet(),
    transactions,
    recurringRules,
    catalogItems,
    baskets,
    plannedItems,
    shopSession: shopSession ?? createIdleShopSession(),
    csvProfiles,
  };
}

export async function exportDatabaseToBackupJson(
  database: BSharpDatabase = db,
): Promise<string> {
  const snapshot = await readDatabaseSnapshot(database);
  return serializeBackupEnvelope(snapshot);
}

/**
 * Atomically replaces all local IndexedDB tables with a validated snapshot (US-09).
 */
export async function replaceDatabaseWithSnapshot(
  snapshot: BSharpSnapshot,
  database: BSharpDatabase = db,
): Promise<void> {
  await database.transaction(
    'rw',
    [
      database.wallet,
      database.transactions,
      database.recurringRules,
      database.catalogItems,
      database.baskets,
      database.plannedItems,
      database.shopSession,
      database.csvProfiles,
    ],
    async () => {
      await Promise.all([
        database.wallet.clear(),
        database.transactions.clear(),
        database.recurringRules.clear(),
        database.catalogItems.clear(),
        database.baskets.clear(),
        database.plannedItems.clear(),
        database.shopSession.clear(),
        database.csvProfiles.clear(),
      ]);

      await database.wallet.put(snapshot.wallet);
      if (snapshot.transactions.length > 0) {
        await database.transactions.bulkPut(snapshot.transactions);
      }
      if (snapshot.recurringRules.length > 0) {
        await database.recurringRules.bulkPut(snapshot.recurringRules);
      }
      if (snapshot.catalogItems.length > 0) {
        await database.catalogItems.bulkPut(snapshot.catalogItems);
      }
      if (snapshot.baskets.length > 0) {
        await database.baskets.bulkPut(snapshot.baskets);
      }
      if (snapshot.plannedItems.length > 0) {
        await database.plannedItems.bulkPut(snapshot.plannedItems);
      }
      await database.shopSession.put(snapshot.shopSession);
      if (snapshot.csvProfiles.length > 0) {
        await database.csvProfiles.bulkPut(snapshot.csvProfiles);
      }
    },
  );
}

export async function importBackupIntoDatabase(
  envelope: BSharpBackupEnvelope,
  database: BSharpDatabase = db,
): Promise<void> {
  const check = validateBackupPayload(envelope);
  if (!check.ok) {
    throw new Error(check.error);
  }
  await replaceDatabaseWithSnapshot(check.envelope.data, database);
}

export async function resetAllDatabaseData(database: BSharpDatabase = db): Promise<void> {
  const nowIso = new Date().toISOString();
  await replaceDatabaseWithSnapshot(
    {
      wallet: createDefaultWallet(nowIso),
      transactions: [],
      recurringRules: [],
      catalogItems: [],
      baskets: [],
      plannedItems: [],
      shopSession: createIdleShopSession(nowIso),
      csvProfiles: [],
    },
    database,
  );
}
