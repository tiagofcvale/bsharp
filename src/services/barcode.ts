/**
 * Retail barcode normalization & validation utilities (`EAN-13`, `EAN-8`, `UPC-A`).
 */

export function normalizeBarcode(raw: string): string {
  return raw.replace(/[\s-]+/g, '').trim();
}

/**
 * Checks whether a normalized string looks like a valid numeric retail barcode (8 to 14 digits).
 */
export function isValidRetailBarcode(raw: string): boolean {
  const code = normalizeBarcode(raw);
  return /^\d{8,14}$/.test(code);
}

/**
 * Validates standard GS1 modulo-10 check digit for EAN-8, UPC-A (12), EAN-13, and GTIN-14 codes.
 */
export function hasValidGs1CheckDigit(raw: string): boolean {
  const code = normalizeBarcode(raw);
  if (!/^\d+$/.test(code) || ![8, 12, 13, 14].includes(code.length)) {
    return false;
  }

  const digits = code.split('').map(Number);
  const checkDigit = digits.pop()!;
  let sum = 0;

  // From right to left (excluding check digit), weights alternate 3, 1, 3, 1...
  for (let i = digits.length - 1, posFromRight = 0; i >= 0; i--, posFromRight++) {
    const weight = posFromRight % 2 === 0 ? 3 : 1;
    sum += digits[i] * weight;
  }

  const expectedCheck = (10 - (sum % 10)) % 10;
  return checkDigit === expectedCheck;
}
