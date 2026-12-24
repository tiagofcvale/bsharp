# MVP — User Stories & Acceptance Criteria

This document defines the **User Stories (`US-01` through `US-09`)** and **Acceptance Criteria** for the **B#** (`BSharp`) Minimum Viable Product (v1).

> [!IMPORTANT]
> **Cross-Cutting Engineering Rule:** Every monetary value across storage, domain logic, and projections must be represented and calculated in **integer cents** (e.g., `€12.99` = `1299`). The MVP targets a **single primary wallet**.

---

## Domain Functional Flow

```mermaid
flowchart LR
    Balance["US-01 / US-02\nActual Balance & Transactions"] --> Engine["US-04\nDaily Forecast Engine\n(Flexible Horizon)"]
    Recurring["US-03\nRecurring Commitments"] --> Engine
    Scanner["US-05 / US-06\nBarcode Scanner & Local Catalog"] --> Sim["US-07\nWhat-If Simulator\n(Baskets & Toggles)"]
    Scanner --> Shop["US-08\nLive Shop Mode\n(In-Store Cart & Alerts)"]
    Sim -. "Start from Basket" .-> Shop
    Sim --> Engine
    Shop --> Engine
    Sim -. "Mark as Purchased\n(prevents double-counting)" .-> Balance
    Shop -. "Checkout\n(logs actual & updates catalog)" .-> Balance
```

---

## US-01: Configure Current Balance & Safety Buffer
**As a** user,
**I want to** set my current available balance and an optional minimum safety buffer,
**so that** every financial projection starts from my real cash position and warns me before I dip below my comfort threshold.

### Acceptance Criteria
- [x] Allows setting and manually adjusting the **Current Balance** (entered in currency format, stored internally as integer cents).
- [x] Allows configuring an optional **Safety Buffer** (default: `€0.00`), representing the minimum balance threshold the user wants to preserve.
- [x] Any direct manual balance override automatically logs a *"Balance Adjustment"* entry in the transaction history for full auditability.
- [x] Wallet settings persist locally in `IndexedDB` and survive browser restarts and offline usage.

---

## US-02: Record Actual Transactions (Expenses & Income)
**As a** user,
**I want to** quickly log real day-to-day expenses or income entries,
**so that** my current balance remains accurate with minimal friction.

### Acceptance Criteria
- [x] Mobile-first quick-entry form supporting: **Type** (*Expense* by default, or *Income*), **Amount** (`> 0`), **Date** (defaults to today), and optional **Description / Category**.
- [x] Saving a transaction immediately updates the **Current Balance** (`+` income / `-` expense) and recalculates all forecast metrics and charts.
- [x] Allows viewing recent transactions, editing existing entries, or deleting mistakes (accurately reversing their impact on the Current Balance).

---

## US-03: Manage Recurring Commitments (Fixed Bills & Income)
**As a** user,
**I want to** configure recurring income and fixed expenses (e.g., salary, rent, transit pass, gym, subscriptions),
**so that** the forecast engine automatically accounts for them whenever my chosen planning horizon spans their scheduled dates.

### Acceptance Criteria
- [x] Allows creating recurring rules with: **Title**, **Type** (*Income* or *Expense*), **Amount**, **Frequency** (*Monthly* on day `1–31`, or *Weekly* on a specific weekday), and **Status** (*Active / Inactive*).
- [x] **Short-month clamping rule:** A monthly commitment scheduled for day `29`, `30`, or `31` is automatically projected onto the **last valid calendar day of shorter months** (e.g., Feb 28/29 or day 30 in 30-day months).
- [x] **Double-counting prevention:** Allows marking a due/today recurring occurrence as *"Paid / Received"*, updating the Current Balance and marking that specific cycle occurrence as settled so it is not deducted a second time.

---

## US-04: View Daily Balance Forecast Across a Flexible Time Horizon
**As a** user,
**I want to** freely choose any planning window (1 week, 2 weeks, 30 days, or a custom end date) and inspect my day-by-day balance curve,
**so that** I know my exact projected ending balance and whether I face any cash crunch along the way.

