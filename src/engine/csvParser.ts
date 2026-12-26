import { formatDatePartsISO, isValidISODate, type ISODateString } from '@/domain/dates';
import type {
  CsvAmountMode,
  CsvDateFormat,
  CsvDecimalSeparator,
  CsvDelimiter,
  CsvImportProfile,
} from '@/domain/models';
import type { Cents } from '@/domain/money';

export type CsvProfileConfig = Omit<
  CsvImportProfile,
  'id' | 'name' | 'createdAt' | 'updatedAt'
>;

export interface CsvBuiltInPreset {
  id: string;
  name: string;
  description: string;
  config: CsvProfileConfig;
}

export interface NormalizedCsvRow {
  /** 1-based data row index (after skipRows and optional header). */
  rowIndex: number;
  date: ISODateString;
  type: 'expense' | 'income';
  /** Strictly positive integer cents (`> 0`). */
  amountCents: Cents;
  description: string;
  category?: string;
  externalHash: string;
  rawCells: string[];
}

export interface CsvRowError {
  rowIndex: number;
  reason: string;
  rawCells: string[];
}

export interface CsvParseResult {
  headers: string[];
  rows: NormalizedCsvRow[];
  errors: CsvRowError[];
  totalDataRows: number;
}

export interface CsvDetectionResult {
  config: CsvProfileConfig;
  headers: string[];
  previewRows: string[][];
}

export const CSV_BUILTIN_PRESETS: readonly CsvBuiltInPreset[] = [
  {
    id: 'preset-eu-semicolon',
    name: 'Generic EU (Semicolon, DD/MM/YYYY)',
    description: 'Semicolon-delimited with comma decimals and a single signed amount column.',
    config: {
      delimiter: ';',
      hasHeader: true,
      skipRows: 0,
      dateColumn: 0,
      dateFormat: 'DD/MM/YYYY',
      descriptionColumn: 1,
      amountMode: 'signed',
      amountColumn: 2,
      decimalSeparator: ',',
    },
  },
  {
    id: 'preset-iso-comma',
    name: 'Generic ISO (Comma, YYYY-MM-DD)',
    description: 'Comma-delimited with dot decimals and a single signed amount column.',
    config: {
      delimiter: ',',
      hasHeader: true,
      skipRows: 0,
      dateColumn: 0,
      dateFormat: 'YYYY-MM-DD',
      descriptionColumn: 1,
      amountMode: 'signed',
      amountColumn: 2,
      decimalSeparator: '.',
    },
  },
  {
    id: 'preset-eu-split',
    name: 'EU Split Debit/Credit (Semicolon)',
    description: 'Semicolon-delimited with separate Debit and Credit columns.',
    config: {
      delimiter: ';',
      hasHeader: true,
      skipRows: 0,
      dateColumn: 0,
      dateFormat: 'DD-MM-YYYY',
      descriptionColumn: 1,
      amountMode: 'split',
      debitColumn: 2,
      creditColumn: 3,
      decimalSeparator: ',',
    },
  },
];

export function stripUtf8Bom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/**
 * RFC-4180 compliant CSV parser supporting `,`, `;`, and `\t` delimiters,
 * quoted fields with embedded delimiters/newlines, and escaped `""` quotes.
 */
export function parseCsvMatrix(
  rawText: string,
  delimiter: CsvDelimiter,
): string[][] {
  const text = stripUtf8Bom(rawText);
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentCell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"' && currentCell.length === 0) {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(currentCell.trim());
      currentCell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') {
        i += 1;
      }
      currentRow.push(currentCell.trim());
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
    } else if (ch === '\n') {
      currentRow.push(currentCell.trim());
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    rows.push(currentRow);
  }

  // Drop completely empty lines
  return rows.filter((row) => row.some((cell) => cell.length > 0));
}

/**
 * Detects the most likely CSV delimiter (`,`, `;`, or `\t`) by measuring
 * column count consistency across sample lines.
 */
export function detectCsvDelimiter(rawText: string): CsvDelimiter {
  const text = stripUtf8Bom(rawText);
  const candidates: CsvDelimiter[] = [';', ',', '\t'];
  let bestDelimiter: CsvDelimiter = ',';
  let bestScore = -1;

  for (const delim of candidates) {
    const sample = parseCsvMatrix(text, delim).slice(0, 15);
    if (sample.length === 0) continue;

    const counts = sample.map((row) => row.length).filter((len) => len > 1);
    if (counts.length === 0) continue;

    // Frequency of the mode column count rewards consistent tabular structure
    const freq = new Map<number, number>();
    let modeCount = 0;
    let modeCols = 0;
    for (const len of counts) {
      const next = (freq.get(len) ?? 0) + 1;
      freq.set(len, next);
      if (next > modeCount || (next === modeCount && len > modeCols)) {
        modeCount = next;
        modeCols = len;
      }
    }

    const score = modeCount * 10 + Math.min(modeCols, 10);
    if (score > bestScore) {
      bestScore = score;
      bestDelimiter = delim;
    }
  }

  return bestDelimiter;
}

