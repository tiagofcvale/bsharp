import {
  addDaysISO,
  clampDayOfMonth,
  compareISODates,
  daysInMonth,
  diffDaysISO,
  getDayOfWeekISO,
  isLeapYear,
  isValidISODate,
  listDateRange,
  parseISODateParts,
  toISODateLocal,
  toYearMonth,
} from '@/domain/dates';

describe('domain/dates (civil calendar dates)', () => {
  it('validates leap years and days in month accurately', () => {
    expect(isLeapYear(2024)).toBe(true);
    expect(isLeapYear(2026)).toBe(false);
    expect(isLeapYear(2000)).toBe(true);
    expect(isLeapYear(1900)).toBe(false);

    expect(daysInMonth(2024, 2)).toBe(29);
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2026, 4)).toBe(30);
    expect(daysInMonth(2026, 12)).toBe(31);
  });

  it('clamps recurring monthly days 29, 30, 31 onto shorter months (US-03)', () => {
    expect(clampDayOfMonth(2026, 2, 31)).toBe(28);
    expect(clampDayOfMonth(2024, 2, 31)).toBe(29);
    expect(clampDayOfMonth(2026, 4, 31)).toBe(30);
    expect(clampDayOfMonth(2026, 12, 31)).toBe(31);
    expect(clampDayOfMonth(2026, 2, 15)).toBe(15);
  });

  it('validates and parses real ISO calendar dates', () => {
    expect(isValidISODate('2026-12-24')).toBe(true);
    expect(isValidISODate('2024-02-29')).toBe(true);
    expect(isValidISODate('2026-02-29')).toBe(false);
    expect(isValidISODate('2026-13-01')).toBe(false);
    expect(isValidISODate('24-12-2026')).toBe(false);

    expect(parseISODateParts('2026-12-24')).toEqual({
      year: 2026,
      month: 12,
      day: 24,
    });
    expect(toYearMonth('2026-12-24')).toBe('2026-12');
  });

  it('adds days, diffs days, and spans month/year boundaries cleanly', () => {
    expect(addDaysISO('2026-12-24', 7)).toBe('2026-12-31');
    expect(addDaysISO('2026-12-24', 8)).toBe('2027-01-01');
    expect(addDaysISO('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDaysISO('2026-02-28', 1)).toBe('2026-03-01');

    expect(diffDaysISO('2026-12-24', '2027-01-07')).toBe(14);
    expect(compareISODates('2026-12-24', '2026-12-25')).toBe(-1);
    // 2026-12-24 is a Thursday (4)
    expect(getDayOfWeekISO('2026-12-24')).toBe(4);
  });

  it('lists inclusive date ranges and preserves local Date components', () => {
    expect(listDateRange('2026-12-30', '2027-01-02')).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
    expect(listDateRange('2026-12-24', '2026-12-24')).toEqual(['2026-12-24']);
    expect(listDateRange('2026-12-25', '2026-12-24')).toEqual([]);

    const localMidnight = new Date(2026, 11, 24, 0, 15, 0);
    expect(toISODateLocal(localMidnight)).toBe('2026-12-24');
  });
});
