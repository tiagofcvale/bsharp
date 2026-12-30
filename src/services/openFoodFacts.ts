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
  product_name_pt?: string;
  product_name_en?: string;
  brands?: string | string[];
  categories?: string | string[];
  image_front_small_url?: string;
  image_small_url?: string;
}

interface OffApiResponse {
  status?: number;
  product?: OffProductPayload;
}

interface OffSearchApiResponse {
  hits?: OffProductPayload[];
  products?: OffProductPayload[];
}

function firstCommaSegment(raw?: string): string | undefined {
  if (!raw) return undefined;
  const first = raw.split(',')[0]?.trim();
  return first || undefined;
}

function cleanTaxonomyTag(raw: string, humanizeHyphens: boolean): string | undefined {
  const stripped = raw.trim().replace(/^[a-z]{2}:/i, '').trim();
  if (!stripped) return undefined;
  const text = humanizeHyphens ? stripped.replace(/-/g, ' ') : stripped;
  if (text === text.toLowerCase()) {
    return text.charAt(0).toUpperCase() + text.slice(1);
  }
  return text;
}

function extractBrand(brands?: string | string[]): string | undefined {
  if (!brands) return undefined;
  if (typeof brands === 'string') {
    return firstCommaSegment(brands);
  }
  for (const entry of brands) {
    const cleaned = cleanTaxonomyTag(entry, false);
    if (cleaned) return cleaned;
  }
  return undefined;
}

function extractCategory(categories?: string | string[]): string | undefined {
  if (!categories) return undefined;
  if (typeof categories === 'string') {
    return firstCommaSegment(categories);
  }
  // Taxonomy arrays go from broadest to most specific; pick the last usable tag.
  for (let i = categories.length - 1; i >= 0; i -= 1) {
    const cleaned = cleanTaxonomyTag(categories[i] ?? '', true);
    if (cleaned) return cleaned;
  }
  return undefined;
}

function sanitizeLuceneQuery(raw: string): string {
  return raw
    .replace(/[+\-=&|><!(){}[\]^"~*?:\\/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function mapOffProduct(
  barcode: string,
  p: OffProductPayload,
): OpenFoodFactsMetadata | null {
  const name =
    p.product_name?.trim() ||
    p.product_name_pt?.trim() ||
    p.product_name_en?.trim() ||
    '';
  if (!name) {
    return null;
  }

  return {
    barcode,
    name,
    brand: extractBrand(p.brands),
    category: extractCategory(p.categories),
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
 * Searches Open Food Facts (Search-a-licious) for products by name/brand, scoped to Portugal by default.
 * Note: `/api/v2/search` ignores free-text `search_terms`, so full-text queries must use `search.openfoodfacts.org/search`.
 * Designed for "at-home" planning before saving items into the local IndexedDB catalog.
 */
export async function searchOpenFoodFactsProducts(
  rawQuery: string,
  options: SearchOpenFoodFactsOptions = {},
): Promise<OpenFoodFactsMetadata[]> {
  const query = sanitizeLuceneQuery(rawQuery);
  if (query.length < 2) {
    return [];
  }

  const fetchFn = options.fetchFn ?? globalThis.fetch;
  if (typeof fetchFn !== 'function') {
    return [];
  }

  const countryTag = options.countryTag ?? 'en:portugal';
  const pageSize = options.pageSize ?? 25;
  const timeoutMs = options.timeoutMs ?? 6000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const params = new URLSearchParams({
      q: `(${query}) AND countries:"${countryTag}"`,
      langs: 'pt,en',
      fields:
        'code,product_name,product_name_pt,product_name_en,brands,categories,image_front_small_url,image_small_url',
      page_size: String(pageSize),
    });

    const url = `https://search.openfoodfacts.org/search?${params.toString()}`;
    const response = await fetchFn(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    if (!response.ok) {
      return [];
    }

    const payload = (await response.json()) as OffSearchApiResponse;
    const rawItems = Array.isArray(payload.hits)
      ? payload.hits
      : Array.isArray(payload.products)
        ? payload.products
        : null;

    if (!rawItems) {
      return [];
    }

    const seen = new Set<string>();
    const results: OpenFoodFactsMetadata[] = [];

    for (const item of rawItems) {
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