### Acceptance Criteria
- [x] Provides one-tap horizon presets (**7 days**, **14 days**, **30 days**) alongside a custom date picker (`Start Date` = today, `End Date` >= today).
- [x] Renders a **Daily Projected Balance Chart**, where each day $d$ in the horizon is computed as:
  `Balance(d) = Balance(d - 1) + RecurringIncome(d) - RecurringExpenses(d) - ActiveSimulatedItems(d)`
- [x] Displays 3 headline KPIs for the selected horizon:
  1. **Projected Ending Balance** (on the final day of the selected window).
  2. **Lowest Projected Balance (Trough)** and the date it occurs — triggering a warning state if it drops below the *Safety Buffer* and a critical alert if it drops below `€0.00`.
  3. **Safe-to-Spend** (total disposable slack and daily average across the horizon): strictly bounded by the **Lowest Projected Balance** minus the *Safety Buffer*, ensuring the user is never told they can safely spend money today that is needed to survive a dip before a future paycheck arrives.

---

## US-05: Scan Product Barcodes & Retrieve Real Prices
**As a** user at home or in a supermarket,
**I want to** scan a product barcode with my phone's camera,
**so that** I can identify the item, fetch or save its real price, and add it directly to my simulation.

### Acceptance Criteria
- [x] Opens an in-browser camera scanner (`HTTPS`) supporting `EAN-13` and `EAN-8` barcodes, plus a manual barcode input fallback if a label is damaged or camera permission is unavailable.
- [x] **Priority 1 — Local Catalog (`0ms` / Offline):** If the barcode already exists locally, immediately returns the saved product details and most recent price.
- [x] **Priority 2 — Open Public APIs (Online):** Queries **Open Food Facts** (product name, brand, image) and **Open Prices** (recent `EUR` prices) in parallel.
- [x] **Priority 3 — Frictionless Price Fallback:** When a product is found (or scanned offline) without an available price in *Open Prices*, pre-fills any known product metadata and immediately focuses the numeric price input for quick shelf-price entry.
- [x] Confirming a price saves/updates the product in the Local Catalog and appends a timestamped price entry (`date` + `priceCents`) to its price history, allowing immediate addition to a simulated plan/basket.

---

## US-06: Manage Personal Item Catalog & Price History
**As a** user,
**I want to** browse, search, and manually create recurring shopping items or typical expenses (with or without barcodes, such as *"Butcher/Produce"*, *"Fuel"*, or *"Dinner Out"*),
**so that** I can build future weekly plans in seconds and track price changes over time.

### Acceptance Criteria
- [x] Allows creating and editing catalog items manually with **Name**, **Unit Price**, and optional **Category** (barcode optional).
- [x] Supports instant local search by product name or barcode.
- [x] Whenever an existing item's price is updated, preserves its historical price entries and displays the delta against the previous recorded price (e.g., `+€0.20` or `-5%`).

---

## US-07: Build Shopping Plans & Run "What-If" Simulations
**As a** user,
**I want to** assemble planned purchases and expenses (individually or grouped into shopping baskets) and toggle them on or off,
**so that** I can simulate different spending choices and see their real-time impact on my projected balance.

### Acceptance Criteria
- [x] Allows adding planned items to the simulator (from the Barcode Scanner, Local Catalog, or quick ad-hoc entry) with **Quantity**, **Unit Price**, and **Scheduled Date**, optionally grouped inside a **Basket** with a target date (e.g., *"Saturday Groceries"*).
- [x] Every individual planned item and every Basket includes an **Active / Ignored Toggle** that recalculates Projected Ending Balance, Lowest Balance, Safe-to-Spend, and the Forecast Chart in real time without deleting the item.
- [x] Displays active subtotals per basket and for the entire active simulation window.
- [x] **Planned → Actual Reconciliation (No Double-Counting):** Allows marking a planned item or basket as *"Purchased / Completed"* (with an option to adjust the final receipt total actually paid), automatically creating the real transaction (`US-02`) and removing the item from pending simulated deductions.

---

