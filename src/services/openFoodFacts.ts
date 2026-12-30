import type { NutrientLevel, ProductNutrition } from '@/domain/models';
import { normalizeBarcode } from './barcode';

export interface OpenFoodFactsMetadata {
  barcode: string;
  name: string;
  brand?: string;
  category?: string;
  imageUrl?: string;
  nutrition?: ProductNutrition;
}

export interface FetchOptions {
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

export interface SearchOpenFoodFactsOptions extends FetchOptions {
  countryTag?: string;
  pageSize?: number;
}

interface OffNutrimentsPayload {
  'energy-kcal_100g'?: number | string;
  proteins_100g?: number | string;
  carbohydrates_100g?: number | string;
  sugars_100g?: number | string;
  fat_100g?: number | string;
  'saturated-fat_100g'?: number | string;
  fiber_100g?: number | string;
  salt_100g?: number | string;
}

interface OffNutrientLevelsPayload {
  fat?: string;
  'saturated-fat'?: string;
  sugars?: string;
  salt?: string;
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
  nutriscore_grade?: string;
  nutrition_grades?: string;
  nova_group?: number | string;
  nutriments?: OffNutrimentsPayload;
  nutrient_levels?: OffNutrientLevelsPayload;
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
    const first = firstCommaSegment(categories);
    return first ? cleanTaxonomyTag(first, true) : undefined;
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

function parseFiniteNumber(val?: number | string): number | undefined {
  if (val === undefined || val === null || val === '') return undefined;
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num) || num < 0) return undefined;
  return Math.round(num * 10) / 10;
}

function parseNutrientLevel(raw?: string): NutrientLevel | undefined {
  const clean = raw?.trim().toLowerCase();
  if (clean === 'low' || clean === 'moderate' || clean === 'high') {
    return clean;
  }
  return undefined;
}

function extractNutrition(p: OffProductPayload): ProductNutrition | undefined {
  const gradeRaw = (p.nutriscore_grade ?? p.nutrition_grades ?? '')
    .trim()
    .toLowerCase();
  const nutriScoreGrade =
    gradeRaw === 'a' ||
    gradeRaw === 'b' ||
    gradeRaw === 'c' ||
    gradeRaw === 'd' ||
    gradeRaw === 'e'
      ? gradeRaw
      : undefined;

  const novaNum =
    typeof p.nova_group === 'number' ? p.nova_group : Number(p.nova_group);
  const novaGroup =
    novaNum === 1 || novaNum === 2 || novaNum === 3 || novaNum === 4
      ? novaNum
      : undefined;

  const n = p.nutriments;
  const energyKcal100g = parseFiniteNumber(n?.['energy-kcal_100g']);
  const proteins100g = parseFiniteNumber(n?.proteins_100g);
  const carbohydrates100g = parseFiniteNumber(n?.carbohydrates_100g);
  const sugars100g = parseFiniteNumber(n?.sugars_100g);
  const fat100g = parseFiniteNumber(n?.fat_100g);
  const saturatedFat100g = parseFiniteNumber(n?.['saturated-fat_100g']);
  const fiber100g = parseFiniteNumber(n?.fiber_100g);
  const salt100g = parseFiniteNumber(n?.salt_100g);

  const nl = p.nutrient_levels;
  const fatLevel = parseNutrientLevel(nl?.fat);
  const satFatLevel = parseNutrientLevel(nl?.['saturated-fat']);
  const sugarsLevel = parseNutrientLevel(nl?.sugars);
  const saltLevel = parseNutrientLevel(nl?.salt);

  const hasLevels = Boolean(fatLevel || satFatLevel || sugarsLevel || saltLevel);
  const hasAny =
    nutriScoreGrade !== undefined ||
    novaGroup !== undefined ||
    energyKcal100g !== undefined ||
    proteins100g !== undefined ||
    carbohydrates100g !== undefined ||
    sugars100g !== undefined ||
    fat100g !== undefined ||
    saturatedFat100g !== undefined ||
    fiber100g !== undefined ||
    salt100g !== undefined;

  if (!hasAny) {
    return undefined;
  }

  return {
    nutriScoreGrade,
    novaGroup,
    energyKcal100g,
    proteins100g,
    carbohydrates100g,
    sugars100g,
    fat100g,
    saturatedFat100g,
    fiber100g,
    salt100g,
    nutrientLevels: hasLevels
      ? {
          fat: fatLevel,
          saturatedFat: satFatLevel,
          sugars: sugarsLevel,
          salt: saltLevel,
        }
      : undefined,
  };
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

  const nutrition = extractNutrition(p);

  return {
    barcode,
    name,
    brand: extractBrand(p.brands),
    category: extractCategory(p.categories),
    imageUrl:
      p.image_front_small_url?.trim() ||
      p.image_small_url?.trim() ||
      undefined,
    ...(nutrition ? { nutrition } : {}),
  };
}

const PRODUCT_FIELDS =
  'product_name,product_name_pt,product_name_en,brands,categories,image_front_small_url,image_small_url,nutriscore_grade,nutrition_grades,nova_group,nutriments,nutrient_levels';

const SEARCH_FIELDS = `code,${PRODUCT_FIELDS}`;

const OPEN_FACTS_PRODUCT_HOSTS = [
  'https://world.openfoodfacts.org',
  'https://world.openbeautyfacts.org',
  'https://world.openproductsfacts.org',
] as const;

const OPEN_FACTS_CGI_SEARCH_HOSTS = [
  'https://world.openbeautyfacts.org',
  'https://world.openproductsfacts.org',
] as const;

