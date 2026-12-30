import {
  hasValidGs1CheckDigit,
  isValidRetailBarcode,
  normalizeBarcode,
} from './barcode';

export interface KVStore {
  get(key: string): Promise<string | null>;
  put(
    key: string,
    value: string,
    options?: { expirationTtl?: number },
  ): Promise<void>;
}

export type OpenFactsTarget = 'food' | 'beauty' | 'products';

export interface WorkerEnv {
  ALLOWED_ORIGINS?: string;
  OFF_ENV?: string;
  USER_AGENT?: string;
  CONTRIB_DAILY_CAP?: string;
  PRICE_CACHE?: KVStore;
}

export interface WorkerPriceQuote {
  store?: string;
  priceCents: number;
  currency: 'EUR';
  countryCode?: string;
  country?: string;
  date?: string;
}

export interface WorkerPricesResponse {
  barcode: string;
  cachedAt: string;
  quotes: WorkerPriceQuote[];
}

interface OpenPricesItem {
  price?: number;
  currency?: string;
  date?: string;
  location?: {
    osm_name?: string;
    osm_address_country?: string;
    osm_address_country_code?: string;
  };
}

interface OpenPricesResponse {
  items?: OpenPricesItem[];
}

interface ContributeProductBody {
  target?: string;
  userId?: string;
  password?: string;
  barcode?: string;
  name?: string;
  brand?: string;
  category?: string;
  countryTag?: string;
  lang?: string;
}

interface VerifyAuthBody {
  target?: string;
  userId?: string;
  password?: string;
}

const VALID_TARGETS: readonly OpenFactsTarget[] = ['food', 'beauty', 'products'];

function parseTarget(raw?: string): OpenFactsTarget | null {
  const normalized = raw?.trim().toLowerCase();
  if (normalized === 'food' || normalized === 'beauty' || normalized === 'products') {
    return normalized;
  }
  return null;
}

function resolveTargetHost(target: OpenFactsTarget, isProd: boolean): string {
  const tld = isProd ? 'org' : 'net';
  switch (target) {
    case 'food':
      return `https://world.openfoodfacts.${tld}`;
    case 'beauty':
      return `https://world.openbeautyfacts.${tld}`;
    case 'products':
      return `https://world.openproductsfacts.${tld}`;
  }
}

const DEFAULT_USER_AGENT = 'BSharp/1.0 (https://github.com/tiagofcvale/bsharp)';
const RATE_LIMIT_MAX_PER_HOUR = 20;
const DEFAULT_GLOBAL_DAILY_CAP = 30;
const MAX_UPLOAD_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB cap

function parseAllowedOrigins(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function buildCorsHeaders(
  origin: string | null,
  allowedOrigins: string[],
): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
    Vary: 'Origin',
  };

  if (origin && (allowedOrigins.includes('*') || allowedOrigins.includes(origin))) {
    headers['Access-Control-Allow-Origin'] = origin;
  }

  return headers;
}

function isOriginAllowed(origin: string | null, allowedOrigins: string[]): boolean {
  if (!origin) return true; // Non-browser tools (curl / health checks)
  if (allowedOrigins.length === 0) return true;
  return allowedOrigins.includes('*') || allowedOrigins.includes(origin);
}

function jsonResponse(
  body: unknown,
  status: number,
  corsHeaders: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders,
    },
  });
}

function isPortugueseItem(item: OpenPricesItem): boolean {
  const code = item.location?.osm_address_country_code?.trim().toUpperCase();
  const country = item.location?.osm_address_country?.trim().toLowerCase();
  return code === 'PT' || country === 'portugal';
}

