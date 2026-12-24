# Design System & Brand Identity — B# (BSharp)

This document defines the brand identity, metaphorical theme, color palette, typography, and mobile-first UI principles for **B#** (`BSharp`).

---

## 1. Brand Identity & Metaphor

- **Display Name:** **B#** *(pronounced "Be Sharp" / "Bee Sharp")*
- **Repository & URL Slug:** `BSharp` *(URL-safe equivalent of `B#`, mirroring `C#` → `CSharp`)*
- **Tagline:** *"Be sharp with every cent. Foresight for your hive, not hindsight."*

### Three Layers of the `B#` Name
1. **Engineering & Precision (`B#`):** A nod to programming languages (`C#`, `F#`) paired with exact **integer-cent** financial math—zero floating-point drift, sharp daily projections.
2. **The Bee & Hive Metaphor (`B` = *Bee*):** Bees forage purposefully (*Shop Mode*), organize provisions into structured cells (*Baskets*), and fiercely protect the colony's honey reserve (*Safety Buffer*) to survive lean periods.
3. **Proactive Awareness (*Be Sharp*):** Spotting cash-flow troughs ahead of time and receiving an immediate **"Buzz"** alert in the supermarket aisle before overspending.

### App Icon & Logo Concept (PWA)
- A bold **Honey Gold hexagon** (single honeycomb cell) set on a **Deep Charcoal** background, framing a crisp geometric **`B#`** monogram (where the `#` subtly echoes a honeycomb grid).

---

## 2. Color Palette

The interface supports both **Light Mode** (default, maximum readability indoors and under bright fluorescent supermarket lighting during *Shop Mode*) and **Dark Mode** (sleek low-glare evening planning).

> [!IMPORTANT]
> **Contrast Rule:** Filled Honey Gold primary buttons (`#F59E0B` / `#FBBF24`) must always use **Deep Charcoal text (`#0F0F12`)** rather than white text, guaranteeing high-contrast WCAG AA/AAA legibility indoors and in brightly lit stores.

### Dark Theme — *"Charcoal Hive"*

| Token | Hex | Usage |
| :--- | :--- | :--- |
| `--bg-primary` | `#0F0F12` | Main app background (*Obsidian Charcoal*) |
| `--bg-surface` | `#18181D` | Cards, basket containers, bottom nav (*Hive Graphite*) |
| `--bg-elevated` | `#222229` | Modals, bottom sheets, active inputs (*Comb Slate*) |
| `--border-subtle` | `#2C2C35` | Card outlines and dividers |
| `--text-primary` | `#FAF8F5` | Primary copy and currency amounts (*Warm Cream*) |
| `--text-muted` | `#A1A1AA` | Secondary labels, dates, inactive states |
| `--brand-honey` | `#F59E0B` | Primary CTAs, active toggles, forecast line (*Amber Honey*) |
| `--brand-nectar` | `#FBBF24` | Hover/highlight accent (*Golden Nectar*) |

### Light Theme — *"Beeswax Daylight"* (Default — High-Glare Store Friendly)

| Token | Hex | Usage |
| :--- | :--- | :--- |
| `--bg-primary` | `#FFFDF7` | Main app background (*Warm Beeswax*) |
| `--bg-surface` | `#FFFFFF` | Primary cards and list surfaces |
| `--bg-elevated` | `#FEF7E6` | Subtle highlighted sections (*Soft Honeycomb*) |
| `--border-subtle` | `#E7E2D8` | Crisp warm borders |
| `--text-primary` | `#141417` | High-contrast charcoal typography |
| `--text-muted` | `#57534E` | Secondary descriptions and metadata |
| `--brand-honey` | `#F59E0B` | Primary button fill (paired with `#141417` text) |
| `--brand-honey-text` | `#B45309` | Accessible amber text links/badges on light backgrounds |

### Semantic Financial Status Tokens

| State | Metaphor | Hex | Trigger Condition |
| :--- | :--- | :--- | :--- |
| **Safe** | *Healthy Hive* | `#10B981` *(Clover Emerald)* | Balance and horizon trough remain comfortably above the *Safety Buffer*. |
| **Warning** | *Buzz Zone* | `#F59E0B` *(Honey Amber)* | *Shop Mode* cart reaches `>= 85%` of Trip Limit, or projected trough dips below the *Safety Buffer*. |
| **Critical** | *Sting Alert* | `#EF4444` *(Hornet Red)* | Projected balance drops below `€0.00` or *Shop Mode* exceeds the Trip Spending Limit. |

---

## 3. Typography & Numeric Precision

- **UI Sans-Serif (`--font-sans`):** `Plus Jakarta Sans` or `Inter` — clean geometric forms optimized for small mobile screens.
- **Financial & Barcode Monospace (`--font-mono`):** `JetBrains Mono` (or `font-variant-numeric: tabular-nums` enforced globally on figures).
  - **Mandatory Rule:** Every currency value (`€142.50`), price delta (`+€0.20`), percentage, date badge, and `EAN-13` barcode must use **tabular numerals** so digits align vertically in lists and never jitter horizontally when toggling *"What-If"* switches or scanning items in *Shop Mode*.

---

## 4. Thematic UI Motifs & Micro-Interactions

Personality should feel **crafted, modern, and restrained**—never cluttered or cartoonish:

1. **Subtle Honeycomb Geometry:**
   - Use clean hexagonal icon containers for key status badges (e.g., *Hive Reserve / Safety Buffer* indicator) and a very faint (`3%–5%` opacity) geometric honeycomb pattern restricted to top hero headers or empty-state graphics.
   - Keep transaction rows, charts, and shopping lists crisp and distraction-free.
2. **Forecast Chart (*The Flight Path*):**
   - Rendered in `Recharts` with a smooth **Honey Gold (`#F59E0B`)** line and subtle amber vertical gradient fill.
   - Displays a horizontal dashed **Safety Buffer (*Hive Reserve*)** line; any trough dipping below `€0.00` highlights the danger zone in **Hornet Red (`#EF4444`)**.
3. **Tactile *"Buzz"* Alerts in Shop Mode:**
   - When adding or scanning an item pushes the cart into the **Warning** or **Critical** zone, the top HUD animates with a sharp border pulse and triggers haptic feedback (`navigator.vibrate([60, 40, 60])` on supported mobile browsers) mimicking a short bee buzz.

---

## 5. Mobile-First Ergonomics

- **One-Handed Supermarket Operation:**
  - All high-frequency controls (4-tab bottom navigation, `+ Transaction` trigger, `Scan Barcode` button, *What-If* switches, and `+ / -` quantity steppers) sit comfortably within the lower thumb zone with a minimum `48x48px` touch target.
- **Shop Mode Sticky HUD:**
  - Pins **Cart Total**, **Remaining Wallet Balance**, and a live **Reserve Depletion Bar** to the top of the viewport, while keeping the camera scanner and active item list effortless to reach with one thumb.
