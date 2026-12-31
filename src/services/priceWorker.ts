import { assertIntegerCents, type Cents } from '@/domain/money';
import {
  hasValidGs1CheckDigit,
  isValidRetailBarcode,
  normalizeBarcode,
} from './barcode';
import type { FetchOptions } from './openFoodFacts';
import type { OpenFactsTarget } from './openFactsAccounts';
import type { OpenPriceQuote } from './openPrices';

export interface WorkerPriceQuote extends OpenPriceQuote {
  promoPriceCents?: Cents;
}

interface WorkerPricesPayload {
  barcode?: string;
  cachedAt?: string;
  quotes?: Array<{
    store?: string;
    priceCents?: number;
    promoPriceCents?: number;
    currency?: string;
    countryCode?: string;
    country?: string;
    date?: string;
  }>;
}

export interface ContributeProductInput {
  target: OpenFactsTarget;
  userId: string;
  password: string;
  barcode: string;
  name: string;
  brand?: string;
  category?: string;
  countryTag?: string;
  lang?: string;
}

export interface ContributeProductResult {
  ok: boolean;
  target?: OpenFactsTarget;
  environment?: 'staging' | 'production';
  error?: string;
}

export interface VerifyAuthResult {
  ok: boolean;
  userId?: string;
  environment?: 'staging' | 'production';
  error?: string;
}

export interface WorkerClientOptions extends FetchOptions {
  baseUrl?: string;
}

/**
 * Returns the configured Cloudflare Worker base URL (without trailing slash),
 * or `null` when running in 100% static/offline mode.
 */
export function getPriceWorkerBaseUrl(override?: string): string | null {
  const raw =
    override ??
    (typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.VITE_PRICE_WORKER_URL as string | undefined)
      : undefined);

  const trimmed = raw?.trim().replace(/\/+$/, '');
  return trimmed ? trimmed : null;
}

export function isPriceWorkerConfigured(override?: string): boolean {
  return getPriceWorkerBaseUrl(override) !== null;
}

/**
 * Queries the optional B# Cloudflare Worker (`GET /v1/prices?barcode=...`).
 * Returns `[]` silently when unconfigured, offline, or on error/timeout.
 */
