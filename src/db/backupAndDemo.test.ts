import {
  BACKUP_SCHEMA_VERSION,
  buildBackupFilename,
  createBackupEnvelope,
  parseAndValidateBackupJson,
  serializeBackupEnvelope,
  validateBackupPayload,
} from '@/db/backup';
import { BSharpDatabase } from '@/db/database';
import { buildDemoSnapshot } from '@/db/demoData';
import type { CsvImportProfile } from '@/domain/models';
import {
  buildUpdatedCatalogRecord,
  getTransactionBalanceEffectCents,
} from '@/db/repositories';
import { requestPersistentStorage } from '@/db/storagePersistence';
import { computeForecast, resolveHorizonEndDate } from '@/engine/forecast';

describe('db/backup, demoData & pure repository transitions (Phase 3)', () => {
  it('roundtrips Demo Mode snapshot through JSON backup serialization and validation (US-09)', () => {
    const demo = buildDemoSnapshot('2026-12-24');
    const json = serializeBackupEnvelope(demo, '2026-12-24T16:00:00.000Z');
    const parsed = parseAndValidateBackupJson(json);

    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.envelope.app).toBe('bsharp');
      expect(parsed.envelope.schemaVersion).toBe(BACKUP_SCHEMA_VERSION);
      expect(parsed.envelope.data.catalogItems.length).toBeGreaterThanOrEqual(6);
      expect(parsed.envelope.data.wallet.currentBalanceCents).toBe(64500);
      expect(parsed.envelope.data.csvProfiles).toEqual([]);
    }

    const filename = buildBackupFilename(new Date('2026-12-24T16:05:09.000Z'));
    expect(filename).toBe('bsharp-backup-v2-2026-12-24T16-05-09.json');
  });

  it('produces an insightful 14-day forecast from Demo Mode data including What-If sensitivity', () => {
    const demo = buildDemoSnapshot('2026-12-24');
    const endDate = resolveHorizonEndDate('2026-12-24', '14d');

    const baseForecast = computeForecast({
      currentBalanceCents: demo.wallet.currentBalanceCents,
      safetyBufferCents: demo.wallet.safetyBufferCents,
      startDate: '2026-12-24',
      endDate,
      recurringRules: demo.recurringRules,
      baskets: demo.baskets,
      plannedItems: demo.plannedItems,
    });

    // Weekend basket active, Running Shoes inactive -> stays comfortably above €200 buffer
    expect(baseForecast.riskLevel).toBe('safe');
    expect(baseForecast.endingBalanceCents).toBeGreaterThan(baseForecast.lowestBalanceCents);

    // Toggling "Running Shoes" ON pushes intermediate trough below the €200.00 Safety Buffer!
    const withShoesForecast = computeForecast({
      currentBalanceCents: demo.wallet.currentBalanceCents,
      safetyBufferCents: demo.wallet.safetyBufferCents,
      startDate: '2026-12-24',
      endDate,
      recurringRules: demo.recurringRules,
      baskets: demo.baskets,
      plannedItems: demo.plannedItems.map((it) =>
        it.id === 'demo-plan-shoes' ? { ...it, active: true } : it,
      ),
    });

    expect(withShoesForecast.lowestBalanceCents).toBeLessThan(demo.wallet.safetyBufferCents);
    expect(withShoesForecast.riskLevel).toBe('warning');
  });

  it('rejects malformed, wrong-version, or floating-point corrupted backup payloads', () => {
    expect(parseAndValidateBackupJson('not json').ok).toBe(false);
    expect(validateBackupPayload({ app: 'other', schemaVersion: 1 }).ok).toBe(false);

    const demo = buildDemoSnapshot('2026-12-24');
    const wrongVersion = { ...createBackupEnvelope(demo), schemaVersion: 99 };
    expect(validateBackupPayload(wrongVersion).ok).toBe(false);

    // Corrupt integer cents into a float (violates ADR-03)
    const floatCorrupted = createBackupEnvelope({
      ...demo,
      wallet: { ...demo.wallet, currentBalanceCents: 14.99 },
    });
    const res = validateBackupPayload(floatCorrupted);
    expect(res.ok).toBe(false);
  });

  it('migrates legacy schemaVersion 1 backups cleanly to v2 with empty csvProfiles', () => {
    const demo = buildDemoSnapshot('2026-12-24');
    const legacyData = {
      wallet: demo.wallet,
      transactions: demo.transactions,
      recurringRules: demo.recurringRules,
      catalogItems: demo.catalogItems,
      baskets: demo.baskets,
      plannedItems: demo.plannedItems,
      shopSession: demo.shopSession,
    };

    const legacyV1Payload = {
      app: 'bsharp',
      schemaVersion: 1,
      exportedAt: '2026-12-24T10:00:00.000Z',
      data: legacyData,
    };

    const validated = validateBackupPayload(legacyV1Payload);
    expect(validated.ok).toBe(true);
    if (validated.ok) {
      expect(validated.envelope.schemaVersion).toBe(2);
      expect(validated.envelope.data.csvProfiles).toEqual([]);
      expect(validated.envelope.data.transactions).toHaveLength(demo.transactions.length);
    }
  });

  it('validates v2 backups containing csvProfiles and csv-import/receipt-import transactions', () => {
    const demo = buildDemoSnapshot('2026-12-24');
    const signedProfile: CsvImportProfile = {
      id: 'csv-prof-eu',
      name: 'Generic EU Bank',
      delimiter: ';',
      hasHeader: true,
      skipRows: 0,
      dateColumn: 0,
      dateFormat: 'DD/MM/YYYY',
      descriptionColumn: 1,
      amountMode: 'signed',
      amountColumn: 2,
      decimalSeparator: ',',
      createdAt: '2026-12-24T10:00:00.000Z',
      updatedAt: '2026-12-24T10:00:00.000Z',
    };
    const splitProfile: CsvImportProfile = {
      id: 'csv-prof-split',
      name: 'Split Debit/Credit Bank',
      delimiter: ',',
      hasHeader: true,
      skipRows: 1,
      dateColumn: 0,
      dateFormat: 'YYYY-MM-DD',
      descriptionColumn: 2,
      amountMode: 'split',
      debitColumn: 3,
      creditColumn: 4,
      decimalSeparator: '.',
      categoryColumn: 5,
      createdAt: '2026-12-24T10:00:00.000Z',
      updatedAt: '2026-12-24T10:00:00.000Z',
    };

    const snapshot = {
      ...demo,
      csvProfiles: [signedProfile, splitProfile],
      transactions: [
        ...demo.transactions,
        {
          id: 'tx-csv-1',
          type: 'expense' as const,
          amountCents: 1895,
          date: '2026-12-23',
          description: 'Supermarket Card Payment',
          source: 'csv-import' as const,
          externalHash: 'fnv1a-abc123',
          importBatchId: 'batch-001',
          createdAt: '2026-12-24T10:00:00.000Z',
        },
        {
          id: 'tx-rcpt-1',
          type: 'expense' as const,
          amountCents: 940,
          date: '2026-12-24',
          description: 'Bakery Receipt',
          source: 'receipt-import' as const,
          createdAt: '2026-12-24T10:05:00.000Z',
        },
      ],
    };

    const json = serializeBackupEnvelope(snapshot, '2026-12-24T12:00:00.000Z');
    const parsed = parseAndValidateBackupJson(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.envelope.data.csvProfiles).toHaveLength(2);
      expect(parsed.envelope.data.transactions.at(-2)?.externalHash).toBe('fnv1a-abc123');
    }

    // Rejects invalid csvProfile (missing amountColumn in signed mode)
    const invalidProfileEnvelope = createBackupEnvelope({
      ...demo,
      csvProfiles: [{ ...signedProfile, amountColumn: undefined }],
    });
    expect(validateBackupPayload(invalidProfileEnvelope).ok).toBe(false);
  });

  it('defines Dexie schema v2 with csvProfiles table and externalHash index on transactions', () => {
    const testDb = new BSharpDatabase('BSharpSchemaV2TestDB');
    expect(testDb.verno).toBe(2);
    expect(testDb.tables.map((t) => t.name)).toContain('csvProfiles');
    const txSchema = testDb.table('transactions').schema;
    expect(txSchema.indexes.map((idx) => idx.name)).toContain('externalHash');
  });

  it('appends catalog priceHistory only on creation or actual price change (US-06)', () => {
    const created = buildUpdatedCatalogRecord(
      undefined,
      {
        id: 'cat-1',
        barcode: ' 5601112223334 ',
        name: ' Greek Yogurt ',
        priceCents: 199,
      },
      '2026-12-01T10:00:00Z',
    );

    expect(created.barcode).toBe('5601112223334');
    expect(created.name).toBe('Greek Yogurt');
    expect(created.priceHistory).toEqual([
      { priceCents: 199, recordedAt: '2026-12-01T10:00:00Z', store: undefined },
    ]);

    // Updating category at the same price keeps history length = 1
    const metadataOnly = buildUpdatedCatalogRecord(
      created,
      {
        name: 'Greek Yogurt 4x125g',
        category: 'Dairy',
        priceCents: 199,
      },
      '2026-12-10T10:00:00Z',
    );
    expect(metadataOnly.priceHistory).toHaveLength(1);
    expect(metadataOnly.category).toBe('Dairy');

    // Price increase appends a second PricePoint
    const priceChanged = buildUpdatedCatalogRecord(
      metadataOnly,
      {
        name: 'Greek Yogurt 4x125g',
        priceCents: 229,
        store: 'Continente',
      },
      '2026-12-24T10:00:00Z',
    );
    expect(priceChanged.currentPriceCents).toBe(229);
    expect(priceChanged.priceHistory).toHaveLength(2);
    expect(priceChanged.priceHistory[1]).toEqual({
      priceCents: 229,
      recordedAt: '2026-12-24T10:00:00Z',
      store: 'Continente',
    });
  });

  it('computes signed wallet balance effects across income, expense, and adjustment', () => {
    expect(getTransactionBalanceEffectCents({ type: 'income', amountCents: 5000 })).toBe(5000);
    expect(getTransactionBalanceEffectCents({ type: 'expense', amountCents: 1250 })).toBe(-1250);
    expect(getTransactionBalanceEffectCents({ type: 'adjustment', amountCents: -300 })).toBe(-300);
  });

  it('requests persistent browser storage safely (ADR-04)', async () => {
    const originalStorage = navigator.storage;
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: {
        persisted: vi.fn().mockResolvedValue(false),
        persist: vi.fn().mockResolvedValue(true),
      },
    });

    await expect(requestPersistentStorage()).resolves.toBe('persisted');

    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: originalStorage,
    });
  });
});