/**
 * Parses a CSV date cell into a validated ISO civil date (`YYYY-MM-DD`).
 * Tolerates trailing time components (e.g., `2026-12-24 14:30:00` or `2026-12-24T14:30:00Z`).
 */
export function parseCsvDate(
  raw: string,
  format: CsvDateFormat,
): ISODateString | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Strip trailing time part if present
  const dateToken = trimmed.split(/[ T]/)[0];

  let year: number;
  let month: number;
  let day: number;

  if (format === 'YYYY-MM-DD') {
    const match = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(dateToken);
    if (!match) return null;
    year = Number(match[1]);
    month = Number(match[2]);
    day = Number(match[3]);
  } else if (format === 'DD/MM/YYYY') {
    const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(dateToken);
    if (!match) return null;
    day = Number(match[1]);
    month = Number(match[2]);
    year = Number(match[3]);
  } else if (format === 'DD-MM-YYYY') {
    const match = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(dateToken);
    if (!match) return null;
    day = Number(match[1]);
    month = Number(match[2]);
    year = Number(match[3]);
  } else {
    // MM/DD/YYYY
    const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(dateToken);
    if (!match) return null;
    month = Number(match[1]);
    day = Number(match[2]);
    year = Number(match[3]);
  }

  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const iso = formatDatePartsISO(year, month, day);
  return isValidISODate(iso) ? iso : null;
}

function isValidThousandGrouped(intStr: string, sep: string): boolean {
  const groups = intStr.split(sep);
  if (groups.length < 2) return false;
  if (!/^\d{1,3}$/.test(groups[0])) return false;
  for (let i = 1; i < groups.length; i += 1) {
    if (!/^\d{3}$/.test(groups[i])) return false;
  }
  return true;
}

/**
 * Parses a CSV monetary cell into exact signed integer cents using the configured
 * decimal separator (`.` or `,`), stripping currency symbols, spaces, and accounting parentheses.
 */
export function parseCsvAmountCents(
  raw: string,
  decimalSeparator: CsvDecimalSeparator,
): Cents | null {
  let cleaned = raw
    .trim()
    .replace(/[\u00A0\s]+/g, '')
    .replace(/(?:EUR|USD|GBP|[€$£])/gi, '');

  if (cleaned.length === 0) {
    return null;
  }

  let isNegative = false;
  // Accounting negative notation: (123,45)
  if (cleaned.startsWith('(') && cleaned.endsWith(')')) {
    isNegative = true;
    cleaned = cleaned.slice(1, -1);
  }

  if (cleaned.startsWith('-')) {
    isNegative = !isNegative;
    cleaned = cleaned.slice(1);
  } else if (cleaned.startsWith('+')) {
    cleaned = cleaned.slice(1);
  } else if (cleaned.endsWith('-')) {
    isNegative = !isNegative;
    cleaned = cleaned.slice(0, -1);
  }

  if (cleaned.length === 0) {
    return null;
  }

  const thousandSeparator: CsvDecimalSeparator = decimalSeparator === ',' ? '.' : ',';

  let integerPart = cleaned;
  let fractionPart = '';

  const decIndex = cleaned.lastIndexOf(decimalSeparator);
  if (decIndex !== -1) {
    // Ensure decimal separator only appears once
    if (cleaned.indexOf(decimalSeparator) !== decIndex) {
      return null;
    }
    integerPart = cleaned.slice(0, decIndex);
    fractionPart = cleaned.slice(decIndex + 1);
  }

  if (integerPart.includes(thousandSeparator)) {
    if (!isValidThousandGrouped(integerPart, thousandSeparator)) {
      return null;
    }
    integerPart = integerPart.split(thousandSeparator).join('');
  }

  if (integerPart === '') {
    integerPart = '0';
  }

  if (!/^\d+$/.test(integerPart)) {
    return null;
  }

  if (fractionPart.length > 2 || !/^\d*$/.test(fractionPart)) {
    return null;
  }

  const normalizedFraction = fractionPart.padEnd(2, '0');
  const whole = Number(integerPart);
  const frac = Number(normalizedFraction);

  if (
    !Number.isSafeInteger(whole) ||
    whole > Math.floor((Number.MAX_SAFE_INTEGER - 99) / 100)
  ) {
    return null;
  }

  const absCents = whole * 100 + frac;
  if (absCents === 0) {
    return 0;
  }

  return isNegative ? -absCents : absCents;
}