export async function fetchWorkerPrices(
  rawBarcode: string,
  options: WorkerClientOptions = {},
): Promise<WorkerPriceQuote[]> {
  const baseUrl = getPriceWorkerBaseUrl(options.baseUrl);
  if (!baseUrl) {
    return [];
  }

  const code = normalizeBarcode(rawBarcode);
  if (!isValidRetailBarcode(code)) {
    return [];
  }

  const fetchFn = options.fetchFn ?? globalThis.fetch;
  if (typeof fetchFn !== 'function') {
    return [];
  }

  const timeoutMs = options.timeoutMs ?? 3500;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const url = `${baseUrl}/v1/prices?barcode=${encodeURIComponent(code)}`;
    const response = await fetchFn(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    if (!response.ok) {
      return [];
    }

    const payload = (await response.json()) as WorkerPricesPayload;
    if (!Array.isArray(payload.quotes)) {
      return [];
    }

    const quotes: WorkerPriceQuote[] = [];
    for (const q of payload.quotes) {
      if (
        q.currency?.toUpperCase() !== 'EUR' ||
        typeof q.priceCents !== 'number' ||
        !Number.isInteger(q.priceCents) ||
        q.priceCents <= 0
      ) {
        continue;
      }
      assertIntegerCents(q.priceCents, 'workerQuote.priceCents');
      quotes.push({
        barcode: code,
        priceCents: q.priceCents,
        promoPriceCents:
          typeof q.promoPriceCents === 'number' &&
          Number.isInteger(q.promoPriceCents) &&
          q.promoPriceCents > 0
            ? q.promoPriceCents
            : undefined,
        currency: 'EUR',
        store: q.store?.trim() || undefined,
        countryCode: q.countryCode?.trim().toUpperCase() || undefined,
        country: q.country?.trim() || undefined,
        date: q.date,
      });
    }

    return quotes;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Verifies unified Open Facts account credentials via the Worker (`POST /v1/auth/verify`).
 * A single Open Facts account works across Open Food, Beauty, and Products Facts.
 */
export async function verifyOpenFactsAccount(
  userId: string,
  password: string,
  options: WorkerClientOptions & { target?: OpenFactsTarget } = {},
): Promise<VerifyAuthResult> {
  const baseUrl = getPriceWorkerBaseUrl(options.baseUrl);
  if (!baseUrl) {
    return { ok: false, error: 'Worker URL is not configured.' };
  }

  const cleanUser = userId.trim();
  if (!cleanUser || !password) {
    return { ok: false, error: 'Username and password are required.' };
  }

  const fetchFn = options.fetchFn ?? globalThis.fetch;
  if (typeof fetchFn !== 'function') {
    return { ok: false, error: 'Fetch API unavailable.' };
  }

  const target: OpenFactsTarget = options.target ?? 'food';
  const timeoutMs = options.timeoutMs ?? 15000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchFn(`${baseUrl}/v1/auth/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ target, userId: cleanUser, password }),
      signal: controller.signal,
    });

    const payload = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      userId?: string;
      environment?: 'staging' | 'production';
      error?: string;
    };

    if (!response.ok || !payload.ok) {
      return {
        ok: false,
        error: payload.error || `HTTP ${response.status}`,
      };
    }

    return {
      ok: true,
      userId: payload.userId || cleanUser,
      environment: payload.environment,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error',
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Opt-in product contribution via the B# Cloudflare Worker (`POST /v1/contribute/product`),
 * strictly authenticated with the user's own Open Facts account (no shared Worker fallback).
 */
export async function contributeProductToOpenFoodFacts(
  input: ContributeProductInput,
  options: WorkerClientOptions = {},
): Promise<ContributeProductResult> {
  const baseUrl = getPriceWorkerBaseUrl(options.baseUrl);
  if (!baseUrl) {
    return { ok: false, error: 'Worker URL is not configured.' };
  }

  const barcode = normalizeBarcode(input.barcode);
  const name = input.name.trim();
  const userId = input.userId.trim();
  if (!userId || !input.password) {
    return { ok: false, error: 'Account credentials are required.' };
  }
  if (!isValidRetailBarcode(barcode) || !hasValidGs1CheckDigit(barcode)) {
    return { ok: false, error: 'Valid GS1 retail barcode is required.' };
  }
  if (name.length < 2) {
    return { ok: false, error: 'Product name is required.' };
  }

  const fetchFn = options.fetchFn ?? globalThis.fetch;
  if (typeof fetchFn !== 'function') {
    return { ok: false, error: 'Fetch API unavailable.' };
  }

  const timeoutMs = options.timeoutMs ?? 15000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchFn(`${baseUrl}/v1/contribute/product`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        target: input.target,
        userId,
        password: input.password,
        barcode,
        name,
        brand: input.brand?.trim() || undefined,
        category: input.category?.trim() || undefined,
        countryTag: input.countryTag ?? 'en:portugal',
        lang: input.lang ?? 'pt',
      }),
      signal: controller.signal,
    });

    const payload = (await response.json().catch(() => ({}))) as {
      status?: string;
      target?: OpenFactsTarget;
      environment?: 'staging' | 'production';
      error?: string;
    };

    if (!response.ok || payload.status !== 'submitted') {
      return {
        ok: false,
        target: input.target,
        error: payload.error || `HTTP ${response.status}`,
      };
    }

    return {
      ok: true,
      target: payload.target ?? input.target,
      environment: payload.environment,
    };
  } catch (err) {
    const isAbort =
      err instanceof Error &&
      (err.name === 'AbortError' || /abort/i.test(err.message));
    return {
      ok: false,
      target: input.target,
      error: isAbort
        ? 'Request timed out — Open Facts took too long to respond'
        : err instanceof Error
          ? err.message
          : 'Network error',
    };
  } finally {
    clearTimeout(timer);
  }
}

export interface ContributeImageInput {
  target: OpenFactsTarget;
  userId: string;
  password: string;
  barcode: string;
  image: Blob;
}

/**
 * Uploads a product front photo to Open Food / Beauty / Products Facts via the Worker
 * (`POST /v1/contribute/image`), authenticated with the user's own account.
 */
export async function contributeImageToOpenFacts(
  input: ContributeImageInput,
  options: WorkerClientOptions = {},
): Promise<ContributeProductResult> {
  const baseUrl = getPriceWorkerBaseUrl(options.baseUrl);
  if (!baseUrl) {
    return { ok: false, target: input.target, error: 'Worker URL is not configured.' };
  }

  const barcode = normalizeBarcode(input.barcode);
  const userId = input.userId.trim();
  if (!userId || !input.password) {
    return { ok: false, target: input.target, error: 'Account credentials are required.' };
  }
  if (!isValidRetailBarcode(barcode) || !hasValidGs1CheckDigit(barcode)) {
    return { ok: false, target: input.target, error: 'Valid GS1 retail barcode is required.' };
  }

  const fetchFn = options.fetchFn ?? globalThis.fetch;
  if (typeof fetchFn !== 'function') {
    return { ok: false, target: input.target, error: 'Fetch API unavailable.' };
  }

  const timeoutMs = options.timeoutMs ?? 20000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const form = new FormData();
    form.set('target', input.target);
    form.set('userId', userId);
    form.set('password', input.password);
    form.set('barcode', barcode);
    form.set('image', input.image, `${barcode}.jpg`);

    const response = await fetchFn(`${baseUrl}/v1/contribute/image`, {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: form,
      signal: controller.signal,
    });

    const payload = (await response.json().catch(() => ({}))) as {
      status?: string;
      target?: OpenFactsTarget;
      environment?: 'staging' | 'production';
      error?: string;
    };

    if (!response.ok || payload.status !== 'uploaded') {
      return {
        ok: false,
        target: input.target,
        error: payload.error || `HTTP ${response.status}`,
      };
    }

    return {
      ok: true,
      target: payload.target ?? input.target,
      environment: payload.environment,
    };
  } catch (err) {
    const isAbort =
      err instanceof Error &&
      (err.name === 'AbortError' || /abort/i.test(err.message));
    return {
      ok: false,
      target: input.target,
      error: isAbort
        ? 'Image upload timed out'
        : err instanceof Error
          ? err.message
          : 'Network error',
    };
  } finally {
    clearTimeout(timer);
  }
}