async function fetchProductFromHost(
  host: string,
  code: string,
  fetchFn: typeof fetch,
  signal: AbortSignal,
): Promise<OpenFoodFactsMetadata | null> {
  try {
    const url = `${host}/api/v2/product/${encodeURIComponent(
      code,
    )}?fields=${PRODUCT_FIELDS}`;

    const response = await fetchFn(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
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
  }
}

/**
 * Queries Open Food Facts, Open Beauty Facts, and Open Products Facts in parallel
 * for product metadata by EAN/UPC barcode (ADR-02, US-05).
 * Returns `null` when none of the databases recognize the barcode or on network error/timeout.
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
    const matches = await Promise.all(
      OPEN_FACTS_PRODUCT_HOSTS.map((host) =>
        fetchProductFromHost(host, code, fetchFn, controller.signal),
      ),
    );
    return matches.find((m): m is OpenFoodFactsMetadata => m !== null) ?? null;
  } finally {
    clearTimeout(timer);
  }
}

function mapRawSearchItems(
  rawItems: OffProductPayload[],
): OpenFoodFactsMetadata[] {
  const results: OpenFoodFactsMetadata[] = [];
  for (const item of rawItems) {
    const code = item.code ? normalizeBarcode(item.code) : '';
    if (!code) continue;
    const mapped = mapOffProduct(code, item);
    if (mapped) {
      results.push(mapped);
    }
  }
  return results;
}

async function searchFoodViaSearchalicious(
  sanitizedQuery: string,
  countryTag: string,
  limit: number,
  fetchFn: typeof fetch,
  signal: AbortSignal,
): Promise<OpenFoodFactsMetadata[]> {
  try {
    const params = new URLSearchParams({
      q: `(${sanitizedQuery}) AND countries:"${countryTag}"`,
      langs: 'pt,en',
      fields: SEARCH_FIELDS,
      page_size: String(limit),
    });

    const url = `https://search.openfoodfacts.org/search?${params.toString()}`;
    const response = await fetchFn(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });

    if (!response.ok) {
      return [];
    }

    const payload = (await response.json()) as OffSearchApiResponse;
    const rawItems = Array.isArray(payload.hits)
      ? payload.hits
      : Array.isArray(payload.products)
        ? payload.products
        : [];
    return mapRawSearchItems(rawItems);
  } catch {
    return [];
  }
}

async function searchSisterDatabaseViaCgi(
  host: string,
  rawQuery: string,
  limit: number,
  fetchFn: typeof fetch,
  signal: AbortSignal,
): Promise<OpenFoodFactsMetadata[]> {
  try {
    const params = new URLSearchParams({
      search_terms: rawQuery,
      search_simple: '1',
      action: 'process',
      json: '1',
      fields: SEARCH_FIELDS,
      page_size: String(limit),
    });

    const url = `${host}/cgi/search.pl?${params.toString()}`;
    const response = await fetchFn(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });

    if (!response.ok) {
      return [];
    }

    const payload = (await response.json()) as OffSearchApiResponse;
    return Array.isArray(payload.products)
      ? mapRawSearchItems(payload.products)
      : [];
  } catch {
    return [];
  }
}

function mergeAndDeduplicate(
  buckets: OpenFoodFactsMetadata[][],
  maxTotal: number,
): OpenFoodFactsMetadata[] {
  const seen = new Set<string>();
  const merged: OpenFoodFactsMetadata[] = [];
  const maxLen = Math.max(0, ...buckets.map((b) => b.length));

  // Round-robin interleave so food, beauty, and general products appear together
  for (let i = 0; i < maxLen && merged.length < maxTotal; i += 1) {
    for (const bucket of buckets) {
      const item = bucket[i];
      if (!item || seen.has(item.barcode)) {
        continue;
      }
      seen.add(item.barcode);
      merged.push(item);
      if (merged.length >= maxTotal) {
        break;
      }
    }
  }

  return merged;
}

/**
 * Searches Open Food Facts (Search-a-licious, Portugal-scoped), Open Beauty Facts,
 * and Open Products Facts in parallel, displaying all matching products together.
 */
export async function searchOpenFoodFactsProducts(
  rawQuery: string,
  options: SearchOpenFoodFactsOptions = {},
): Promise<OpenFoodFactsMetadata[]> {
  const trimmed = rawQuery.trim();
  const sanitized = sanitizeLuceneQuery(trimmed);
  if (sanitized.length < 2) {
    return [];
  }

  const fetchFn = options.fetchFn ?? globalThis.fetch;
  if (typeof fetchFn !== 'function') {
    return [];
  }

  const countryTag = options.countryTag ?? 'en:portugal';
  const pageSize = options.pageSize ?? 25;
  const foodLimit = Math.min(pageSize, 15);
  const sisterLimit = Math.min(pageSize, 8);
  const timeoutMs = options.timeoutMs ?? 6000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const [foodItems, ...sisterBuckets] = await Promise.all([
      searchFoodViaSearchalicious(
        sanitized,
        countryTag,
        foodLimit,
        fetchFn,
        controller.signal,
      ),
      ...OPEN_FACTS_CGI_SEARCH_HOSTS.map((host) =>
        searchSisterDatabaseViaCgi(
          host,
          trimmed,
          sisterLimit,
          fetchFn,
          controller.signal,
        ),
      ),
    ]);

    return mergeAndDeduplicate([foodItems, ...sisterBuckets], pageSize);
  } finally {
    clearTimeout(timer);
  }
}
