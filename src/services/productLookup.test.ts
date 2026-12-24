import type { CatalogItem } from '@/domain/models';
import {
  fetchOpenFoodFactsProduct,
  fetchOpenPricesLatestEur,
  hasValidGs1CheckDigit,
  isValidRetailBarcode,
  lookupProductByBarcode,
  normalizeBarcode,
} from '@/services';

const sampleLocalItem: CatalogItem = {
  id: 'cat-milk',
  barcode: '5601234567890',
  name: 'Local Semi-Skimmed Milk',
  brand: 'Mimosa',
  category: 'Dairy',
  currentPriceCents: 99,
  priceHistory: [{ priceCents: 99, recordedAt: '2026-12-24T10:00:00Z' }],
  createdAt: '2026-12-24T10:00:00Z',
  updatedAt: '2026-12-24T10:00:00Z',
};

describe('services/barcode & 3-tier productLookup (ADR-02, US-05)', () => {
  it('normalizes and validates retail EAN-13 / EAN-8 barcodes and GS1 check digits', () => {
    expect(normalizeBarcode(' 560-1234-567890 ')).toBe('5601234567890');
    expect(isValidRetailBarcode('5601234567890')).toBe(true);
    expect(isValidRetailBarcode('12345678')).toBe(true);
    expect(isValidRetailBarcode('1234')).toBe(false);
    expect(isValidRetailBarcode('56012345ABCDE')).toBe(false);

    // Real Barilla Spaghetti EAN-13: 8076809513753
    expect(hasValidGs1CheckDigit('8076809513753')).toBe(true);
    expect(hasValidGs1CheckDigit('8076809513754')).toBe(false);
  });

  it('parses Open Food Facts metadata and Open Prices EUR quotes cleanly', async () => {
    const offFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 1,
        product: {
          product_name: 'Spaghetti n.5',
          brands: 'Barilla, Barilla Italia',
          categories: 'Pastas, Dry Pasta',
          image_front_small_url: 'https://images.openfoodfacts.org/spaghetti.jpg',
        },
      }),
    }) as unknown as typeof fetch;

    const meta = await fetchOpenFoodFactsProduct('8076809513753', { fetchFn: offFetch });
    expect(meta).toEqual({
      barcode: '8076809513753',
      name: 'Spaghetti n.5',
      brand: 'Barilla',
      category: 'Pastas',
      imageUrl: 'https://images.openfoodfacts.org/spaghetti.jpg',
    });

    const pricesFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        items: [
          {
            price: 1.39,
            currency: 'EUR',
            date: '2026-12-20',
            location: { osm_name: 'Continente' },
          },
        ],
      }),
    }) as unknown as typeof fetch;

    const quote = await fetchOpenPricesLatestEur('8076809513753', { fetchFn: pricesFetch });
    expect(quote).toEqual({
      barcode: '8076809513753',
      priceCents: 139,
      currency: 'EUR',
      date: '2026-12-20',
      store: 'Continente',
    });
  });

  it('Tier 1: returns Local Catalog match immediately without calling external APIs', async () => {
    const fetchMetadata = vi.fn();
    const fetchPrice = vi.fn();

    const result = await lookupProductByBarcode('5601234567890', {
      findLocalByBarcode: async () => sampleLocalItem,
      fetchMetadata,
      fetchPrice,
    });

    expect(result.tier).toBe('local-catalog');
    expect(result.suggestedPriceCents).toBe(99);
    expect(result.needsPriceInput).toBe(false);
    expect(fetchMetadata).not.toHaveBeenCalled();
    expect(fetchPrice).not.toHaveBeenCalled();
  });

  it('Tier 2 & Tier 3: combines online APIs or falls back to 1-tap shelf price input', async () => {
    // Both metadata + EUR price found
    const fullHit = await lookupProductByBarcode('8076809513753', {
      findLocalByBarcode: async () => undefined,
      isOnline: () => true,
      fetchMetadata: async () => ({
        barcode: '8076809513753',
        name: 'Spaghetti n.5',
        brand: 'Barilla',
      }),
      fetchPrice: async () => ({
        barcode: '8076809513753',
        priceCents: 139,
        currency: 'EUR',
        store: 'Pingo Doce',
      }),
    });

    expect(fullHit.tier).toBe('open-apis');
    expect(fullHit.name).toBe('Spaghetti n.5');
    expect(fullHit.suggestedPriceCents).toBe(139);
    expect(fullHit.needsPriceInput).toBe(false);

    // Metadata found, but no recent EUR price -> Tier 3 prefilled shelf fallback
    const noPriceHit = await lookupProductByBarcode('8076809513753', {
      findLocalByBarcode: async () => undefined,
      isOnline: () => true,
      fetchMetadata: async () => ({
        barcode: '8076809513753',
        name: 'Spaghetti n.5',
        brand: 'Barilla',
      }),
      fetchPrice: async () => null,
    });

    expect(noPriceHit.tier).toBe('open-apis-no-price');
    expect(noPriceHit.name).toBe('Spaghetti n.5');
    expect(noPriceHit.suggestedPriceCents).toBeUndefined();
    expect(noPriceHit.needsPriceInput).toBe(true);

    // Offline supermarket aisle -> skips network and requests manual shelf price
    const fetchSpy = vi.fn();
    const offlineFallback = await lookupProductByBarcode('5609999999999', {
      findLocalByBarcode: async () => undefined,
      isOnline: () => false,
      fetchMetadata: fetchSpy,
      fetchPrice: fetchSpy,
    });

    expect(offlineFallback.tier).toBe('manual-fallback');
    expect(offlineFallback.needsPriceInput).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
