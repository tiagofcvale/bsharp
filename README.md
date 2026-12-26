# B# (BSharp)

**B#** (`BSharp`) is a **Local-First Progressive Web App (PWA)** for personal financial forecasting, **"What-If" shopping simulation**, and **live in-store budget tracking**.

Unlike traditional personal finance apps that only provide a retrospective breakdown of money already spent, **B#** focuses on forward-looking decisions (*"foresight, not hindsight"*): pick any custom time horizon (1 week, 2 weeks, 1 month, or custom dates), assemble planned shopping baskets using real barcode scanning and price history, and immediately see how every purchase impacts your daily projected balance curve before spending.

---

## Key Features

- **100% Private & Offline-First (Serverless):** All financial records live exclusively on the user's device (`IndexedDB`). Zero cloud accounts, zero external servers, zero telemetry.
- **Flexible Horizon Cash-Flow Projection:** Day-by-day balance projection across any custom date window, highlighting **Projected Ending Balance**, **Lowest Projected Balance (Trough)** with early risk alerts, and **Safe-to-Spend** allowance.
- **"What-If" Simulator with Baskets & Toggles:** Group items into shopping baskets or standalone planned expenses, toggle items on/off in real time, and convert simulated items into actual transactions without double-counting.
- **Live In-Store Shop Mode:** Activate a real-time shopping session at the store—scan items as you put them in your cart, watch your remaining wallet balance and projected horizon balance update live, and get instant alerts before crossing a trip limit or your Safety Buffer.
- **Barcode Scanner & Hybrid Price Catalog:** In-browser mobile camera barcode scanning (`EAN-13` / `EAN-8`) combining a fast offline **Local Catalog** (with personal price-change tracking) and open public APIs (**Open Food Facts** & **Open Prices**).
- **Bank Statement Importer (`.csv` / `.xls` / `.xlsx`) & Reconciliation:** Client-side bank statement parser with local smart row/column/category classification, saved bank profiles, duplicate detection, and atomic *Planned vs. Actual* reconciliation.
- **Digital Receipt Line-Item Price Extraction:** Extract item prices from digital PDFs, pasted text, or receipt photos (lazy-loaded `pdfjs-dist` & offline `tesseract.js` OCR) and sync them directly into your Local Catalog price history.
- **Installable Mobile PWA & Demo Mode:** Statically hosted via **GitHub Pages (`HTTPS`)**, installable on Android for full offline usage, featuring **versioned `.json` Backup/Restore** and a one-click **Demo Mode** for instant portfolio evaluation.

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend & UI** | `React` + `Vite` + `TypeScript` (Strict) + `Tailwind CSS` |
| **Data Visualization** | `Recharts` |
| **Local Database** | `Dexie.js` (Reactive `IndexedDB` persistence) |
| **PWA & Offline Support** | `vite-plugin-pwa` (Service Worker + Web App Manifest) |
| **Barcode & Price APIs** | `BarcodeDetector` / ZXing WASM + `Open Food Facts` & `Open Prices` APIs |
| **Testing & Financial Rigor** | `Vitest` (isolated pure-TS simulation engine using **integer cents**) |
| **CI/CD & Static Hosting** | `GitHub Actions` + `GitHub Pages` |

---

## Project Documentation

- [Project Context, Architecture Decisions (ADRs) & Roadmap](./docs/CONTEXT_AND_ARCHITECTURE.md)
- [MVP User Stories & Acceptance Criteria](./docs/MVP_USER_STORIES.md)
- [Phase 2 User Stories & Acceptance Criteria](./docs/PHASE2_USER_STORIES.md)
- [Design System & Brand Identity (Bee / Honeycomb Theme)](./docs/DESIGN.md)
