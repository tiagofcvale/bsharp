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
  | 'shop-mode'
  | 'csv-import'
  | 'receipt-import';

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
  /** Deterministic fingerprint for deduplicating imported bank statement rows. */
  externalHash?: string;
  /** Optional batch identifier grouping transactions created in a single import run. */
  importBatchId?: string;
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

export type NutrientLevel = 'low' | 'moderate' | 'high';

export interface ProductNutrition {
  nutriScoreGrade?: 'a' | 'b' | 'c' | 'd' | 'e';
  novaGroup?: 1 | 2 | 3 | 4;
  energyKcal100g?: number;
  proteins100g?: number;
  carbohydrates100g?: number;
  sugars100g?: number;
  fat100g?: number;
  saturatedFat100g?: number;
  fiber100g?: number;
  salt100g?: number;
  nutrientLevels?: {
    fat?: NutrientLevel;
    saturatedFat?: NutrientLevel;
    sugars?: NutrientLevel;
    salt?: NutrientLevel;
  };
}

export interface CatalogItem {
  id: string;
  barcode?: string;
  name: string;
  brand?: string;
  category?: string;
  imageUrl?: string;
  nutrition?: ProductNutrition;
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

export type CsvDelimiter = ',' | ';' | '\t';

export type CsvDateFormat = 'YYYY-MM-DD' | 'DD/MM/YYYY' | 'DD-MM-YYYY' | 'MM/DD/YYYY';

export type CsvAmountMode = 'signed' | 'split';

export type CsvDecimalSeparator = '.' | ',';

export interface CsvImportProfile {
  id: string;
  name: string;
  delimiter: CsvDelimiter;
  hasHeader: boolean;
  /** Number of leading metadata/blank rows to skip before header or data. */
  skipRows: number;
  /** 0-based column index for the transaction date. */
  dateColumn: number;
  dateFormat: CsvDateFormat;
  /** 0-based column index for the transaction description/merchant. */
  descriptionColumn: number;
  amountMode: CsvAmountMode;
  /** 0-based column index for signed amount (used when `amountMode === 'signed'`). */
  amountColumn?: number;
  /** 0-based column index for debit/expense amount (used when `amountMode === 'split'`). */
  debitColumn?: number;
  /** 0-based column index for credit/income amount (used when `amountMode === 'split'`). */
  creditColumn?: number;
  decimalSeparator: CsvDecimalSeparator;
  /** Optional 0-based column index for category. */
  categoryColumn?: number;
  createdAt: string;
  updatedAt: string;
}

export type ReceiptMatchConfidence = 'high' | 'medium' | 'low';

export interface ReceiptLineDraft {
  rawText: string;
  name: string;
  quantity: number;
  unitPriceCents: Cents;
  lineTotalCents: Cents;
  matchedCatalogItemId?: string;
  confidence: ReceiptMatchConfidence;
}
