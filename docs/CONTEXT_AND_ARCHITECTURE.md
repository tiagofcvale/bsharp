# Project Context, Architecture Decisions & Roadmap

This document captures the problem statement, engineering constraints, Architectural Decision Records (ADRs), and product roadmap for **B#** (`BSharp`).

---

## 1. Problem Statement & Goals

1. **Low-Friction Daily Personal Finance (Mobile & Offline):**
   - Eliminate reliance on paid subscriptions, cloud servers, or third-party bank credentials while keeping daily financial tracking fast on a smartphone.
   - Shift from passive expense tracking to **proactive cash-flow forecasting**: knowing your exact projected balance across the next 7 days, 14 days, or any custom window—and spotting intermediate balance dips before payday.
2. **Realistic Pre-Purchase & Grocery Simulation:**
   - Allow building planned shopping baskets with real product prices (by scanning product barcodes in-store or reusing a personal price catalog) to test *"What if I buy X today vs. postpone it?"*.
3. **Shareability & Engineering Portfolio Value:**
   - Serve personal daily life first while remaining effortless to share with others or showcase to technical recruiters via a live static URL (powered by a built-in **Demo Mode**), demonstrating strong software engineering practices (*Local-First* storage, exact integer-cent arithmetic, and an isolated unit-tested domain engine).

---

## 2. Architectural Decision Records (ADRs)

### ADR-01: Local-First PWA Hosted Statically on GitHub Pages (`React + Vite`)
- **Context:** The application must run reliably on an Android smartphone anywhere (including inside supermarkets with poor reception) **without deploying or maintaining cloud backend servers**, and without requiring a home PC to stay powered on.
- **Alternatives Considered:**
  - *Spring Boot / FastAPI + React on localhost/LAN:* Requires either cloud deployment or keeping a personal computer running 24/7 (via LAN / Tailscale), breaking mobile access whenever a laptop is turned off.
  - *Flutter (native `.apk`):* Strong cross-platform option (Android + Linux Desktop), but introduces heavier initial tooling overhead, Dart ramp-up, and lacks an instant zero-install web Live Demo link.
- **Decision:** Build an **Offline-First Progressive Web App (PWA)** using `React + Vite + TypeScript`, served statically over `HTTPS` via **GitHub Pages**, storing **100% of user data on-device** inside `IndexedDB` (`Dexie.js`).
- **Future Escape Hatch:** If native Android capabilities (e.g., bypassing browser CORS or listening to OS notifications) are ever needed, the exact same `React + Vite` codebase can be packaged into a native Android `.apk` using **Capacitor** without rewriting the application.

### ADR-02: Three-Tier Hybrid Strategy for Real Store Prices
- **Context:** Major retail chains and supermarkets rarely expose official public consumer APIs, and client-side HTML scraping is brittle and blocked by browser CORS policies and anti-bot protections.
- **Decision:** Implement product identification and pricing through a **3-tier lookup pipeline**:
  1. **Local Personal Catalog (`IndexedDB`):** Highest priority (`0ms`, works 100% offline). Stores every previously scanned or manually created item alongside its historical price log.
  2. **CORS-Enabled Open Public APIs:**
     - **Open Food Facts API:** Retrieves product name, brand, and thumbnail from `EAN-13` / `EAN-8` barcodes.
     - **Open Prices API:** Fetches crowdsourced real-world retail prices (`EUR`) where available.
  3. **Frictionless 1-Tap Shelf Fallback:** When a scanned product is recognized by *Open Food Facts* but lacks a recent local price in *Open Prices*, the UI auto-fills the product metadata and immediately focuses the numeric price keypad so the user can enter the shelf price in one second—persisting it locally for all future simulations and tracking price inflation over time.

### ADR-03: Exact Financial Arithmetic via Integer Cents
- **Context:** Standard IEEE-754 floating-point numbers (`number` in JavaScript/TypeScript) introduce precision errors in monetary calculations (e.g., `0.1 + 0.2 !== 0.3`).
- **Decision:** All balances, prices, transactions, recurring commitments, and daily projections are stored and computed strictly as **integer cents** (e.g., `€14.99` = `1499`). Decimal parsing and currency formatting are restricted strictly to UI input/output boundaries.

