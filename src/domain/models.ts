import type { ISODateString } from './dates';
import type { Cents } from './money';

export type RiskLevel = 'safe' | 'warning' | 'critical';

export type HorizonPreset = '7d' | '14d' | '30d' | 'custom';

export interface WalletSettings {
  id: 'primary';
  currentBalanceCents: Cents;
  safetyBufferCents: Cents;
  updatedAt: string;
}

export type TransactionType = 'expense' | 'income' | 'adjustment';

export type TransactionSource =
  | 'manual'
  | 'balance-adjustment'
  | 'recurring'
  | 'planned-item'
  | 'basket'
  | 'shop-mode';

export interface Transaction {
  id: string;
  type: TransactionType;
  /**
   * Positive integer cents for `'expense'` and `'income'`.
   * Signed integer cents (`newBalance - previousBalance`) for `'adjustment'`.
   */
  amountCents: Cents;
  date: ISODateString;
  description: string;
  category?: string;
  source: TransactionSource;
  createdAt: string;
}

export type RecurringFrequency = 'monthly' | 'weekly';

export interface RecurringRule {
  id: string;
  title: string;
  type: 'income' | 'expense';
  amountCents: Cents;
  frequency: RecurringFrequency;
  /** 1..31 when `frequency === 'monthly'` (clamped on shorter months per US-03). */
  dayOfMonth?: number;
  /** 0 (Sunday) .. 6 (Saturday) when `frequency === 'weekly'`. */
  dayOfWeek?: number;
  active: boolean;
  /**
   * Cycle keys marked as settled (`Paid / Received`) to prevent double-counting (US-03):
   * - Monthly rules use `'YYYY-MM'` (e.g., `'2026-12'`).
   * - Weekly rules use the exact occurrence date `'YYYY-MM-DD'`.
   */
  settledCycles: string[];
  createdAt: string;
  updatedAt: string;
}

export interface PricePoint {
  priceCents: Cents;
  recordedAt: string;
  store?: string;
}

export interface CatalogItem {
  id: string;
  barcode?: string;
  name: string;
  brand?: string;
  category?: string;
  imageUrl?: string;
  currentPriceCents: Cents;
  priceHistory: PricePoint[];
  createdAt: string;
  updatedAt: string;
}

export type BasketStatus = 'planned' | 'completed' | 'discarded';

export interface Basket {
  id: string;
  name: string;
  targetDate: ISODateString;
  active: boolean;
  status: BasketStatus;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type PlannedItemStatus = 'planned' | 'purchased' | 'discarded';

export interface PlannedItem {
  id: string;
  basketId?: string;
  catalogItemId?: string;
  barcode?: string;
  name: string;
  quantity: number;
  unitPriceCents: Cents;
  scheduledDate: ISODateString;
  active: boolean;
  status: PlannedItemStatus;
  purchasedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ShopCartItem {
  id: string;
  catalogItemId?: string;
  barcode?: string;
  name: string;
  brand?: string;
  quantity: number;
  unitPriceCents: Cents;
  addedAt: string;
}

export interface ShopSession {
  id: 'active';
  status: 'idle' | 'active';
  linkedBasketId?: string;
  tripLimitCents?: Cents;
  items: ShopCartItem[];
  startedAt?: string;
  updatedAt: string;
}
