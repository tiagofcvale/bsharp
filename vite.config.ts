/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'node:path';

/** GitHub Pages project path (https://tiagofcvale.github.io/bsharp/). */
const BASE_PATH = '/bsharp/';

/**
 * Matches every Open Food Facts / Open Prices host (world., prices., images., ...).
 * These calls are kept NetworkOnly so product data is cached exclusively by the
 * Local Catalog in IndexedDB (Dexie), per ADR-02.
 */
const OPEN_FOOD_FACTS_PATTERN = /^https:\/\/([a-z0-9-]+\.)*openfoodfacts\.org\/.*/i;

export default defineConfig({
  base: BASE_PATH,
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  build: {
    rolldownOptions: {
      output: {
        // Split heavy vendor libraries into separately cached chunks
        codeSplitting: {
          groups: [
            {
              name: 'vendor-react',
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
            },
            {
              name: 'vendor-charts',
              test: /node_modules[\\/](recharts|d3-[^\\/]+|victory-vendor|es-toolkit|immer|reselect|@reduxjs|react-redux|redux|decimal\.js-light|eventemitter3|tiny-invariant|use-sync-external-store)[\\/]/,
            },
            {
              name: 'vendor-dexie',
              test: /node_modules[\\/](dexie|dexie-react-hooks)[\\/]/,
            },
            {
              name: 'vendor-icons',
              test: /node_modules[\\/]lucide-react[\\/]/,
            },
          ],
        },
      },
    },
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      workbox: {
        // Precache core app shell & ZXing WASM barcode reader; keep heavy optional
        // Phase 2 import parsers (xlsx, pdfjs) runtime-cached on first use for fast installs.
        globPatterns: ['**/*.{js,css,html,wasm}'],
        globIgnores: ['**/assets/xlsx-*.js', '**/assets/pdf-*.js', '**/assets/pdf.worker*.mjs'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        // Offline SPA navigation inside the GitHub Pages sub-path
        navigateFallback: `${BASE_PATH}index.html`,
        navigateFallbackAllowlist: [/^\/bsharp\//],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        runtimeCaching: [
          {
            urlPattern: OPEN_FOOD_FACTS_PATTERN,
            handler: 'NetworkOnly',
          },
          {
            urlPattern: /\/assets\/(xlsx|pdf).*\.m?js$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'bsharp-optional-importers',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
            },
          },
        ],
      },
      manifest: {
        id: BASE_PATH,
        name: 'B# (BSharp)',
        short_name: 'B#',
        description:
          'Local-First personal financial forecasting & What-If shopping simulator',
        lang: 'en',
        start_url: BASE_PATH,
        scope: BASE_PATH,
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#FFFDF2',
        background_color: '#FFFDF2',
        categories: ['finance', 'productivity', 'shopping'],
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: 'pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
    }),
  ],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
  },
});
