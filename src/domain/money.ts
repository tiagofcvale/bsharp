/**
 * Exact integer-cent monetary helpers (ADR-03).
 *
 * All balances, prices, transactions, and forecasts are represented as safe integers
 * in cents (e.g., €14.99 === 1499). Decimal parsing and formatting happen strictly
 * at UI input/output boundaries.
 */

export type Cents = number;

export interface ParseCurrencyOptions {
  allowNegative?: boolean;
  allowZero?: boolean;
}

export interface FormatCentsOptions {
  showPlusSign?: boolean;
}

export interface PriceDelta {
  diffCents: Cents;
  percentChange: number | null;
  direction: 'up' | 'down' | 'same';
}

export function isValidCents(value: unknown): value is Cents {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

export function assertIntegerCents(value: number, label = 'amount'): Cents {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`Expected safe integer cents for ${label}, received: ${String(value)}`);
  }
  return value;
}

/**
 * Parses a user-entered EUR currency string into exact integer cents without IEEE-754 drift.
 * Accepts inputs like "14.99", "14,99", "€1,250.50", "1.250,50", "15", "0.5".
 * Returns `null` when invalid or violating sign/zero constraints.
 */
export function parseCurrencyToCents(
  rawInput: string,
  options: ParseCurrencyOptions = {},
): Cents | null {
  const { allowNegative = false, allowZero = true } = options;

  let cleaned = rawInput.trim().replace(/€/g, '').replace(/\s+/g, '');
  if (cleaned.length === 0) {
    return null;
  }

  let isNegative = false;
  if (cleaned.startsWith('-')) {
    if (!allowNegative) {
      return null;
    }
    isNegative = true;
    cleaned = cleaned.slice(1);
  } else if (cleaned.startsWith('+')) {
    cleaned = cleaned.slice(1);
  }

  if (cleaned.length === 0) {
    return null;
  }

  const lastDot = cleaned.lastIndexOf('.');
  const lastComma = cleaned.lastIndexOf(',');
  let integerPart = cleaned;
  let fractionPart = '';

  if (lastDot !== -1 && lastComma !== -1) {
    // Both separators present: the rightmost one is the decimal separator,
    // and the other must be valid 3-digit thousand grouping.
    const decimalSep = lastDot > lastComma ? '.' : ',';
    const thousandSep = decimalSep === '.' ? ',' : '.';
    const splitIndex = Math.max(lastDot, lastComma);
    const rawInt = cleaned.slice(0, splitIndex);
    fractionPart = cleaned.slice(splitIndex + 1);

    if (!isValidThousandGrouped(rawInt, thousandSep)) {
      return null;
    }
    integerPart = rawInt.split(thousandSep).join('');
  } else if (lastDot !== -1 || lastComma !== -1) {
    const sep = lastDot !== -1 ? '.' : ',';
    const parts = cleaned.split(sep);
    if (parts.length === 2) {
      // Single separator: treat as decimal (1 or 2 fraction digits, or trailing separator like "12.")
      integerPart = parts[0] === '' ? '0' : parts[0];
      fractionPart = parts[1];
    } else {
      // Multiple identical separators: only valid if strict thousand grouping with no decimals (e.g. "1,000,000")
      if (!isValidThousandGrouped(cleaned, sep)) {
        return null;
      }
      integerPart = parts.join('');
    }
  }

  if (!/^\d+$/.test(integerPart)) {
    return null;
  }

  if (fractionPart.length > 2 || !/^\d*$/.test(fractionPart)) {
    return null;
  }

  const normalizedFraction = fractionPart.padEnd(2, '0');
  const euros = Number(integerPart);
  const centsFraction = Number(normalizedFraction);

  if (!Number.isSafeInteger(euros) || euros > Math.floor((Number.MAX_SAFE_INTEGER - 99) / 100)) {
    return null;
  }

  const totalAbsCents = euros * 100 + centsFraction;
  if (totalAbsCents === 0 && !allowZero) {
    return null;
  }

  if (totalAbsCents === 0) {
    return 0;
  }

  return isNegative ? -totalAbsCents : totalAbsCents;
}

function isValidThousandGrouped(raw: string, sep: string): boolean {
  const segments = raw.split(sep);
  if (segments.length < 2) {
    return false;
  }
  if (!/^[1-9]\d{0,2}$/.test(segments[0])) {
    return false;
  }
  for (let i = 1; i < segments.length; i++) {
    if (!/^\d{3}$/.test(segments[i])) {
      return false;
    }
  }
  return true;
}

/**
 * Formats integer cents as a deterministic EUR string (e.g., `€14.99`, `-€14.99`, `+€0.20`, `€1,250.50`).
 */
export function formatCents(cents: Cents, options: FormatCentsOptions = {}): string {
  assertIntegerCents(cents);
  const { showPlusSign = false } = options;

  const abs = Math.abs(cents);
  const wholeEuros = Math.floor(abs / 100);
  const remainderCents = abs % 100;

  const formattedWhole = wholeEuros.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const formattedCents = remainderCents.toString().padStart(2, '0');

  const sign = cents < 0 ? '-' : cents > 0 && showPlusSign ? '+' : '';
  return `${sign}€${formattedWhole}.${formattedCents}`;
}

/**
 * Converts integer cents into a plain decimal string suitable for pre-filling numeric inputs (`1499` -> `"14.99"`).
 */
export function centsToInputString(cents: Cents): string {
  assertIntegerCents(cents);
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const wholeEuros = Math.floor(abs / 100);
  const remainderCents = (abs % 100).toString().padStart(2, '0');
  return `${sign}${wholeEuros}.${remainderCents}`;
}

/**
 * Multiplies a unit price in cents by a positive quantity (supports integer counts and fractional weights),
 * rounding half-up to the nearest integer cent.
 */
export function multiplyCents(unitPriceCents: Cents, quantity: number): Cents {
  assertIntegerCents(unitPriceCents, 'unitPriceCents');
  if (!Number.isFinite(quantity) || quantity < 0) {
    throw new RangeError(`Expected non-negative finite quantity, received: ${String(quantity)}`);
  }
  if (Number.isInteger(quantity)) {
    return assertIntegerCents(unitPriceCents * quantity, 'lineTotalCents');
  }
  return assertIntegerCents(Math.round(unitPriceCents * quantity), 'lineTotalCents');
}

/**
 * Computes the price difference and percentage delta between two catalog price points (US-06).
 */
export function computePriceDelta(previousCents: Cents, currentCents: Cents): PriceDelta {
  assertIntegerCents(previousCents, 'previousCents');
  assertIntegerCents(currentCents, 'currentCents');

  const diffCents = currentCents - previousCents;
  const direction: PriceDelta['direction'] =
    diffCents > 0 ? 'up' : diffCents < 0 ? 'down' : 'same';

  if (previousCents <= 0) {
    return { diffCents, percentChange: null, direction };
  }

  const rawPercent = (diffCents / previousCents) * 100;
  const percentChange = Math.round(rawPercent * 10) / 10;

  return {
    diffCents,
    percentChange: Object.is(percentChange, -0) ? 0 : percentChange,
    direction,
  };
}
