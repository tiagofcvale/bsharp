import { normalizeBarcode } from './barcode';

export interface OpenFoodFactsMetadata {
  barcode: string;
  name: string;
  brand?: string;
  category?: string;
  imageUrl?: string;
}

export interface FetchOptions {
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

export interface SearchOpenFoodFactsOptions extends FetchOptions {
  countryTag?: string;
  pageSize?: number;
}

interface OffProductPayload {
  code?: string;
  product_name?: string;
  product_name_en?: string;
  brands?: string;
  categories?: string;
  image_front_small_url?: string;
  image_small_url?: string;
}

interface OffApiResponse {
  status?: number;
  product?: OffProductPayload;
}

interface OffSearchApiResponse {
  products?: OffProductPayload[];
}

function firstCommaSegment(raw?: string): string | undefined {
  if (!raw) return undefined;
  const first = raw.split(',')[0]?.trim();
  return first || undefined;
}

function mapOffProduct(
  barcode: string,
  p: OffProductPayload,
): OpenFoodFactsMetadata | null {
  const name = p.product_name?.trim() || p.product_name_en?.trim() || '';
  if (!name) {
    return null;
  }

  return {
    barcode,
    name,
    brand: firstCommaSegment(p.brands),
    category: firstCommaSegment(p.categories),
    imageUrl:
      p.image_front_small_url?.trim() ||
      p.image_small_url?.trim() ||
      undefined,
  };
}

/**
 * Queries the public CORS-enabled Open Food Facts v2 API for product metadata (ADR-02, US-05).
 * Returns `null` on 404, network error, timeout, or when no product name is available.
 */
export async function fetchOpenFoodFactsProduct(
  barcode: string,
  options: FetchOptions = {},
): Promise<OpenFoodFactsMetadata | null> {
  const code = normalizeBarcode(barcode);
  if (!code) {
    return null;
  }

  const fetchFn = options.fetchFn ?? globalThis.fetch;
  if (typeof fetchFn !== 'function') {
    return null;
  }

  const timeoutMs = options.timeoutMs ?? 4500;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(
      code,
    )}?fields=product_name,product_name_en,brands,categories,image_front_small_url,image_small_url`;

    const response = await fetchFn(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    if (!response.ok) {
      return null;
    }

    const payload = (await response.json()) as OffApiResponse;
    if (payload.status !== 1 || !payload.product) {
      return null;
    }

    return mapOffProduct(code, payload.product);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Searches Open Food Facts v2 for products by name/brand, scoped to Portugal by default.
 * Designed for "at-home" planning before saving items into the local IndexedDB catalog.
 */
export async function searchOpenFoodFactsProducts(
  rawQuery: string,
  options: SearchOpenFoodFactsOptions = {},
): Promise<OpenFoodFactsMetadata[]> {
  const query = rawQuery.trim();
  if (query.length < 2) {
    return [];
  }

  const fetchFn = options.fetchFn ?? globalThis.fetch;
  if (typeof fetchFn !== 'function') {
    return [];
  }

  const countryTag = options.countryTag ?? 'en:portugal';
  const pageSize = options.pageSize ?? 8;
  const timeoutMs = options.timeoutMs ?? 6000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const params = new URLSearchParams({
      search_terms: query,
      countries_tags: countryTag,
      fields:
        'code,product_name,product_name_en,brands,categories,image_front_small_url,image_small_url',
      page_size: String(pageSize),
    });

    const url = `https://world.openfoodfacts.org/api/v2/search?${params.toString()}`;
    const response = await fetchFn(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    if (!response.ok) {
      return [];
    }

    const payload = (await response.json()) as OffSearchApiResponse;
    if (!Array.isArray(payload.products)) {
      return [];
    }

    const seen = new Set<string>();
    const results: OpenFoodFactsMetadata[] = [];

    for (const item of payload.products) {
      const code = item.code ? normalizeBarcode(item.code) : '';
      if (!code || seen.has(code)) {
        continue;
      }
      const mapped = mapOffProduct(code, item);
      if (mapped) {
        seen.add(code);
        results.push(mapped);
      }
    }

    return results;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}