### ADR-04: On-Device Data Durability & Portability
- **Context:** Because no server stores user data, clearing all browser site data on mobile would wipe `IndexedDB`.
- **Decision:**
  1. Request persistent browser storage at startup via `navigator.storage.persist()`.
  2. Ship versioned **`.json` Backup Export & Import** from Day 1 of the MVP.

### ADR-05: Brand Identity & High-Contrast Honeycomb Theme (`B#`)
- **Context:** A personal daily-use tool and portfolio project benefits from a memorable identity that also solves real ergonomic challenges (such as reading financial status quickly under bright supermarket lighting in *Shop Mode*).
- **Decision:** Adopt the **B# (`BSharp`)** identity—combining a developer nod (`C#`/`F#`), exact cent precision (*Be Sharp*), and a **Bee / Honeycomb** visual metaphor (*Charcoal + Honey Gold + Warm Cream*, documented in [DESIGN.md](./DESIGN.md)).

---

## 3. Known Web / PWA Constraints

1. **Browser CORS Restrictions:** Direct client-side requests work seamlessly with CORS-enabled public APIs (*Open Food Facts*, *Open Prices*), whereas arbitrary retail store HTML pages without CORS headers cannot be fetched directly from the browser without a proxy or native wrapper.
2. **No OS Notification Interception:** A web PWA cannot read push notifications from banking or payment apps (which would require a native Android `.apk`).
3. **No Direct PSD2 Open Banking Sync:** Regulated bank APIs require server-held secrets/certificates; reconciliation is handled via fast manual entry and one-tap Planned → Actual conversion in the MVP, followed by CSV bank statement import post-MVP.

---

## 4. Mobile-First Navigation Architecture (4 Core Tabs)

1. **Forecast (Home):** Current balance, quick `+ Actual Transaction` action, flexible horizon selector (*7d*, *14d*, *30d*, or custom end date), daily projected balance chart, and top KPIs (*Projected Ending Balance*, *Lowest Balance & Date*, and *Safe-to-Spend*).
2. **Simulator (Plans & Shop Mode):** Planned baskets and standalone items within the active horizon, real-time *"What-If"* inclusion toggles, live in-store **Shop Mode** launcher, and one-tap *"Mark as Purchased"* reconciliation.
3. **Scanner & Catalog:** Camera barcode scanner, open API + local catalog search, manual item creation, and personal price-change history.
4. **Recurring & Data:** Recurring income/bills management, *Export / Import `.json` Backup*, and *Demo Mode* controls.

---

## 5. Product Roadmap

- **Phase 1 — MVP (Completed):**
  - Single primary wallet, actual transactions, and recurring commitments (monthly/weekly).
  - Pure-TypeScript daily cash-flow projection engine over arbitrary date horizons, backed by `Vitest` unit tests.
  - *"What-If"* simulator with shopping baskets, real-time toggles, and Planned → Actual conversion.
  - **Live In-Store Shop Mode** with real-time wallet impact and spending/safety-buffer alerts while scanning items.
  - Camera barcode scanner + *Open Food Facts* / *Open Prices* integration + Local Catalog with price history.
  - Installable offline PWA + `.json` Backup/Restore + Demo Mode + GitHub Actions deployment to GitHub Pages.
- **Phase 2 — Automation & Reconciliation (Completed):**
  - Configurable **Bank Statement Importer** (`.csv`, `.xls`, `.xlsx`) with local smart row/column/category classification, saved bank profiles, duplicate detection, and atomic *Planned vs. Actual* reconciliation.
  - **Digital Receipt Line-Item Price Extraction** (PDF, text, and offline photo OCR) with fuzzy Personal Catalog price-history sync and optional expense/basket reconciliation.
- **Phase 3 — Optional Extensions:**
  - Multi-wallet support (e.g., *Checking Account*, *Meal Card*, *Savings*).
  - Optional **Capacitor** native Android `.apk` packaging.