async function fetchOpenPricesQuotes(
  barcode: string,
  userAgent: string,
  fetchFn: typeof fetch,
): Promise<WorkerPriceQuote[]> {
  const url = `https://prices.openfoodfacts.org/api/v1/prices?product_code=${encodeURIComponent(
    barcode,
  )}&currency=EUR&page_size=25`;

  const res = await fetchFn(url, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      'User-Agent': userAgent,
    },
  });

  if (!res.ok) {
    return [];
  }

  const payload = (await res.json()) as OpenPricesResponse;
  if (!Array.isArray(payload.items)) {
    return [];
  }

  const valid = payload.items.filter(
    (item) =>
      item.currency?.toUpperCase() === 'EUR' &&
      typeof item.price === 'number' &&
      Number.isFinite(item.price) &&
      item.price > 0,
  );

  // Prioritize Portugal entries first, keeping original recency order within each bucket
  const sorted = [
    ...valid.filter(isPortugueseItem),
    ...valid.filter((item) => !isPortugueseItem(item)),
  ];

  const seenStores = new Set<string>();
  const quotes: WorkerPriceQuote[] = [];

  for (const item of sorted) {
    const store = item.location?.osm_name?.trim() || undefined;
    const dedupeKey = `${store ?? 'unknown'}:${item.location?.osm_address_country_code ?? ''}`;
    if (seenStores.has(dedupeKey)) {
      continue;
    }
    seenStores.add(dedupeKey);

    quotes.push({
      store,
      priceCents: Math.round((item.price as number) * 100),
      currency: 'EUR',
      countryCode:
        item.location?.osm_address_country_code?.trim().toUpperCase() || undefined,
      country: item.location?.osm_address_country?.trim() || undefined,
      date: item.date,
    });

    if (quotes.length >= 5) {
      break;
    }
  }

  return quotes;
}

async function handleGetPrices(
  url: URL,
  env: WorkerEnv,
  corsHeaders: Record<string, string>,
  fetchFn: typeof fetch,
): Promise<Response> {
  const rawBarcode = url.searchParams.get('barcode') ?? '';
  const barcode = normalizeBarcode(rawBarcode);

  if (!isValidRetailBarcode(barcode)) {
    return jsonResponse(
      { error: 'Invalid or missing barcode (expected 8-14 digits).' },
      400,
      corsHeaders,
    );
  }

  const cacheKey = `barcode:${barcode}`;
  if (env.PRICE_CACHE) {
    const cached = await env.PRICE_CACHE.get(cacheKey);
    if (cached) {
      try {
        return jsonResponse(JSON.parse(cached), 200, corsHeaders);
      } catch {
        // Ignore corrupt cache entry and refresh
      }
    }
  }

  const userAgent = env.USER_AGENT || DEFAULT_USER_AGENT;
  const quotes = await fetchOpenPricesQuotes(barcode, userAgent, fetchFn);
  const payload: WorkerPricesResponse = {
    barcode,
    cachedAt: new Date().toISOString(),
    quotes,
  };

  if (env.PRICE_CACHE) {
    await env.PRICE_CACHE.put(cacheKey, JSON.stringify(payload), {
      expirationTtl: quotes.length > 0 ? 43200 : 3600,
    });
  }

  return jsonResponse(payload, 200, corsHeaders);
}

async function checkRateLimit(
  request: Request,
  env: WorkerEnv,
): Promise<{ allowed: boolean; reason?: string }> {
  if (!env.PRICE_CACHE) {
    return { allowed: true };
  }

  const nowIso = new Date().toISOString();

  // 1. Global daily cap across all IPs to protect the shared OFF contributor account
  const parsedCap = Number(env.CONTRIB_DAILY_CAP);
  const dailyCap =
    Number.isInteger(parsedCap) && parsedCap > 0
      ? parsedCap
      : DEFAULT_GLOBAL_DAILY_CAP;
  const dayBucket = nowIso.slice(0, 10); // YYYY-MM-DD
  const globalKey = `rl:contrib:global:${dayBucket}`;
  const globalCount = Number((await env.PRICE_CACHE.get(globalKey)) ?? '0');

  if (Number.isFinite(globalCount) && globalCount >= dailyCap) {
    return {
      allowed: false,
      reason: 'Daily contribution limit reached. Try again tomorrow.',
    };
  }

  // 2. Per-IP hourly cap
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const hourBucket = nowIso.slice(0, 13); // YYYY-MM-DDTHH
  const ipKey = `rl:contrib:${ip}:${hourBucket}`;
  const ipCount = Number((await env.PRICE_CACHE.get(ipKey)) ?? '0');

  if (Number.isFinite(ipCount) && ipCount >= RATE_LIMIT_MAX_PER_HOUR) {
    return {
      allowed: false,
      reason: 'Rate limit exceeded. Try again later.',
    };
  }

  await Promise.all([
    env.PRICE_CACHE.put(
      globalKey,
      String((Number.isFinite(globalCount) ? globalCount : 0) + 1),
      { expirationTtl: 86400 },
    ),
    env.PRICE_CACHE.put(
      ipKey,
      String((Number.isFinite(ipCount) ? ipCount : 0) + 1),
      { expirationTtl: 3600 },
    ),
  ]);

  return { allowed: true };
}

