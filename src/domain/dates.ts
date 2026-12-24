/**
 * Civil calendar date utilities (`YYYY-MM-DD`) immune to UTC / DST timezone shifts.
 */

export type ISODateString = string;

export const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

export interface DateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new RangeError(`Invalid month (expected 1..12): ${String(month)}`);
  }
  switch (month) {
    case 2:
      return isLeapYear(year) ? 29 : 28;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    default:
      return 31;
  }
}

/**
 * Clamps a scheduled recurring day of month (1..31) to the last valid calendar day
 * of shorter months (US-03 short-month clamping rule).
 */
export function clampDayOfMonth(year: number, month: number, targetDay: number): number {
  if (!Number.isInteger(targetDay) || targetDay < 1 || targetDay > 31) {
    throw new RangeError(`Invalid dayOfMonth (expected 1..31): ${String(targetDay)}`);
  }
  return Math.min(targetDay, daysInMonth(year, month));
}

export function formatDatePartsISO(year: number, month: number, day: number): ISODateString {
  const y = year.toString().padStart(4, '0');
  const m = month.toString().padStart(2, '0');
  const d = day.toString().padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isValidISODate(value: unknown): value is ISODateString {
  if (typeof value !== 'string') {
    return false;
  }
  const match = ISO_DATE_REGEX.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12) {
    return false;
  }
  return day >= 1 && day <= daysInMonth(year, month);
}

export function parseISODateParts(iso: ISODateString): DateParts {
  if (!isValidISODate(iso)) {
    throw new RangeError(`Invalid ISO calendar date: "${iso}"`);
  }
  return {
    year: Number(iso.slice(0, 4)),
    month: Number(iso.slice(5, 7)),
    day: Number(iso.slice(8, 10)),
  };
}

/**
 * Extracts the local civil calendar date (`YYYY-MM-DD`) from a JS `Date` instance.
 */
export function toISODateLocal(date: Date = new Date()): ISODateString {
  return formatDatePartsISO(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

export function todayISO(now: Date = new Date()): ISODateString {
  return toISODateLocal(now);
}

function toUTCMidnightMs(iso: ISODateString): number {
  const { year, month, day } = parseISODateParts(iso);
  return Date.UTC(year, month - 1, day);
}

function fromUTCMidnightMs(ms: number): ISODateString {
  const d = new Date(ms);
  return formatDatePartsISO(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/**
 * Returns the weekday index (`0` = Sunday .. `6` = Saturday) for an ISO calendar date.
 */
export function getDayOfWeekISO(iso: ISODateString): number {
  return new Date(toUTCMidnightMs(iso)).getUTCDay();
}

/**
 * Adds (or subtracts) whole calendar days from an ISO date string.
 */
export function addDaysISO(iso: ISODateString, deltaDays: number): ISODateString {
  if (!Number.isInteger(deltaDays)) {
    throw new RangeError(`deltaDays must be an integer, received: ${String(deltaDays)}`);
  }
  return fromUTCMidnightMs(toUTCMidnightMs(iso) + deltaDays * MS_PER_DAY);
}

/**
 * Returns `endIso - startIso` in whole calendar days.
 */
export function diffDaysISO(startIso: ISODateString, endIso: ISODateString): number {
  return Math.round((toUTCMidnightMs(endIso) - toUTCMidnightMs(startIso)) / MS_PER_DAY);
}

export function compareISODates(a: ISODateString, b: ISODateString): number {
  if (!isValidISODate(a) || !isValidISODate(b)) {
    throw new RangeError(`Invalid ISO date comparison: "${a}" vs "${b}"`);
  }
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Generates an inclusive, chronologically ordered list of ISO dates from `startIso` to `endIso`.
 * Returns an empty array if `endIso < startIso`.
 */
export function listDateRange(startIso: ISODateString, endIso: ISODateString): ISODateString[] {
  const totalDays = diffDaysISO(startIso, endIso);
  if (totalDays < 0) {
    return [];
  }
  const startMs = toUTCMidnightMs(startIso);
  const dates: ISODateString[] = [];
  for (let i = 0; i <= totalDays; i++) {
    dates.push(fromUTCMidnightMs(startMs + i * MS_PER_DAY));
  }
  return dates;
}

/**
 * Returns the `YYYY-MM` period key for an ISO date string.
 */
export function toYearMonth(iso: ISODateString): string {
  if (!isValidISODate(iso)) {
    throw new RangeError(`Invalid ISO calendar date: "${iso}"`);
  }
  return iso.slice(0, 7);
}