function fnv1a32Hex(input: string, seed: number): string {
  let hash = seed >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/**
 * Computes a deterministic fingerprint for a normalized CSV transaction row.
 * Normalizes description whitespace/case while incorporating `sameDayOccurrenceIndex`
 * so two genuinely identical purchases on the same day receive distinct hashes.
 */
export function computeExternalRowHash(
  date: ISODateString,
  type: 'expense' | 'income',
  amountCents: Cents,
  description: string,
  sameDayOccurrenceIndex = 0,
): string {
  const normalizedDesc = description.trim().toLowerCase().replace(/\s+/g, ' ');
  const canonical = `${date}|${type}|${amountCents}|${normalizedDesc}|${sameDayOccurrenceIndex}`;
  const laneA = fnv1a32Hex(canonical, 0x811c9dc5);
  const laneB = fnv1a32Hex(`bsharp:${canonical}`, 0x9e3779b9);
  return `csv-${laneA}${laneB}`;
}

/**
 * Parses and normalizes a bank statement CSV using the provided column mapping config.
 */
export function parseBankStatementCsv(
  rawText: string,
  config: CsvProfileConfig,
): CsvParseResult {
  const matrix = parseCsvMatrix(rawText, config.delimiter);
  const afterSkip = matrix.slice(Math.max(0, config.skipRows));

  if (afterSkip.length === 0) {
    return { headers: [], rows: [], errors: [], totalDataRows: 0 };
  }

  const headers = config.hasHeader
    ? afterSkip[0]
    : afterSkip[0].map((_, idx) => `Column ${idx + 1}`);
  const dataRows = config.hasHeader ? afterSkip.slice(1) : afterSkip;

  const rows: NormalizedCsvRow[] = [];
  const errors: CsvRowError[] = [];
  const occurrenceCounters = new Map<string, number>();

  for (let i = 0; i < dataRows.length; i += 1) {
    const rawCells = dataRows[i];
    const rowIndex = i + 1;

    const rawDate = rawCells[config.dateColumn] ?? '';
    const parsedDate = parseCsvDate(rawDate, config.dateFormat);
    if (!parsedDate) {
      errors.push({
        rowIndex,
        reason: `Invalid date "${rawDate}" for format ${config.dateFormat}.`,
        rawCells,
      });
      continue;
    }

    const rawDescription = (rawCells[config.descriptionColumn] ?? '').trim();
    const description = rawDescription || 'Imported transaction';

    const rawCategory =
      config.categoryColumn !== undefined
        ? (rawCells[config.categoryColumn] ?? '').trim() || undefined
        : undefined;

    let type: 'expense' | 'income';
    let amountCents: Cents;

    if (config.amountMode === 'signed') {
      const col = config.amountColumn ?? -1;
      const rawAmount = rawCells[col] ?? '';
      const parsedSigned = parseCsvAmountCents(rawAmount, config.decimalSeparator);
      if (parsedSigned === null || parsedSigned === 0) {
        errors.push({
          rowIndex,
          reason:
            parsedSigned === 0
              ? 'Zero-amount row skipped.'
              : `Invalid amount "${rawAmount}".`,
          rawCells,
        });
        continue;
      }
      type = parsedSigned < 0 ? 'expense' : 'income';
      amountCents = Math.abs(parsedSigned);
    } else {
      const debitRaw = (rawCells[config.debitColumn ?? -1] ?? '').trim();
      const creditRaw = (rawCells[config.creditColumn ?? -1] ?? '').trim();

      const debitParsed = debitRaw
        ? parseCsvAmountCents(debitRaw, config.decimalSeparator)
        : 0;
      const creditParsed = creditRaw
        ? parseCsvAmountCents(creditRaw, config.decimalSeparator)
        : 0;

      if (debitParsed === null || creditParsed === null) {
        errors.push({
          rowIndex,
          reason: `Invalid debit/credit values ("${debitRaw}" / "${creditRaw}").`,
          rawCells,
        });
        continue;
      }

      const debitAbs = Math.abs(debitParsed);
      const creditAbs = Math.abs(creditParsed);

      if (debitAbs > 0 && creditAbs === 0) {
        type = 'expense';
        amountCents = debitAbs;
      } else if (creditAbs > 0 && debitAbs === 0) {
        type = 'income';
        amountCents = creditAbs;
      } else if (debitAbs === 0 && creditAbs === 0) {
        errors.push({
          rowIndex,
          reason: 'Zero-amount row skipped.',
          rawCells,
        });
        continue;
      } else {
        const net = creditAbs - debitAbs;
        if (net === 0) {
          errors.push({
            rowIndex,
            reason: 'Net zero debit/credit row skipped.',
            rawCells,
          });
          continue;
        }
        type = net < 0 ? 'expense' : 'income';
        amountCents = Math.abs(net);
      }
    }

    const normalizedDescKey = description.toLowerCase().replace(/\s+/g, ' ');
    const baseKey = `${parsedDate}|${type}|${amountCents}|${normalizedDescKey}`;
    const sameDayIndex = occurrenceCounters.get(baseKey) ?? 0;
    occurrenceCounters.set(baseKey, sameDayIndex + 1);

    const externalHash = computeExternalRowHash(
      parsedDate,
      type,
      amountCents,
      description,
      sameDayIndex,
    );

    rows.push({
      rowIndex,
      date: parsedDate,
      type,
      amountCents,
      description,
      category: rawCategory,
      externalHash,
      rawCells,
    });
  }

  return {
    headers,
    rows,
    errors,
    totalDataRows: dataRows.length,
  };
}

const DATE_FORMATS: readonly CsvDateFormat[] = [
  'YYYY-MM-DD',
  'DD/MM/YYYY',
  'DD-MM-YYYY',
  'MM/DD/YYYY',
];

function detectDateFormatFromValues(values: string[]): CsvDateFormat | null {
  let bestFormat: CsvDateFormat | null = null;
  let bestHits = 0;

  for (const fmt of DATE_FORMATS) {
    let hits = 0;
    for (const v of values) {
      if (parseCsvDate(v, fmt) !== null) {
        hits += 1;
      }
    }
    if (hits > bestHits) {
      bestHits = hits;
      bestFormat = fmt;
    }
  }

  return bestHits > 0 ? bestFormat : null;
}

function detectDecimalSeparatorFromValues(values: string[]): CsvDecimalSeparator {
  let commaDecimals = 0;
  let dotDecimals = 0;

  for (const v of values) {
    const cleaned = v.trim();
    if (/,\d{1,2}\)?$/.test(cleaned)) commaDecimals += 1;
    if (/\.\d{1,2}\)?$/.test(cleaned)) dotDecimals += 1;
  }

  return commaDecimals > dotDecimals ? ',' : '.';
}

