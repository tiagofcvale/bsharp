import { findCatalogItemByBarcode } from '@/db/repositories';
import type { CatalogItem, ProductNutrition } from '@/domain/models';
import type { Cents } from '@/domain/money';
import { normalizeBarcode } from './barcode';
import {
  fetchOpenFoodFactsProduct,
  type OpenFoodFactsMetadata,
} from './openFoodFacts';
import { fetchOpenPricesLatestEur, type OpenPriceQuote } from './openPrices';
import { fetchWorkerPrices, isPriceWorkerConfigured } from './priceWorker';

async function fetchBestOnlinePrice(
  barcode: string,
): Promise<OpenPriceQuote | null> {
  if (isPriceWorkerConfigured()) {
    const workerQuotes = await fetchWorkerPrices(barcode);
    if (workerQuotes.length > 0) {
      return workerQuotes[0]!;
    }
  }
  return fetchOpenPricesLatestEur(barcode);
}

export type LookupTier =
  | 'local-catalog'
  | 'open-apis'
  | 'open-apis-no-price'
  | 'manual-fallback';

export interface ProductLookupResult {
  tier: LookupTier;
  barcode: string;
  catalogItem?: CatalogItem;
  name?: string;
  brand?: string;
  category?: string;
  imageUrl?: string;
  nutrition?: ProductNutrition;
  suggestedPriceCents?: Cents;
  suggestedStore?: string;
  suggestedCountryCode?: string;
  suggestedPriceDate?: string;
  needsPriceInput: boolean;
}

export interface ProductLookupDependencies {
  findLocalByBarcode?: (barcode: string) => Promise<CatalogItem | undefined>;
  fetchMetadata?: (barcode: string) => Promise<OpenFoodFactsMetadata | null>;
  fetchPrice?: (barcode: string) => Promise<OpenPriceQuote | null>;
  isOnline?: () => boolean;
}

/**
 * Three-tier hybrid product lookup pipeline (ADR-02, US-05):
 * 1. Local Personal Catalog (`IndexedDB`, 0ms, works 100% offline).
 * 2. Parallel Open Food Facts + Open Prices lookup (when online).
 * 3. Frictionless 1-tap shelf price fallback (pre-filling any discovered metadata).
 */
export async function lookupProductByBarcode(
  rawBarcode: string,
  deps: ProductLookupDependencies = {},
): Promise<ProductLookupResult> {
  const barcode = normalizeBarcode(rawBarcode);
  if (!barcode) {
    throw new Error('Barcode cannot be empty.');
  }

  const findLocal = deps.findLocalByBarcode ?? ((code) => findCatalogItemByBarcode(code));
  const fetchMetadata = deps.fetchMetadata ?? ((code) => fetchOpenFoodFactsProduct(code));
  const fetchPrice = deps.fetchPrice ?? ((code) => fetchBestOnlinePrice(code));
  const isOnline =
    deps.isOnline ??
    (() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));

  // Priority 1: Local Personal Catalog (0ms / Offline)
  const localHit = await findLocal(barcode);
  if (localHit) {
    return {
      tier: 'local-catalog',
      barcode,
      catalogItem: localHit,
      name: localHit.name,
      brand: localHit.brand,
      category: localHit.category,
      imageUrl: localHit.imageUrl,
      nutrition: localHit.nutrition,
      suggestedPriceCents: localHit.currentPriceCents,
      needsPriceInput: false,
    };
  }

  // Offline short-circuit -> immediate shelf fallback
  if (!isOnline()) {
    return {
      tier: 'manual-fallback',
      barcode,
      needsPriceInput: true,
    };
  }

  // Priority 2: Parallel Open Food Facts + Open Prices lookup
  const [metadata, priceQuote] = await Promise.all([
    fetchMetadata(barcode),
    fetchPrice(barcode),
  ]);

  if (metadata && priceQuote) {
    return {
      tier: 'open-apis',
      barcode,
      name: metadata.name,
      brand: metadata.brand,
      category: metadata.category,
      imageUrl: metadata.imageUrl,
      nutrition: metadata.nutrition,
      suggestedPriceCents: priceQuote.priceCents,
      suggestedStore: priceQuote.store,
      suggestedCountryCode: priceQuote.countryCode,
      suggestedPriceDate: priceQuote.date,
      needsPriceInput: false,
    };
  }

  // Priority 3: Product recognized (or partial price found) -> prefill & focus shelf price keypad
  if (metadata) {
    return {
      tier: 'open-apis-no-price',
      barcode,
      name: metadata.name,
      brand: metadata.brand,
      category: metadata.category,
      imageUrl: metadata.imageUrl,
      nutrition: metadata.nutrition,
      needsPriceInput: true,
    };
  }

  if (priceQuote) {
    return {
      tier: 'open-apis',
      barcode,
      suggestedPriceCents: priceQuote.priceCents,
      suggestedStore: priceQuote.store,
      suggestedCountryCode: priceQuote.countryCode,
      suggestedPriceDate: priceQuote.date,
      needsPriceInput: false,
    };
  }

  return {
    tier: 'manual-fallback',
    barcode,
    needsPriceInput: true,
  };
}

/**
 * Resolves a product already selected from Open Food Facts search:
 * checks the Local Catalog first, otherwise fetches only Open Prices (skipping redundant metadata fetch).
 */
export async function resolveProductFromMetadata(
  metadata: OpenFoodFactsMetadata,
  deps: ProductLookupDependencies = {},
): Promise<ProductLookupResult> {
  const barcode = normalizeBarcode(metadata.barcode);
  const findLocal = deps.findLocalByBarcode ?? ((code) => findCatalogItemByBarcode(code));
  const fetchPrice = deps.fetchPrice ?? ((code) => fetchBestOnlinePrice(code));
  const isOnline =
    deps.isOnline ??
    (() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));

  if (barcode) {
    const localHit = await findLocal(barcode);
    if (localHit) {
      return {
        tier: 'local-catalog',
        barcode,
        catalogItem: localHit,
        name: localHit.name,
        brand: localHit.brand,
        category: localHit.category,
        imageUrl: localHit.imageUrl,
        suggestedPriceCents: localHit.currentPriceCents,
        needsPriceInput: false,
      };
    }
  }

  const priceQuote = barcode && isOnline() ? await fetchPrice(barcode) : null;

  if (priceQuote) {
    return {
      tier: 'open-apis',
      barcode,
      name: metadata.name,
      brand: metadata.brand,
      category: metadata.category,
      imageUrl: metadata.imageUrl,
      nutrition: metadata.nutrition,
      suggestedPriceCents: priceQuote.priceCents,
      suggestedStore: priceQuote.store,
      suggestedCountryCode: priceQuote.countryCode,
      suggestedPriceDate: priceQuote.date,
      needsPriceInput: false,
    };
  }

  return {
    tier: 'open-apis-no-price',
    barcode,
    name: metadata.name,
    brand: metadata.brand,
    category: metadata.category,
    imageUrl: metadata.imageUrl,
    needsPriceInput: true,
  };
}
