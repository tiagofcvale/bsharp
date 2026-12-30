/**
 * GS1 retail barcode normalization and check-digit validation for the B# Worker.
 */

export function normalizeBarcode(raw: string): string {
  return raw.replace(/[^0-9A-Za-z]/g, '').trim();
}

export function isValidRetailBarcode(raw: string): boolean {
  const code = normalizeBarcode(raw);
  return /^\d{8}$|^\d{12}$|^\d{13}$|^\d{14}$/.test(code);
}

export function hasValidGs1CheckDigit(raw: string): boolean {
  const code = normalizeBarcode(raw);
  if (!isValidRetailBarcode(code)) {
    return false;
  }

  const digits = code.split('').map((d) => Number(d));
  const checkDigit = digits[digits.length - 1];
  let sum = 0;

  for (let i = digits.length - 2, posFromRight = 1; i >= 0; i -= 1, posFromRight += 1) {
    const weight = posFromRight % 2 === 1 ? 3 : 1;
    sum += digits[i] * weight;
  }

  const expected = (10 - (sum % 10)) % 10;
  return checkDigit === expected;
}
