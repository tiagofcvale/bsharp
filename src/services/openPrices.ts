import { assertIntegerCents, type Cents } from '@/domain/money';
import { normalizeBarcode } from './barcode';
import type { FetchOptions } from './openFoodFacts';

export interface OpenPriceQuote {
  barcode: string;
  priceCents: Cents;
  currency: 'EUR';
  date?: string;
  store?: string;
  countryCode?: string;
  country?: string;
}

interface OpenPricesItem {
  price?: number;
  currency?: string;
  date?: string;
  price_per?: string | null;
  location?: {
    osm_name?: string | null;
    osm_address_country?: string | null;
    osm_address_country_code?: string | null;
  } | null;
}

interface OpenPricesApiResponse {
  items?: OpenPricesItem[];
}

function isPortugueseLocation(item: OpenPricesItem): boolean {
  const code = item.location?.osm_address_country_code?.trim().toUpperCase();
  if (code === 'PT') return true;
  const country = item.location?.osm_address_country?.trim().toLowerCase();
  return country === 'portugal';
}

/**
 * Queries the CORS-enabled Open Prices API for the most recent crowdsourced EUR retail price (ADR-02, US-05).
 * Prioritizes Portugal (`PT`) locations when available, falling back to the latest Eurozone EUR entry.
 * Converts decimal API prices strictly into integer cents at the boundary.
 */
export async function fetchOpenPricesLatestEur(
  barcode: string,
  options: FetchOptions = {},
): Promise<OpenPriceQuote | null> {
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
    const url = `https://prices.openfoodfacts.org/api/v1/prices?product_code=${encodeURIComponent(
      code,
    )}&currency=EUR&order_by=-date&size=20`;

    const response = await fetchFn(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    if (!response.ok) {
      return null;
    }

    const payload = (await response.json()) as OpenPricesApiResponse;
    if (!Array.isArray(payload.items) || payload.items.length === 0) {
      return null;
    }

    const validEurItems = payload.items.filter(
      (item) =>
        item.currency === 'EUR' &&
        typeof item.price === 'number' &&
        Number.isFinite(item.price) &&
        item.price > 0,
    );

    const match =
      validEurItems.find(isPortugueseLocation) ?? validEurItems[0];

    if (!match || match.price === undefined) {
      return null;
    }

    const priceCents = assertIntegerCents(
      Math.round(match.price * 100),
      'openPrices.priceCents',
    );
    if (priceCents <= 0) {
      return null;
    }

    const countryCode =
      match.location?.osm_address_country_code?.trim().toUpperCase() || undefined;
    const country =
      match.location?.osm_address_country?.trim() || undefined;

    const quote: OpenPriceQuote = {
      barcode: code,
      priceCents,
      currency: 'EUR',
      date: match.date?.trim() || undefined,
      store: match.location?.osm_name?.trim() || undefined,
    };

    if (countryCode) {
      quote.countryCode = countryCode;
    }
    if (country) {
      quote.country = country;
    }

    return quote;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
