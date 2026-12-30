import type { CatalogItem } from '@/domain/models';
import {
  fetchOpenFoodFactsProduct,
  fetchOpenPricesLatestEur,
  hasValidGs1CheckDigit,
  isValidRetailBarcode,
  lookupProductByBarcode,
  normalizeBarcode,
  resolveProductFromMetadata,
  searchOpenFoodFactsProducts,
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
          nutriscore_grade: 'a',
          nova_group: 1,
          nutriments: {
            'energy-kcal_100g': 359,
            proteins_100g: 12.5,
            carbohydrates_100g: 71.2,
            sugars_100g: 3.5,
            fat_100g: 2.0,
            salt_100g: 0.01,
          },
          nutrient_levels: {
            fat: 'low',
            sugars: 'low',
            salt: 'low',
          },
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
      nutrition: {
        nutriScoreGrade: 'a',
        novaGroup: 1,
        energyKcal100g: 359,
        proteins100g: 12.5,
        carbohydrates100g: 71.2,
        sugars100g: 3.5,
        fat100g: 2,
        saturatedFat100g: undefined,
        fiber100g: undefined,
        salt100g: 0,
        nutrientLevels: {
          fat: 'low',
          saturatedFat: undefined,
          sugars: 'low',
          salt: 'low',
        },
      },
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

  it('prioritizes Portugal (PT) entries in Open Prices over newer non-PT Eurozone quotes', async () => {
    const pricesFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        items: [
          {
            price: 2.15,
            currency: 'EUR',
            date: '2026-12-28',
            location: {
              osm_name: 'Carrefour',
              osm_address_country: 'France',
              osm_address_country_code: 'FR',
            },
          },
          {
            price: 1.49,
            currency: 'EUR',
            date: '2026-12-21',
            location: {
              osm_name: 'Continente Modelo',
              osm_address_country: 'Portugal',
              osm_address_country_code: 'PT',
            },
          },
        ],
      }),
    }) as unknown as typeof fetch;

    const quote = await fetchOpenPricesLatestEur('5601234567890', {
      fetchFn: pricesFetch,
    });

    expect(quote).toEqual({
      barcode: '5601234567890',
      priceCents: 149,
      currency: 'EUR',
      date: '2026-12-21',
      store: 'Continente Modelo',
      countryCode: 'PT',
      country: 'Portugal',
    });
  });

  it('searches Open Food Facts, Open Beauty Facts, and Open Products Facts together and resolves selected metadata with Open Prices', async () => {
    const searchFetchMock = vi.fn().mockImplementation(async (rawUrl: string) => {
      if (rawUrl.startsWith('https://search.openfoodfacts.org/search')) {
        return {
          ok: true,
          json: async () => ({
            hits: [
              {
                code: '5601012345678',
                product_name: 'Leite Meio Gordo 1L',
                brands: ['xx:mimosa', 'xx:lactogal'],
                categories: ['en:dairies', 'en:semi-skimmed-milks'],
                image_front_small_url:
                  'https://images.openfoodfacts.org/mimosa.jpg',
              },
              {
                // Duplicate barcode should be deduplicated
                code: '5601012345678',
                product_name: 'Leite Meio Gordo 1L Duplicate',
              },
              {
                // Missing name should be ignored
                code: '5609999999991',
                product_name: '   ',
              },
            ],
          }),
        };
      }
      if (rawUrl.startsWith('https://world.openbeautyfacts.org/cgi/search.pl')) {
        return {
          ok: true,
          json: async () => ({
            products: [
              {
                code: '8001090662231',
                product_name: 'Coconut Milk Shampoo',
                brands: 'Herbal Essences',
                categories: 'Hair care, Shampoos',
              },
            ],
          }),
        };
      }
      if (rawUrl.startsWith('https://world.openproductsfacts.org/cgi/search.pl')) {
        return {
          ok: true,
          json: async () => ({
            products: [
              {
                code: '3086124000291',
                product_name: 'Bic évolution hb',
                brands: 'BiC',
                categories: 'Pencils, Office supplies',
              },
            ],
          }),
        };
      }
      return { ok: false };
    });

    const results = await searchOpenFoodFactsProducts('Mimosa', {
      fetchFn: searchFetchMock as unknown as typeof fetch,
    });

    expect(searchFetchMock).toHaveBeenCalledTimes(3);
    const calledUrls = searchFetchMock.mock.calls.map((c) => new URL(String(c[0])));
    const foodUrl = calledUrls.find(
      (u) => u.origin === 'https://search.openfoodfacts.org',
    );
    expect(foodUrl?.searchParams.get('q')).toBe(
      '(Mimosa) AND countries:"en:portugal"',
    );
    expect(foodUrl?.searchParams.get('langs')).toBe('pt,en');
    expect(
      calledUrls.some((u) => u.origin === 'https://world.openbeautyfacts.org'),
    ).toBe(true);
    expect(
      calledUrls.some((u) => u.origin === 'https://world.openproductsfacts.org'),
    ).toBe(true);

    expect(results).toEqual([
      {
        barcode: '5601012345678',
        name: 'Leite Meio Gordo 1L',
        brand: 'Mimosa',
        category: 'Semi skimmed milks',
        imageUrl: 'https://images.openfoodfacts.org/mimosa.jpg',
      },
      {
        barcode: '8001090662231',
        name: 'Coconut Milk Shampoo',
        brand: 'Herbal Essences',
        category: 'Hair care',
        imageUrl: undefined,
      },
      {
        barcode: '3086124000291',
        name: 'Bic évolution hb',
        brand: 'BiC',
        category: 'Pencils',
        imageUrl: undefined,
      },
    ]);

    const resolved = await resolveProductFromMetadata(results[0]!, {
      findLocalByBarcode: async () => undefined,
      isOnline: () => true,
      fetchPrice: async () => ({
        barcode: '5601012345678',
        priceCents: 99,
        currency: 'EUR',
        date: '2026-12-22',
        store: 'Pingo Doce',
        countryCode: 'PT',
        country: 'Portugal',
      }),
    });

    expect(resolved).toMatchObject({
      tier: 'open-apis',
      barcode: '5601012345678',
      name: 'Leite Meio Gordo 1L',
      suggestedPriceCents: 99,
      suggestedStore: 'Pingo Doce',
      suggestedCountryCode: 'PT',
      suggestedPriceDate: '2026-12-22',
      needsPriceInput: false,
    });
  });
});
