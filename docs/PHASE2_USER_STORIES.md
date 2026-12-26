# Phase 2 — User Stories & Acceptance Criteria

This document defines the **Phase 2 (Automation & Reconciliation)** User Stories (`US-10` and `US-11`) for **B#** (`BSharp`).

> [!IMPORTANT]
> **Engineering Guarantees:** All parsing, classification, OCR, and reconciliation run **100% locally in the browser** (zero server uploads) using **exact integer cents** and **atomic IndexedDB transactions** (`Dexie` schema `v2`, backup `schemaVersion: 2` with backwards-compatible `v1` import).

---

## US-10: Configurable Bank Statement Importer & Planned-vs-Actual Reconciliation
**As a** user,
**I want to** import `.csv`, `.xls`, or `.xlsx` bank statements locally and reconcile them against my recurring commitments and planned purchases,
**so that** my transaction history and forecast stay accurate without manual re-entry or double-counting.

### Acceptance Criteria
- [x] Accepts `.csv`, `.txt`, `.xls` (including HTML-table and plain-text TSV `.xls` bank exports with UTF-8 / Windows-1252 encoding), and `.xlsx` files 100% client-side.
- [x] Includes a **Smart Statement Classifier** that automatically separates metadata banners, column headers, transaction rows, and summary/footer lines, excludes running balance (`Saldo`) and secondary date (`Data Valor`) columns, merges split whole-euro + cent columns, and auto-categorizes common merchants offline.
- [x] Allows saving reusable **Bank Format Profiles** (`CsvImportProfile`) in `IndexedDB` alongside built-in presets and manual column/delimiter/date/decimal overrides.
- [x] Detects **exact-hash duplicates** and **possible duplicates** (`±1 day` + exact amount) and defaults them to *Skip*.
- [x] Suggests 1-to-1 **Planned → Actual** reconciliation matches against unsettled **Recurring Rules**, planned **Baskets**, and standalone **Planned Items** (all user-overridable before commit).
- [x] Commits all approved rows atomically in a single `IndexedDB` transaction with an explicit toggle to either update `currentBalanceCents` by the net imported delta or record historical statements without altering today's balance.

---

## US-11: Digital Receipt Line-Item Price Extraction & Catalog Sync
**As a** user,
**I want to** extract individual product prices from a digital receipt (PDF, text, or receipt photo) and sync them into my Personal Price Catalog,
**so that** my price history and future shopping simulations stay up to date automatically.

### Acceptance Criteria
- [x] Supports uploading digital `.pdf` receipts (lazy-loaded `pdfjs-dist`), `.txt` receipts, pasted receipt text, or receipt photos (offline `<canvas>` preprocessing + lazy-loaded `tesseract.js` OCR).
- [x] Extracts store name, receipt date, detected total, inline discounts, and line items (multi-quantity, weighted produce, and simple `NAME PRICE` formats) strictly in integer cents, plus Portuguese AT fiscal QR metadata when present.
- [x] Flags discrepancies between the detected receipt total and the sum of extracted lines for manual review.
- [x] Fuzzy-matches extracted lines against existing `catalogItems` so price updates append to existing price history instead of creating duplicates.
- [x] Provides an editable review UI before committing atomically to `catalogItems`, with an optional toggle to also log the final receipt total as an actual Expense (or complete a linked planned `Basket`).