async function handleVerifyAuth(
  request: Request,
  env: WorkerEnv,
  corsHeaders: Record<string, string>,
  fetchFn: typeof fetch,
): Promise<Response> {
  let body: VerifyAuthBody;
  try {
    body = (await request.json()) as VerifyAuthBody;
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400, corsHeaders);
  }

  const target = parseTarget(body.target);
  const userId = (body.userId ?? '').trim();
  const password = body.password ?? '';

  if (!target) {
    return jsonResponse(
      { error: 'Invalid target (expected "food", "beauty", or "products").' },
      400,
      corsHeaders,
    );
  }
  if (!userId || !password) {
    return jsonResponse(
      { error: 'Username and password are required.' },
      400,
      corsHeaders,
    );
  }

  const isProd = env.OFF_ENV?.toLowerCase() === 'production';
  const baseHost = resolveTargetHost(target, isProd);
  const form = new URLSearchParams({
    user_id: userId,
    password,
  });

  const headers: Record<string, string> = {
    'Content-Type': 'application/x-www-form-urlencoded',
    Accept: 'application/json',
    'User-Agent': env.USER_AGENT || DEFAULT_USER_AGENT,
  };
  if (!isProd) {
    headers.Authorization = `Basic ${btoa('off:off')}`;
  }

  const res = await fetchFn(`${baseHost}/cgi/auth.pl`, {
    method: 'POST',
    headers,
    body: form.toString(),
    redirect: 'manual',
  });

  if (res.status === 401 || res.status === 403) {
    return jsonResponse(
      { error: 'Incorrect username or password.' },
      401,
      corsHeaders,
    );
  }

  if (!res.ok) {
    return jsonResponse(
      { error: `Authentication check failed (HTTP ${res.status}).` },
      502,
      corsHeaders,
    );
  }

  const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
  if (contentType.includes('application/json')) {
    const rawText = await res.text().catch(() => '');
    if (rawText.trim()) {
      const payload = JSON.parse(rawText) as {
        status?: number;
        status_verbose?: string;
        user?: { user_id?: string };
      };
      if (typeof payload.status === 'number' && payload.status !== 1) {
        return jsonResponse(
          { error: payload.status_verbose || 'Incorrect username or password.' },
          401,
          corsHeaders,
        );
      }
      return jsonResponse(
        {
          ok: true,
          target,
          userId: payload.user?.user_id || userId,
          environment: isProd ? 'production' : 'staging',
        },
        200,
        corsHeaders,
      );
    }
  }

  return jsonResponse(
    {
      ok: true,
      target,
      userId,
      environment: isProd ? 'production' : 'staging',
    },
    200,
    corsHeaders,
  );
}