## US-08: Live In-Store Shop Mode (Real-Time Cart & Threshold Alerts)
**As a** user actively shopping in a store,
**I want to** activate a dedicated *Shop Mode* where I scan or add every product I pick up and see my resulting wallet balance and threshold alerts live,
**so that** I never get surprised at checkout or accidentally overspend beyond my budget or safety buffer.

### Acceptance Criteria
- [x] **Session Start:** Allows starting *Shop Mode* either as a fresh shopping trip or pre-loaded from an existing planned **Basket** (`US-07`), with an optional **Trip Spending Limit** (in euros, stored in integer cents).
- [x] **Rapid In-Aisle Item Management:** Supports continuous barcode scanning (`US-05` lookup pipeline), quick manual item entry (for unweighted/non-barcoded items like fresh produce or bakery), and one-tap quantity adjustments (`+` / `-` / remove) if an item is put back on the shelf.
- [x] **Live Financial HUD:** Continuously displays at the top of the screen:
  1. **Current Cart Total**
  2. **Post-Purchase Wallet Balance** (`Current Balance - Current Cart Total`)
  3. **Updated Projected Horizon Impact** (how this cart affects the active forecast's *Lowest Projected Balance* and *Ending Balance*, factoring out the linked planned basket if started from one so it is not subtracted twice).
- [x] **Real-Time Overspending Alerts:** Triggers clear visual warnings (and optional mobile haptic feedback via `navigator.vibrate` when supported) as soon as adding an item causes:
  - The Cart Total to approach (`>= 85%`) or exceed the optional **Trip Spending Limit**.
  - The Post-Purchase Wallet Balance or the horizon's **Lowest Projected Balance** to drop below the **Safety Buffer** (*Warning*) or below `€0.00` (*Critical Alert*).
- [x] **Session Persistence:** Persists the active *Shop Mode* cart state locally in `IndexedDB` so locking the phone screen, switching apps, or refreshing the browser in-store never loses scanned items.
- [x] **Checkout & Reconciliation:** Completing *Shop Mode* allows an optional final receipt total adjustment (for store discounts or weight differences), logs the **Actual Transaction** (`US-02`), saves any newly entered/updated product prices to the **Local Catalog** (`US-06`), and marks any linked planned basket (`US-07`) as completed to prevent double-counting. Also supports discarding/canceling the session or saving it as a planned basket without modifying the actual balance.

---

## US-09: Offline PWA Installation, Local Backup & Demo Mode
**As a** user (and developer showcasing the project on a CV/GitHub),
**I want to** install the app offline on my phone, export/import local backups, and offer a one-click demo dataset,
**so that** my personal data stays safe on my device while recruiters or friends can test **B#** effortlessly on GitHub Pages.

### Acceptance Criteria
- [x] Includes a valid Web App Manifest and Service Worker enabling **"Add to Home Screen / Install App"** on Android and full offline operation (excluding new external API lookups).
- [x] Invokes `navigator.storage.persist()` on initialization to protect local `IndexedDB` data against automatic browser storage eviction.
- [x] **Export Backup:** Downloads a versioned, timestamped `.json` file containing the complete local database state.
- [x] **Import Backup:** Validates schema integrity of a selected `.json` backup file and prompts for explicit confirmation before overwriting existing local data.
- [x] **Demo Mode:** Provides a clear action to populate the app with a realistic sample dataset (balance, recurring bills, product catalog, and an active weekly shopping simulation), alongside an option to reset/clear demo data back to a clean slate.

---

## Open Review Checklist Before Implementation

- [x] Validate that the **Planned → Actual** reconciliation flow (`US-03` & `US-07`) matches daily usage expectations.
- [x] Validate the **Safe-to-Spend** formula bounded by the intermediate **Lowest Projected Balance** (`US-04`).
- [x] Validate optional **Basket** grouping alongside standalone planned items (`US-07`).
- [x] Validate the **Live In-Store Shop Mode** flow, HUD metrics, and alert thresholds (`US-08`).
- [x] Confirm if any acceptance criterion should be simplified or adjusted before moving to the implementation plan.
