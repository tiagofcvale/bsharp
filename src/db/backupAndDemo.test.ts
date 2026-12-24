import {
  buildBackupFilename,
  createBackupEnvelope,
  parseAndValidateBackupJson,
  serializeBackupEnvelope,
  validateBackupPayload,
} from '@/db/backup';
import { buildDemoSnapshot } from '@/db/demoData';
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
      expect(parsed.envelope.schemaVersion).toBe(1);
      expect(parsed.envelope.data.catalogItems.length).toBeGreaterThanOrEqual(6);
      expect(parsed.envelope.data.wallet.currentBalanceCents).toBe(64500);
    }

    const filename = buildBackupFilename(new Date('2026-12-24T16:05:09.000Z'));
    expect(filename).toBe('bsharp-backup-v1-2026-12-24T16-05-09.json');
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