async function handleContributeProduct(
  request: Request,
  env: WorkerEnv,
  corsHeaders: Record<string, string>,
  fetchFn: typeof fetch,
): Promise<Response> {
  const rateLimit = await checkRateLimit(request, env);
  if (!rateLimit.allowed) {
    return jsonResponse(
      { error: rateLimit.reason ?? 'Rate limit exceeded. Try again later.' },
      429,
      corsHeaders,
    );
  }

  let body: ContributeProductBody;
  try {
    body = (await request.json()) as ContributeProductBody;
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400, corsHeaders);
  }

  const target = parseTarget(body.target);
  const userId = (body.userId ?? '').trim();
  const password = body.password ?? '';
  const barcode = normalizeBarcode(body.barcode ?? '');
  const name = (body.name ?? '').trim();

  if (!target) {
    return jsonResponse(
      { error: 'Invalid target (expected "food", "beauty", or "products").' },
      400,
      corsHeaders,
    );
  }

  if (!userId || !password) {
    return jsonResponse(
      { error: 'Please connect your Open Facts account in Recurring & Data first.' },
      401,
      corsHeaders,
    );
  }

  if (!isValidRetailBarcode(barcode) || !hasValidGs1CheckDigit(barcode)) {
    return jsonResponse(
      { error: 'A valid GS1 retail barcode (EAN-8/13/UPC) is required.' },
      400,
      corsHeaders,
    );
  }

  if (name.length < 2) {
    return jsonResponse(
      { error: 'Product name must be at least 2 characters.' },
      400,
      corsHeaders,
    );
  }

  const isProd = env.OFF_ENV?.toLowerCase() === 'production';
  const baseHost = resolveTargetHost(target, isProd);

  const form = new URLSearchParams({
    user_id: userId,
    password,
    code: barcode,
    product_name: name,
    lang: (body.lang ?? 'pt').trim() || 'pt',
    countries: (body.countryTag ?? 'en:portugal').trim() || 'en:portugal',
  });

  if (body.brand?.trim()) {
    form.set('brands', body.brand.trim());
  }
  if (body.category?.trim()) {
    form.set('categories', body.category.trim());
  }

  const offHeaders: Record<string, string> = {
    'Content-Type': 'application/x-www-form-urlencoded',
    Accept: 'application/json',
    'User-Agent': env.USER_AGENT || DEFAULT_USER_AGENT,
  };
  if (!isProd) {
    // Open Facts staging (.net) requires HTTP Basic Auth (off:off)
    offHeaders.Authorization = `Basic ${btoa('off:off')}`;
  }

  const offRes = await fetchFn(`${baseHost}/cgi/product_jqm2.pl`, {
    method: 'POST',
    headers: offHeaders,
    body: form.toString(),
  });

  if (offRes.status === 401 || offRes.status === 403) {
    return jsonResponse(
      { error: 'Incorrect Open Facts username or password.' },
      401,
      corsHeaders,
    );
  }

  if (!offRes.ok) {
    return jsonResponse(
      { error: `Submission rejected (HTTP ${offRes.status}).` },
      502,
      corsHeaders,
    );
  }

  const offPayload = (await offRes.json().catch(() => ({}))) as {
    status?: number;
    status_verbose?: string;
  };

  if (offPayload.status !== 1) {
    return jsonResponse(
      {
        error:
          offPayload.status_verbose ||
          'Open Facts did not accept the product update.',
      },
      502,
      corsHeaders,
    );
  }

  return jsonResponse(
    {
      status: 'submitted',
      target,
      barcode,
      environment: isProd ? 'production' : 'staging',
    },
    200,
    corsHeaders,
  );
}

