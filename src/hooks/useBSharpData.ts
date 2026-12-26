import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  createDefaultWallet,
  createIdleShopSession,
  db,
  ensureDefaultRecords,
  requestPersistentStorage,
  type StoragePersistenceStatus,
} from '@/db';
import { addDaysISO, isValidISODate, todayISO, type ISODateString } from '@/domain/dates';
import type {
  Basket,
  CatalogItem,
  CsvImportProfile,
  HorizonPreset,
  PlannedItem,
  RecurringRule,
  ShopSession,
  Transaction,
  WalletSettings,
} from '@/domain/models';
import {
  computeForecast,
  resolveHorizonEndDate,
  type ForecastResult,
} from '@/engine/forecast';

const HORIZON_STORAGE_KEY = 'bsharp-horizon';

interface StoredHorizonState {
  preset: HorizonPreset;
  customEndDate?: ISODateString;
}

function readInitialHorizon(): StoredHorizonState {
  if (typeof window === 'undefined') {
    return { preset: '14d' };
  }
  try {
    const raw = window.localStorage.getItem(HORIZON_STORAGE_KEY);
    if (!raw) return { preset: '14d' };
    const parsed = JSON.parse(raw) as Partial<StoredHorizonState>;
    const validPresets: HorizonPreset[] = ['7d', '14d', '30d', 'custom'];
    const preset =
      parsed.preset && validPresets.includes(parsed.preset) ? parsed.preset : '14d';
    const customEndDate =
      parsed.customEndDate && isValidISODate(parsed.customEndDate)
        ? parsed.customEndDate
        : undefined;
    return { preset, customEndDate };
  } catch {
    return { preset: '14d' };
  }
}

export interface BSharpLiveState {
  isReady: boolean;
  storageStatus: StoragePersistenceStatus;
  today: ISODateString;
  horizonPreset: HorizonPreset;
  horizonEndDate: ISODateString;
  customEndDate: ISODateString;
  setHorizonPreset: (preset: HorizonPreset) => void;
  setCustomHorizonEndDate: (endDate: ISODateString) => void;
  wallet: WalletSettings;
  transactions: Transaction[];
  recurringRules: RecurringRule[];
  catalogItems: CatalogItem[];
  baskets: Basket[];
  plannedItems: PlannedItem[];
  shopSession: ShopSession;
  csvProfiles: CsvImportProfile[];
  forecast: ForecastResult;
}

const hasIndexedDbSupport = () =>
  typeof globalThis !== 'undefined' && typeof globalThis.indexedDB !== 'undefined';

/**
 * Central reactive hook bridging IndexedDB (`Dexie`) with the pure TypeScript financial engine.
 * Degrades cleanly to in-memory defaults in non-IndexedDB environments (e.g., jsdom component tests).
 */
export function useBSharpData(): BSharpLiveState {
  const [today] = useState<ISODateString>(() => todayISO());
  const [horizonState, setHorizonState] = useState<StoredHorizonState>(readInitialHorizon);
  const [storageStatus, setStorageStatus] =
    useState<StoragePersistenceStatus>('unsupported');

  const indexedDbAvailable = hasIndexedDbSupport();

  useEffect(() => {
    let active = true;
    void requestPersistentStorage().then((status) => {
      if (active) setStorageStatus((prev) => (prev === status ? prev : status));
    });
    if (indexedDbAvailable) {
      void ensureDefaultRecords(db).catch(() => undefined);
    }
    return () => {
      active = false;
    };
  }, [indexedDbAvailable]);

  useEffect(() => {
    try {
      window.localStorage.setItem(HORIZON_STORAGE_KEY, JSON.stringify(horizonState));
    } catch {
      // Ignore storage errors
    }
  }, [horizonState]);

  const liveSnapshot = useLiveQuery(
    async () => {
      if (!indexedDbAvailable) {
        return null;
      }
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
        db.wallet.get('primary'),
        db.transactions.orderBy('date').reverse().toArray(),
        db.recurringRules.toArray(),
        db.catalogItems.orderBy('name').toArray(),
        db.baskets.orderBy('targetDate').toArray(),
        db.plannedItems.toArray(),
        db.shopSession.get('active'),
        db.csvProfiles.orderBy('name').toArray(),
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
    },
    [indexedDbAvailable],
    null,
  );

  const wallet = useMemo(
    () => liveSnapshot?.wallet ?? createDefaultWallet(),
    [liveSnapshot?.wallet],
  );
  const transactions = useMemo(
    () => liveSnapshot?.transactions ?? [],
    [liveSnapshot?.transactions],
  );
  const recurringRules = useMemo(
    () => liveSnapshot?.recurringRules ?? [],
    [liveSnapshot?.recurringRules],
  );
  const catalogItems = useMemo(
    () => liveSnapshot?.catalogItems ?? [],
    [liveSnapshot?.catalogItems],
  );
  const baskets = useMemo(() => liveSnapshot?.baskets ?? [], [liveSnapshot?.baskets]);
  const plannedItems = useMemo(
    () => liveSnapshot?.plannedItems ?? [],
    [liveSnapshot?.plannedItems],
  );
  const shopSession = useMemo(
    () => liveSnapshot?.shopSession ?? createIdleShopSession(),
    [liveSnapshot?.shopSession],
  );
  const csvProfiles = useMemo(
    () => liveSnapshot?.csvProfiles ?? [],
    [liveSnapshot?.csvProfiles],
  );

  const customEndDate = horizonState.customEndDate ?? addDaysISO(today, 13);
  const horizonEndDate = resolveHorizonEndDate(
    today,
    horizonState.preset,
    customEndDate,
  );

  const forecast = useMemo(
    () =>
      computeForecast({
        currentBalanceCents: wallet.currentBalanceCents,
        safetyBufferCents: wallet.safetyBufferCents,
        startDate: today,
        endDate: horizonEndDate,
        recurringRules,
        baskets,
        plannedItems,
      }),
    [
      wallet.currentBalanceCents,
      wallet.safetyBufferCents,
      today,
      horizonEndDate,
      recurringRules,
      baskets,
      plannedItems,
    ],
  );

  const setHorizonPreset = useCallback((preset: HorizonPreset) => {
    setHorizonState((prev) => ({ ...prev, preset }));
  }, []);

  const setCustomHorizonEndDate = useCallback((endDate: ISODateString) => {
    if (!isValidISODate(endDate)) return;
    setHorizonState({ preset: 'custom', customEndDate: endDate });
  }, []);

  return {
    isReady: !indexedDbAvailable || liveSnapshot !== null,
    storageStatus,
    today,
    horizonPreset: horizonState.preset,
    horizonEndDate,
    customEndDate,
    setHorizonPreset,
    setCustomHorizonEndDate,
    wallet,
    transactions,
    recurringRules,
    catalogItems,
    baskets,
    plannedItems,
    shopSession,
    csvProfiles,
    forecast,
  };
}
