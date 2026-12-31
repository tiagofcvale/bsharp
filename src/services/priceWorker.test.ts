import {
  contributeImageToOpenFacts,
  contributeProductToOpenFoodFacts,
  fetchWorkerPrices,
  isPriceWorkerConfigured,
  loadOpenFactsAccount,
  removeOpenFactsAccount,
  saveOpenFactsAccount,
  verifyOpenFactsAccount,
} from '@/services';
import {
  handleRequest,
  type KVStore,
  type WorkerEnv,
} from '../../worker/src/index';

function createMemoryKv(): KVStore {
  const store = new Map<string, string>();
  return {
    async get(key: string) {
      return store.get(key) ?? null;
    },
    async put(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('B# Cloudflare Worker, Open Facts accounts & priceWorker client', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('handles CORS preflight and rejects disallowed origins', async () => {
    const env: WorkerEnv = {
      ALLOWED_ORIGINS: 'https://tiagofcvale.github.io,http://localhost:5173',
    };

    const allowedPreflight = await handleRequest(
      new Request('https://worker.example.dev/v1/prices', {
        method: 'OPTIONS',
        headers: { Origin: 'https://tiagofcvale.github.io' },
      }),
      env,
    );
    expect(allowedPreflight.status).toBe(204);
    expect(allowedPreflight.headers.get('Access-Control-Allow-Origin')).toBe(
      'https://tiagofcvale.github.io',
    );

    const blocked = await handleRequest(
      new Request('https://worker.example.dev/v1/health', {
        method: 'GET',
        headers: { Origin: 'https://evil.example.com' },
      }),
      env,
    );
    expect(blocked.status).toBe(403);
  });

  it('caches GET /v1/prices in KV and prioritizes PT EUR quotes', async () => {
    const kv = createMemoryKv();
    const env: WorkerEnv = {
      ALLOWED_ORIGINS: 'http://localhost:5173',
      PRICE_CACHE: kv,
    };

    const upstreamFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          items: [
            {
              price: 2.1,
              currency: 'EUR',
              date: '2026-12-28',
              location: {
                osm_name: 'Carrefour',
                osm_address_country: 'France',
                osm_address_country_code: 'FR',
              },
            },
            {
              price: 1.39,
              currency: 'EUR',
              date: '2026-12-26',
              location: {
                osm_name: 'Continente',
                osm_address_country: 'Portugal',
                osm_address_country_code: 'PT',
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const firstRes = await handleRequest(
      new Request('https://worker.example.dev/v1/prices?barcode=8076809513753', {
        headers: { Origin: 'http://localhost:5173' },
      }),
      env,
      upstreamFetch as unknown as typeof fetch,
    );
    expect(firstRes.status).toBe(200);
    const firstJson = (await firstRes.json()) as {
      barcode: string;
      quotes: Array<{ store?: string; priceCents: number; countryCode?: string }>;
    };
    expect(firstJson.quotes[0]).toMatchObject({
      store: 'Continente',
      priceCents: 139,
      countryCode: 'PT',
    });
    expect(upstreamFetch).toHaveBeenCalledTimes(1);

    // Second call should hit KV cache without calling upstream again
    const secondRes = await handleRequest(
      new Request('https://worker.example.dev/v1/prices?barcode=8076809513753', {
        headers: { Origin: 'http://localhost:5173' },
      }),
      env,
      upstreamFetch as unknown as typeof fetch,
    );
    expect(secondRes.status).toBe(200);
    expect(upstreamFetch).toHaveBeenCalledTimes(1);
  });

  it('verifies user credentials via POST /v1/auth/verify across food, beauty, and products', async () => {
    const env: WorkerEnv = {
      ALLOWED_ORIGINS: 'http://localhost:5173',
      OFF_ENV: 'production',
    };

    const okFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ status: 1, user: { user_id: 'tiago' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const res = await handleRequest(
      new Request('https://worker.example.dev/v1/auth/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:5173',
        },
        body: JSON.stringify({
          target: 'products',
          userId: 'tiago',
          password: 'secret',
        }),
      }),
      env,
      okFetch as unknown as typeof fetch,
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      target: 'products',
      userId: 'tiago',
      environment: 'production',
    });
    expect(String(okFetch.mock.calls[0]?.[0])).toBe(
      'https://world.openproductsfacts.org/cgi/auth.pl',
    );
  });

  it('requires user credentials (no Worker fallback), validates GS1 barcodes, and routes to target host', async () => {
    const kv = createMemoryKv();
    const env: WorkerEnv = {
      ALLOWED_ORIGINS: 'http://localhost:5173',
      OFF_ENV: 'staging',
      PRICE_CACHE: kv,
    };

    // Missing user credentials -> 401
    const noAuthRes = await handleRequest(
      new Request('https://worker.example.dev/v1/contribute/product', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:5173',
        },
        body: JSON.stringify({
          target: 'food',
          barcode: '8076809513753',
          name: 'Spaghetti n.5',
        }),
      }),
      env,
    );
    expect(noAuthRes.status).toBe(401);

    // Invalid GS1 check digit -> 400
    const badBarcodeRes = await handleRequest(
      new Request('https://worker.example.dev/v1/contribute/product', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:5173',
        },
        body: JSON.stringify({
          target: 'beauty',
          userId: 'tiago',
          password: 'secret',
          barcode: '8076809513754',
          name: 'Shampoo',
        }),
      }),
      env,
    );
    expect(badBarcodeRes.status).toBe(400);

    // Valid GS1 barcode -> forwards to Open Beauty Facts staging
    const offFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ status: 1, status_verbose: 'fields saved' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const okRes = await handleRequest(
      new Request('https://worker.example.dev/v1/contribute/product', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:5173',
        },
        body: JSON.stringify({
          target: 'beauty',
          userId: 'tiago',
          password: 'secret',
          barcode: '8076809513753',
          name: 'Coconut Shampoo',
          brand: 'Herbal',
          category: 'Shampoos',
        }),
      }),
      env,
      offFetch as unknown as typeof fetch,
    );

    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({
      status: 'submitted',
      target: 'beauty',
      barcode: '8076809513753',
      environment: 'staging',
    });
    expect(offFetch).toHaveBeenCalledTimes(1);
    expect(String(offFetch.mock.calls[0]?.[0])).toBe(
      'https://world.openbeautyfacts.net/cgi/product_jqm2.pl',
    );
  });

  it('enforces the global daily cap across all IPs on POST /v1/contribute/product', async () => {
    const kv = createMemoryKv();
    const env: WorkerEnv = {
      ALLOWED_ORIGINS: 'http://localhost:5173',
      OFF_ENV: 'staging',
      CONTRIB_DAILY_CAP: '2',
      PRICE_CACHE: kv,
    };

    const offFetch = vi.fn().mockImplementation(async () =>
      new Response(JSON.stringify({ status: 1 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const makeReq = (ip: string) =>
      new Request('https://worker.example.dev/v1/contribute/product', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:5173',
          'CF-Connecting-IP': ip,
        },
        body: JSON.stringify({
          target: 'food',
          userId: 'tiago',
          password: 'secret',
          barcode: '8076809513753',
          name: 'Spaghetti n.5',
        }),
      });

    const r1 = await handleRequest(makeReq('1.1.1.1'), env, offFetch as unknown as typeof fetch);
    const r2 = await handleRequest(makeReq('2.2.2.2'), env, offFetch as unknown as typeof fetch);
    const r3 = await handleRequest(makeReq('3.3.3.3'), env, offFetch as unknown as typeof fetch);

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(429);
    expect(offFetch).toHaveBeenCalledTimes(2);
  });

  it('uploads product photo via POST /v1/contribute/image to the selected Open Facts host', async () => {
    const kv = createMemoryKv();
    const env: WorkerEnv = {
      ALLOWED_ORIGINS: 'http://localhost:5173',
      OFF_ENV: 'production',
      PRICE_CACHE: kv,
    };

    const offFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ status: 'status ok', imgid: 1 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const form = new FormData();
    form.set('target', 'products');
    form.set('userId', 'tiago');
    form.set('password', 'secret');
    form.set('barcode', '8076809513753');
    form.set('image', new Blob(['fake-jpeg'], { type: 'image/jpeg' }), '8076809513753.jpg');

    const req = new Request('https://worker.example.dev/v1/contribute/image', {
      method: 'POST',
      headers: { Origin: 'http://localhost:5173' },
    });
    vi.spyOn(req, 'formData').mockResolvedValue(form);

    const res = await handleRequest(
      req,
      env,
      offFetch as unknown as typeof fetch,
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      status: 'uploaded',
      target: 'products',
      barcode: '8076809513753',
      environment: 'production',
    });
    expect(String(offFetch.mock.calls[0]?.[0])).toBe(
      'https://world.openproductsfacts.org/cgi/product_image_upload.pl',
    );

    const clientFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 'uploaded',
        target: 'products',
        environment: 'production',
      }),
    }) as unknown as typeof fetch;

    const clientRes = await contributeImageToOpenFacts(
      {
        target: 'products',
        userId: 'tiago',
        password: 'secret',
        barcode: '8076809513753',
        image: new Blob(['fake-jpeg'], { type: 'image/jpeg' }),
      },
      {
        baseUrl: 'https://bsharp-worker.example.workers.dev',
        fetchFn: clientFetch,
      },
    );
    expect(clientRes).toEqual({
      ok: true,
      target: 'products',
      environment: 'production',
    });
  });

  it('manages the unified local Open Facts account and frontend worker client calls cleanly', async () => {
    expect(loadOpenFactsAccount()).toBeNull();

    saveOpenFactsAccount('tiago_open', 'pw1');
    expect(loadOpenFactsAccount()).toMatchObject({
      userId: 'tiago_open',
      password: 'pw1',
    });

    removeOpenFactsAccount();
    expect(loadOpenFactsAccount()).toBeNull();

    // Backwards compatibility: legacy per-target map still loads cleanly
    window.localStorage.setItem(
      'bsharp.openFactsAccounts.v1',
      JSON.stringify({
        products: {
          userId: 'tiago_legacy',
          password: 'pw2',
          connectedAt: '2026-12-30T00:00:00.000Z',
        },
      }),
    );
    expect(loadOpenFactsAccount()).toMatchObject({
      userId: 'tiago_legacy',
      password: 'pw2',
    });
    removeOpenFactsAccount();

    expect(isPriceWorkerConfigured('')).toBe(false);
    expect(isPriceWorkerConfigured('https://bsharp-worker.example.workers.dev/')).toBe(
      true,
    );

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        barcode: '8076809513753',
        quotes: [
          {
            store: 'Pingo Doce',
            priceCents: 149,
            currency: 'EUR',
            countryCode: 'PT',
            date: '2026-12-30',
          },
        ],
      }),
    }) as unknown as typeof fetch;

    const quotes = await fetchWorkerPrices('8076809513753', {
      baseUrl: 'https://bsharp-worker.example.workers.dev/',
      fetchFn: mockFetch,
    });
    expect(quotes[0]).toMatchObject({
      barcode: '8076809513753',
      priceCents: 149,
      store: 'Pingo Doce',
    });

    const verifyFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: true,
        userId: 'tiago_prod',
        environment: 'production',
      }),
    }) as unknown as typeof fetch;

    const verified = await verifyOpenFactsAccount('tiago_prod', 'pw2', {
      baseUrl: 'https://bsharp-worker.example.workers.dev',
      fetchFn: verifyFetch,
    });
    expect(verified).toEqual({
      ok: true,
      userId: 'tiago_prod',
      environment: 'production',
    });

    const contribFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 'submitted',
        target: 'products',
        barcode: '8076809513753',
        environment: 'production',
      }),
    }) as unknown as typeof fetch;

    const res = await contributeProductToOpenFoodFacts(
      {
        target: 'products',
        userId: 'tiago_prod',
        password: 'pw2',
        barcode: '8076809513753',
        name: 'Bic Pencil',
        brand: 'BiC',
      },
      {
        baseUrl: 'https://bsharp-worker.example.workers.dev',
        fetchFn: contribFetch,
      },
    );
    expect(res).toEqual({
      ok: true,
      target: 'products',
      environment: 'production',
    });
  });
});
