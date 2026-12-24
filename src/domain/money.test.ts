import {
  assertIntegerCents,
  centsToInputString,
  computePriceDelta,
  formatCents,
  isValidCents,
  multiplyCents,
  parseCurrencyToCents,
} from '@/domain/money';

describe('domain/money (ADR-03 integer cents)', () => {
  describe('isValidCents & assertIntegerCents', () => {
    it('accepts safe integers and rejects floats, NaN, and Infinity', () => {
      expect(isValidCents(0)).toBe(true);
      expect(isValidCents(1499)).toBe(true);
      expect(isValidCents(-500)).toBe(true);
      expect(isValidCents(14.99)).toBe(false);
      expect(isValidCents(Number.NaN)).toBe(false);
      expect(isValidCents(Number.POSITIVE_INFINITY)).toBe(false);
      expect(isValidCents('1499')).toBe(false);

      expect(assertIntegerCents(2500)).toBe(2500);
      expect(() => assertIntegerCents(19.99)).toThrow(RangeError);
    });
  });

  describe('parseCurrencyToCents', () => {
    it('parses dot and comma decimals without IEEE-754 floating-point drift', () => {
      expect(parseCurrencyToCents('0.1')).toBe(10);
      expect(parseCurrencyToCents('0.2')).toBe(20);
      // Classic float trap: 19.99 * 100 === 1998.9999999999998 in IEEE-754
      expect(parseCurrencyToCents('19.99')).toBe(1999);
      expect(parseCurrencyToCents('14,99')).toBe(1499);
      expect(parseCurrencyToCents('€ 142.50')).toBe(14250);
      expect(parseCurrencyToCents('15')).toBe(1500);
      expect(parseCurrencyToCents('.75')).toBe(75);
      expect(parseCurrencyToCents('12.')).toBe(1200);
    });

    it('supports US/UK and EU thousand-grouped amounts', () => {
      expect(parseCurrencyToCents('1,250.50')).toBe(125050);
      expect(parseCurrencyToCents('1.250,50')).toBe(125050);
      expect(parseCurrencyToCents('€1,000,000')).toBe(100000000);
    });

    it('enforces allowNegative and allowZero constraints', () => {
      expect(parseCurrencyToCents('-10.00')).toBeNull();
      expect(parseCurrencyToCents('-10.00', { allowNegative: true })).toBe(-1000);
      expect(parseCurrencyToCents('-0.00', { allowNegative: true })).toBe(0);

      expect(parseCurrencyToCents('0')).toBe(0);
      expect(parseCurrencyToCents('0.00', { allowZero: false })).toBeNull();
    });

    it('rejects malformed strings and more than 2 decimal places', () => {
      expect(parseCurrencyToCents('')).toBeNull();
      expect(parseCurrencyToCents('   ')).toBeNull();
      expect(parseCurrencyToCents('abc')).toBeNull();
      expect(parseCurrencyToCents('14.999')).toBeNull();
      expect(parseCurrencyToCents('12,34.56')).toBeNull();
      expect(parseCurrencyToCents('--5.00', { allowNegative: true })).toBeNull();
    });
  });

  describe('formatCents & centsToInputString', () => {
    it('formats positive, negative, zero, and signed deltas deterministically', () => {
      expect(formatCents(0)).toBe('€0.00');
      expect(formatCents(5)).toBe('€0.05');
      expect(formatCents(1499)).toBe('€14.99');
      expect(formatCents(125050)).toBe('€1,250.50');
      expect(formatCents(-1499)).toBe('-€14.99');
      expect(formatCents(20, { showPlusSign: true })).toBe('+€0.20');
      expect(formatCents(0, { showPlusSign: true })).toBe('€0.00');
    });

    it('converts cents to plain decimal input string', () => {
      expect(centsToInputString(1499)).toBe('14.99');
      expect(centsToInputString(5)).toBe('0.05');
      expect(centsToInputString(-350)).toBe('-3.50');
    });
  });

  describe('multiplyCents & computePriceDelta', () => {
    it('multiplies integer quantities and rounds fractional weights cleanly', () => {
      expect(multiplyCents(199, 3)).toBe(597);
      expect(multiplyCents(333, 0.5)).toBe(167);
      expect(multiplyCents(250, 0)).toBe(0);
      expect(() => multiplyCents(100, -1)).toThrow(RangeError);
    });

    it('computes catalog price change deltas and percentages (US-06)', () => {
      expect(computePriceDelta(200, 220)).toEqual({
        diffCents: 20,
        percentChange: 10,
        direction: 'up',
      });
      expect(computePriceDelta(400, 380)).toEqual({
        diffCents: -20,
        percentChange: -5,
        direction: 'down',
      });
      expect(computePriceDelta(150, 150)).toEqual({
        diffCents: 0,
        percentChange: 0,
        direction: 'same',
      });
      expect(computePriceDelta(0, 199)).toEqual({
        diffCents: 199,
        percentChange: null,
        direction: 'up',
      });
    });
  });
});