function findHeaderIndex(headers: string[], patterns: readonly RegExp[]): number {
  for (let i = 0; i < headers.length; i += 1) {
    const normalized = headers[i].toLowerCase().trim();
    if (patterns.some((p) => p.test(normalized))) {
      return i;
    }
  }
  return -1;
}

/**
 * Heuristically detects a starting `CsvProfileConfig` from a raw CSV string,
 * including delimiter, leading metadata skipRows, header detection, column mapping,
 * date format, and decimal separator.
 */
export function detectCsvProfileConfig(rawText: string): CsvDetectionResult {
  const delimiter = detectCsvDelimiter(rawText);
  const matrix = parseCsvMatrix(rawText, delimiter);

  if (matrix.length === 0) {
    return {
      config: { ...CSV_BUILTIN_PRESETS[0].config, delimiter },
      headers: [],
      previewRows: [],
    };
  }

  // Find the dominant column count to skip leading bank metadata lines
  const colFreq = new Map<number, number>();
  for (const row of matrix.slice(0, 20)) {
    if (row.length >= 2) {
      colFreq.set(row.length, (colFreq.get(row.length) ?? 0) + 1);
    }
  }
  let targetCols = matrix[0].length;
  let bestFreq = 0;
  for (const [cols, count] of colFreq.entries()) {
    if (count > bestFreq || (count === bestFreq && cols > targetCols)) {
      bestFreq = count;
      targetCols = cols;
    }
  }

  let skipRows = 0;
  while (skipRows < matrix.length && matrix[skipRows].length < targetCols) {
    skipRows += 1;
  }

  const table = matrix.slice(skipRows);
  const firstRow = table[0] ?? [];
  const sampleRows = table.slice(1, 11);

  // Determine whether first row looks like a header (no parseable dates or amounts)
  const firstRowHasDate = firstRow.some((cell) =>
    DATE_FORMATS.some((fmt) => parseCsvDate(cell, fmt) !== null),
  );
  const hasHeader = table.length > 1 && !firstRowHasDate;

  const headers = hasHeader
    ? firstRow
    : firstRow.map((_, idx) => `Column ${idx + 1}`);
  const dataSample = hasHeader ? sampleRows : table.slice(0, 10);

  // Column detection via header names first
  let dateColumn = hasHeader
    ? findHeaderIndex(headers, [/^date$/, /data/, /booking/, /value\s*date/, /posted/])
    : -1;
  let descriptionColumn = hasHeader
    ? findHeaderIndex(headers, [/desc/, /descri/, /merchant/, /payee/, /movimento/, /name/, /details/, /memo/])
    : -1;
  const debitColumn = hasHeader
    ? findHeaderIndex(headers, [/debit/, /débito/, /debito/, /outflow/, /withdrawal/, /saída/])
    : -1;
  const creditColumn = hasHeader
    ? findHeaderIndex(headers, [/credit/, /crédito/, /credito/, /inflow/, /deposit/, /entrada/])
    : -1;
  let amountColumn = hasHeader
    ? findHeaderIndex(headers, [/amount/, /montante/, /valor/, /value/, /import/, /total/])
    : -1;
  const categoryIndex = hasHeader
    ? findHeaderIndex(headers, [/categ/])
    : -1;

  // Fallback: detect date column from data values
  let dateFormat: CsvDateFormat = delimiter === ';' ? 'DD/MM/YYYY' : 'YYYY-MM-DD';
  if (dateColumn === -1) {
    for (let col = 0; col < headers.length; col += 1) {
      const colValues = dataSample.map((r) => r[col] ?? '');
      const detected = detectDateFormatFromValues(colValues);
      if (detected) {
        dateColumn = col;
        dateFormat = detected;
        break;
      }
    }
  } else {
    const colValues = dataSample.map((r) => r[dateColumn] ?? '');
    dateFormat = detectDateFormatFromValues(colValues) ?? dateFormat;
  }

  if (dateColumn === -1) {
    dateColumn = 0;
  }

  // Detect amount mode & decimal separator
  let amountMode: CsvAmountMode = 'signed';
  let amountValuesForDecimal: string[];

  if (debitColumn !== -1 && creditColumn !== -1) {
    amountMode = 'split';
    amountValuesForDecimal = dataSample.flatMap((r) => [
      r[debitColumn] ?? '',
      r[creditColumn] ?? '',
    ]);
  } else {
    if (amountColumn === -1) {
      // Find first numeric-looking column that isn't dateColumn
      for (let col = headers.length - 1; col >= 0; col -= 1) {
        if (col === dateColumn) continue;
        const colValues = dataSample.map((r) => r[col] ?? '').filter(Boolean);
        const numericHits = colValues.filter(
          (v) =>
            parseCsvAmountCents(v, ',') !== null ||
            parseCsvAmountCents(v, '.') !== null,
        ).length;
        if (colValues.length > 0 && numericHits >= Math.ceil(colValues.length / 2)) {
          amountColumn = col;
          break;
        }
      }
    }
    if (amountColumn === -1) {
      amountColumn = Math.min(2, Math.max(0, headers.length - 1));
    }
    amountValuesForDecimal = dataSample.map((r) => r[amountColumn] ?? '');
  }

  const decimalSeparator =
    amountValuesForDecimal.length > 0
      ? detectDecimalSeparatorFromValues(amountValuesForDecimal)
      : delimiter === ';'
        ? ','
        : '.';

  if (descriptionColumn === -1) {
    const excluded = new Set<number>([dateColumn, amountColumn, debitColumn, creditColumn]);
    for (let col = 0; col < headers.length; col += 1) {
      if (!excluded.has(col)) {
        descriptionColumn = col;
        break;
      }
    }
    if (descriptionColumn === -1) {
      descriptionColumn = Math.min(1, Math.max(0, headers.length - 1));
    }
  }

  const config: CsvProfileConfig = {
    delimiter,
    hasHeader,
    skipRows,
    dateColumn,
    dateFormat,
    descriptionColumn,
    amountMode,
    ...(amountMode === 'signed'
      ? { amountColumn }
      : { debitColumn, creditColumn }),
    decimalSeparator,
    ...(categoryIndex !== -1 ? { categoryColumn: categoryIndex } : {}),
  };

  return {
    config,
    headers,
    previewRows: dataSample.slice(0, 5),
  };
}