async function handleContributeImage(
  request: Request,
  env: WorkerEnv,
  corsHeaders: Record<string, string>,
  fetchFn: typeof fetch,
): Promise<Response> {
  const rateLimit = await checkRateLimit(request, env);
  if (!rateLimit.allowed) {
    return jsonResponse(
      { error: rateLimit.reason ?? 'Rate limit exceeded. Try again later.' },
      429,
      corsHeaders,
    );
  }

  let incomingForm: FormData;
  try {
    incomingForm = await request.formData();
  } catch {
    return jsonResponse(
      { error: 'Expected multipart/form-data body.' },
      400,
      corsHeaders,
    );
  }

  const target = parseTarget(String(incomingForm.get('target') ?? ''));
  const userId = String(incomingForm.get('userId') ?? '').trim();
  const password = String(incomingForm.get('password') ?? '');
  const barcode = normalizeBarcode(String(incomingForm.get('barcode') ?? ''));
  const imageEntry = incomingForm.get('image');

  if (!target) {
    return jsonResponse(
      { error: 'Invalid target (expected "food", "beauty", or "products").' },
      400,
      corsHeaders,
    );
  }
  if (!userId || !password) {
    return jsonResponse(
      { error: 'Account credentials are required.' },
      401,
      corsHeaders,
    );
  }
  if (!isValidRetailBarcode(barcode) || !hasValidGs1CheckDigit(barcode)) {
    return jsonResponse(
      { error: 'A valid GS1 retail barcode (EAN-8/13/UPC) is required.' },
      400,
      corsHeaders,
    );
  }
  if (
    !imageEntry ||
    typeof imageEntry === 'string' ||
    typeof imageEntry.size !== 'number' ||
    imageEntry.size === 0
  ) {
    return jsonResponse({ error: 'Image file is required.' }, 400, corsHeaders);
  }
  if (imageEntry.size > MAX_UPLOAD_IMAGE_BYTES) {
    return jsonResponse(
      { error: 'Image exceeds 2 MB limit.' },
      413,
      corsHeaders,
    );
  }

  const isProd = env.OFF_ENV?.toLowerCase() === 'production';
  const baseHost = resolveTargetHost(target, isProd);

  const outbound = new FormData();
  outbound.set('code', barcode);
  outbound.set('imagefield', 'front');
  outbound.set('user_id', userId);
  outbound.set('password', password);
  outbound.set('imgupload_front', imageEntry, `${barcode}.jpg`);

  const offHeaders: Record<string, string> = {
    Accept: 'application/json',
    'User-Agent': env.USER_AGENT || DEFAULT_USER_AGENT,
  };
  if (!isProd) {
    offHeaders.Authorization = `Basic ${btoa('off:off')}`;
  }

  const offRes = await fetchFn(`${baseHost}/cgi/product_image_upload.pl`, {
    method: 'POST',
    headers: offHeaders,
    body: outbound,
  });

  if (offRes.status === 401 || offRes.status === 403) {
    return jsonResponse(
      { error: 'Incorrect Open Facts username or password.' },
      401,
      corsHeaders,
    );
  }

  if (!offRes.ok) {
    return jsonResponse(
      { error: `Image upload rejected (HTTP ${offRes.status}).` },
      502,
      corsHeaders,
    );
  }

  const offPayload = (await offRes.json().catch(() => ({}))) as {
    status?: string;
    error?: string;
    imgid?: string | number;
  };

  if (offPayload.status && offPayload.status !== 'status ok') {
    return jsonResponse(
      { error: offPayload.error || 'Open Facts did not accept the image.' },
      502,
      corsHeaders,
    );
  }

  return jsonResponse(
    {
      status: 'uploaded',
      target,
      barcode,
      environment: isProd ? 'production' : 'staging',
    },
    200,
    corsHeaders,
  );
}

export async function handleRequest(
  request: Request,
  env: WorkerEnv,
  fetchFn: typeof fetch = globalThis.fetch,
): Promise<Response> {
  const origin = request.headers.get('Origin');
  const allowedOrigins = parseAllowedOrigins(env.ALLOWED_ORIGINS);
  const corsHeaders = buildCorsHeaders(origin, allowedOrigins);

  if (request.method === 'OPTIONS') {
    if (!isOriginAllowed(origin, allowedOrigins)) {
      return new Response(null, { status: 403 });
    }
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (!isOriginAllowed(origin, allowedOrigins)) {
    return jsonResponse({ error: 'Origin not allowed.' }, 403, corsHeaders);
  }

  const url = new URL(request.url);

  if (request.method === 'GET' && url.pathname === '/v1/health') {
    return jsonResponse(
      {
        ok: true,
        offEnv: env.OFF_ENV?.toLowerCase() === 'production' ? 'production' : 'staging',
        hasPriceCache: Boolean(env.PRICE_CACHE),
        targets: VALID_TARGETS,
      },
      200,
      corsHeaders,
    );
  }

  if (request.method === 'GET' && url.pathname === '/v1/prices') {
    return handleGetPrices(url, env, corsHeaders, fetchFn);
  }

  if (request.method === 'POST' && url.pathname === '/v1/auth/verify') {
    return handleVerifyAuth(request, env, corsHeaders, fetchFn);
  }

  if (request.method === 'POST' && url.pathname === '/v1/contribute/product') {
    return handleContributeProduct(request, env, corsHeaders, fetchFn);
  }

  if (request.method === 'POST' && url.pathname === '/v1/contribute/image') {
    return handleContributeImage(request, env, corsHeaders, fetchFn);
  }

  return jsonResponse({ error: 'Not found.' }, 404, corsHeaders);
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    return handleRequest(request, env);
  },
};
