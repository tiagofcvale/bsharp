import type {
  CsvAmountMode,
  CsvDateFormat,
  CsvDecimalSeparator,
} from '@/domain/models';
import {
  parseCsvAmountCents,
  parseCsvDate,
} from './csvParser';

export type StatementRowRole =
  | 'metadata'
  | 'header'
  | 'transaction'
  | 'summary'
  | 'empty';

export interface ClassifiedStatementRow {
  matrixIndex: number;
  role: StatementRowRole;
  cells: string[];
  reason: string;
}

export interface RowClassificationSummary {
  metadata: number;
  headerIndex: number | null;
  transactions: number;
  summary: number;
  rows: ClassifiedStatementRow[];
}

export interface ColumnClassificationResult {
  dateColumn: number;
  dateFormat: CsvDateFormat;
  descriptionColumn: number;
  amountMode: CsvAmountMode;
  amountColumn?: number;
  debitColumn?: number;
  creditColumn?: number;
  balanceColumn?: number;
  categoryColumn?: number;
  decimalSeparator: CsvDecimalSeparator;
}

export interface CategorySuggestion {
  category: 'Groceries' | 'Dining' | 'Transit' | 'Bills' | 'Health' | 'Income';
  confidence: 'high' | 'medium';
}

const DATE_FORMATS: readonly CsvDateFormat[] = [
  'YYYY-MM-DD',
  'DD/MM/YYYY',
  'DD-MM-YYYY',
  'MM/DD/YYYY',
];

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const HEADER_KEYWORDS: readonly RegExp[] = [
  /\bdata\b/,
  /\bdate\b/,
  /\bmovimento\b/,
  /\bdescri/,
  /\bdesc\b/,
  /\bmerchant\b/,
  /\bpayee\b/,
  /\bvalor\b/,
  /\bmontante\b/,
  /\bamount\b/,
  /\bdebito\b/,
  /\bdebit\b/,
  /\bcredito\b/,
  /\bcredit\b/,
  /\bsaldo\b/,
  /\bbalance\b/,
  /\bcateg/,
];

const SUMMARY_KEYWORDS: readonly RegExp[] = [
  /\bsaldo inicial\b/,
  /\bsaldo final\b/,
  /\bsaldo contabilistico\b/,
  /\bsaldo disponivel\b/,
  /\btotal\b/,
  /\btotais\b/,
  /\bsubtotal\b/,
  /\bopening balance\b/,
  /\bclosing balance\b/,
  /\bending balance\b/,
];

function isAnyValidDate(cell: string): boolean {
  return DATE_FORMATS.some((fmt) => parseCsvDate(cell, fmt) !== null);
}

function isAnyValidAmount(cell: string): boolean {
  const trimmed = cell.trim();
  if (!trimmed) return false;
  return (
    parseCsvAmountCents(trimmed, ',') !== null ||
    parseCsvAmountCents(trimmed, '.') !== null
  );
}

function countHeaderKeywordHits(cells: readonly string[]): number {
  let hits = 0;
  for (const cell of cells) {
    const norm = normalizeText(cell);
    if (!norm) continue;
    if (HEADER_KEYWORDS.some((re) => re.test(norm))) {
      hits += 1;
    }
  }
  return hits;
}

/**
 * Checks whether a row looks like a bank statement summary/footer row
 * (e.g., "Total Débitos", "Saldo Final", "Opening Balance").
 */
export function isSummaryFooterRow(cells: readonly string[]): boolean {
  const joined = normalizeText(cells.join(' '));
  if (!joined) return false;
  if (SUMMARY_KEYWORDS.some((re) => re.test(joined))) {
    // Summary rows rarely carry a normal booking date; even if they carry an "as of" date,
    // explicit Total / Opening / Closing Balance labels are never individual transactions.
    return true;
  }
  return false;
}

/**
 * Classifies every row in a parsed CSV/Excel matrix into:
 * `metadata`, `header`, `transaction`, `summary`, or `empty`.
 */
export function classifyStatementRows(
  matrix: readonly (readonly string[])[],
): RowClassificationSummary {
  if (matrix.length === 0) {
    return {
      metadata: 0,
      headerIndex: null,
      transactions: 0,
      summary: 0,
      rows: [],
    };
  }

  // Step 1: Identify header row within the first 25 rows
  let headerIndex: number | null = null;
  let bestHeaderScore = 0;
  const searchLimit = Math.min(matrix.length, 25);

  for (let i = 0; i < searchLimit; i += 1) {
    const row = matrix[i];
    if (row.length < 2) continue;
    const hasDateValue = row.some((cell) => isAnyValidDate(cell));
    if (hasDateValue) continue;

    const hits = countHeaderKeywordHits(row);
    if (hits >= 2 && hits > bestHeaderScore) {
      bestHeaderScore = hits;
      headerIndex = i;
    }
  }

  // Step 2: Classify each row relative to header & transaction signals
  const rows: ClassifiedStatementRow[] = [];
  let seenFirstTransaction = false;

  for (let i = 0; i < matrix.length; i += 1) {
    const cells = [...matrix[i]];
    const nonEmpty = cells.filter((c) => c.trim().length > 0);

    if (nonEmpty.length === 0) {
      rows.push({ matrixIndex: i, role: 'empty', cells, reason: 'Blank row' });
      continue;
    }

    if (headerIndex !== null && i === headerIndex) {
      rows.push({
        matrixIndex: i,
        role: 'header',
        cells,
        reason: 'Column header row',
      });
      continue;
    }

    if (headerIndex !== null && i < headerIndex) {
      rows.push({
        matrixIndex: i,
        role: 'metadata',
        cells,
        reason: 'Bank/account header metadata',
      });
      continue;
    }

    if (isSummaryFooterRow(cells)) {
      rows.push({
        matrixIndex: i,
        role: 'summary',
        cells,
        reason: 'Summary or balance total row',
      });
      continue;
    }

    const hasDate = cells.some((c) => isAnyValidDate(c));
    const hasAmount = cells.some((c) => isAnyValidAmount(c));

    if (hasDate && hasAmount) {
      seenFirstTransaction = true;
      rows.push({
        matrixIndex: i,
        role: 'transaction',
        cells,
        reason: 'Contains date and monetary value',
      });
      continue;
    }

    if (!seenFirstTransaction) {
      rows.push({
        matrixIndex: i,
        role: 'metadata',
        cells,
        reason: 'Leading non-transaction metadata',
      });
    } else {
      rows.push({
        matrixIndex: i,
        role: 'summary',
        cells,
        reason: 'Trailing note or footer row',
      });
    }
  }

  let metadata = 0;
  let transactions = 0;
  let summary = 0;
  for (const r of rows) {
    if (r.role === 'metadata') metadata += 1;
    else if (r.role === 'transaction') transactions += 1;
    else if (r.role === 'summary') summary += 1;
  }

  return {
    metadata,
    headerIndex,
    transactions,
    summary,
    rows,
  };
}

function detectDateFormat(values: readonly string[]): CsvDateFormat | null {
  let bestFormat: CsvDateFormat | null = null;
  let bestHits = 0;
  for (const fmt of DATE_FORMATS) {
    let hits = 0;
    for (const v of values) {
      if (parseCsvDate(v, fmt) !== null) hits += 1;
    }
    if (hits > bestHits) {
      bestHits = hits;
      bestFormat = fmt;
    }
  }
  return bestHits > 0 ? bestFormat : null;
}

function detectDecimalSeparator(values: readonly string[]): CsvDecimalSeparator {
  let commaCount = 0;
  let dotCount = 0;
  for (const v of values) {
    const trimmed = v.trim();
    if (/,\d{1,2}\)?$/.test(trimmed)) commaCount += 1;
    if (/\.\d{1,2}\)?$/.test(trimmed)) dotCount += 1;
  }
  return commaCount > dotCount ? ',' : '.';
}

function matchHeader(
  headers: readonly string[],
  patterns: readonly RegExp[],
  exclude?: ReadonlySet<number>,
): number {
  for (let i = 0; i < headers.length; i += 1) {
    if (exclude?.has(i)) continue;
    const norm = normalizeText(headers[i]);
    if (patterns.some((re) => re.test(norm))) {
      return i;
    }
  }
  return -1;
}

/**
 * Classifies columns (booking date, description, signed amount or split debit/credit,
 * running balance exclusion, and optional category) using both header semantics
 * and transaction-row value distributions.
 */
export function classifyStatementColumns(
  headers: readonly string[],
  transactionRows: readonly (readonly string[])[],
  fallbackDelimiter: ',' | ';' | '\t',
): ColumnClassificationResult {
  const colCount = Math.max(
    headers.length,
    ...transactionRows.slice(0, 15).map((r) => r.length),
    0,
  );
  const sample = transactionRows.slice(0, 20);

  // 1. Identify running balance ("Saldo" / "Balance") column first so it is never confused with Amount
  const balanceIdx = matchHeader(headers, [
    /\bsaldo\b/,
    /\bbalance\b/,
    /\bdisponivel\b/,
    /\bcontabilistico\b/,
  ]);
  const balanceColumn = balanceIdx !== -1 ? balanceIdx : undefined;

  // 2. Identify booking date column (preferring "Data Mov." / "Booking Date" over "Data Valor")
  let dateColumn = matchHeader(headers, [
    /\bdata\s*mov/,
    /\bbooking\s*date\b/,
    /\btransaction\s*date\b/,
    /\bposted\b/,
  ]);
  if (dateColumn === -1) {
    dateColumn = matchHeader(headers, [/^data$/, /^date$/, /\bdata\b/, /\bdate\b/]);
  }

  let dateFormat: CsvDateFormat =
    fallbackDelimiter === ';' ? 'DD/MM/YYYY' : 'YYYY-MM-DD';

  if (dateColumn === -1) {
    for (let col = 0; col < colCount; col += 1) {
      const vals = sample.map((r) => r[col] ?? '');
      const fmt = detectDateFormat(vals);
      if (fmt) {
        dateColumn = col;
        dateFormat = fmt;
        break;
      }
    }
  } else {
    const vals = sample.map((r) => r[dateColumn] ?? '');
    dateFormat = detectDateFormat(vals) ?? dateFormat;
  }
  if (dateColumn === -1) dateColumn = 0;

  // 3. Identify Debit / Credit (split) vs. Signed Amount column
  // Exclude ALL date columns (e.g., "Data Mov." AND "Data Valor" / "Value Date") and balanceColumn!
  const excludedForAmount = new Set<number>([dateColumn]);
  if (balanceColumn !== undefined) excludedForAmount.add(balanceColumn);
  for (let col = 0; col < colCount; col += 1) {
    const headerNorm = normalizeText(headers[col] ?? '');
    if (/\bdata\b|\bdate\b/.test(headerNorm)) {
      excludedForAmount.add(col);
      continue;
    }
    const vals = sample.map((r) => r[col] ?? '').filter(Boolean);
    if (vals.length > 0 && vals.filter((v) => isAnyValidDate(v)).length >= Math.ceil(vals.length / 2)) {
      excludedForAmount.add(col);
    }
  }

  const debitIdx = matchHeader(
    headers,
    [/\bdebito\b/, /\bdebit\b/, /\boutflow\b/, /\bwithdrawal\b/, /\bsaida\b/],
    excludedForAmount,
  );
  const creditIdx = matchHeader(
    headers,
    [/\bcredito\b/, /\bcredit\b/, /\binflow\b/, /\bdeposit\b/, /\bentrada\b/],
    excludedForAmount,
  );

  let amountMode: CsvAmountMode = 'signed';
  let amountColumn: number | undefined;
  let debitColumn: number | undefined;
  let creditColumn: number | undefined;
  let amountSampleValues: string[];

  if (debitIdx !== -1 && creditIdx !== -1) {
    amountMode = 'split';
    debitColumn = debitIdx;
    creditColumn = creditIdx;
    amountSampleValues = sample.flatMap((r) => [
      r[debitIdx] ?? '',
      r[creditIdx] ?? '',
    ]);
  } else {
    const amountIdx = matchHeader(
      headers,
      [/\bamount\b/, /\bmontante\b/, /\bvalor\b/, /\bvalue\b/, /\bimportancia\b/],
      excludedForAmount,
    );
    if (amountIdx !== -1) {
      amountColumn = amountIdx;
    } else {
      // Score non-date, non-balance numeric columns (preferring columns with signed/varied values)
      let bestCol = -1;
      let bestScore = -1;
      for (let col = 0; col < colCount; col += 1) {
        if (excludedForAmount.has(col)) continue;
        const vals = sample.map((r) => r[col] ?? '').filter(Boolean);
        if (vals.length === 0) continue;
        const numericHits = vals.filter((v) => isAnyValidAmount(v)).length;
        if (numericHits < Math.ceil(vals.length / 2)) continue;
        const hasNegative = vals.some((v) => v.includes('-') || v.startsWith('('));
        const score = numericHits * 10 + (hasNegative ? 20 : 0);
        if (score > bestScore) {
          bestScore = score;
          bestCol = col;
        }
      }
      amountColumn = bestCol !== -1 ? bestCol : Math.min(2, Math.max(0, colCount - 1));
    }
    amountSampleValues = sample.map((r) => r[amountColumn ?? 0] ?? '');
  }

  const decimalSeparator =
    amountSampleValues.length > 0
      ? detectDecimalSeparator(amountSampleValues)
      : fallbackDelimiter === ';'
        ? ','
        : '.';

  // 4. Identify Description column
  const excludedForDesc = new Set<number>([dateColumn]);
  if (balanceColumn !== undefined) excludedForDesc.add(balanceColumn);
  if (amountColumn !== undefined) excludedForDesc.add(amountColumn);
  if (debitColumn !== undefined) excludedForDesc.add(debitColumn);
  if (creditColumn !== undefined) excludedForDesc.add(creditColumn);

  let descriptionColumn = matchHeader(
    headers,
    [
      /\bdescri/,
      /\bmovimento\b/,
      /\bmerchant\b/,
      /\bpayee\b/,
      /\bdetails\b/,
      /\bmemo\b/,
      /\bname\b/,
      /\bdesc\b/,
    ],
    excludedForDesc,
  );

  if (descriptionColumn === -1) {
    // Pick remaining column with highest average non-numeric text length
    let bestCol = -1;
    let bestAvgLen = -1;
    for (let col = 0; col < colCount; col += 1) {
      if (excludedForDesc.has(col)) continue;
      const vals = sample.map((r) => (r[col] ?? '').trim()).filter(Boolean);
      if (vals.length === 0) continue;
      const dateHits = vals.filter((v) => isAnyValidDate(v)).length;
      if (dateHits >= Math.ceil(vals.length / 2)) continue;
      const avgLen =
        vals.reduce((sum, v) => sum + v.length, 0) / vals.length;
      if (avgLen > bestAvgLen) {
        bestAvgLen = avgLen;
        bestCol = col;
      }
    }
    descriptionColumn =
      bestCol !== -1 ? bestCol : Math.min(1, Math.max(0, colCount - 1));
  }

  // 5. Optional Category column
  const catIdx = matchHeader(headers, [/\bcateg/], excludedForDesc);
  const categoryColumn = catIdx !== -1 ? catIdx : undefined;

  return {
    dateColumn,
    dateFormat,
    descriptionColumn,
    amountMode,
    ...(amountMode === 'signed'
      ? { amountColumn }
      : { debitColumn, creditColumn }),
    ...(balanceColumn !== undefined ? { balanceColumn } : {}),
    ...(categoryColumn !== undefined ? { categoryColumn } : {}),
    decimalSeparator,
  };
}

const CATEGORY_RULES: ReadonlyArray<{
  category: CategorySuggestion['category'];
  keywords: readonly RegExp[];
}> = [
  {
    category: 'Income',
    keywords: [
      /\bsalario\b/,
      /\bvencimento\b/,
      /\bordenado\b/,
      /\bsalary\b/,
      /\bpayroll\b/,
      /\breembolso\b/,
      /\brefund\b/,
      /\bjuros\b/,
      /\bdividendo/,
    ],
  },
  {
    category: 'Groceries',
    keywords: [
      /\bcontinente\b/,
      /\bpingo doce\b/,
      /\blidl\b/,
      /\baldi\b/,
      /\bmercadona\b/,
      /\bauchan\b/,
      /\bintermarche\b/,
      /\bminipreco\b/,
      /\bfroiz\b/,
      /\bspar\b/,
      /\bsupermercado/,
      /\bhipermercado/,
      /\bmercearia/,
      /\btalho\b/,
      /\bfrutaria\b/,
      /\bgrocer/,
      /\bsupermarket/,
    ],
  },
  {
    category: 'Dining',
    keywords: [
      /\brestaurante/,
      /\bpastelaria/,
      /\bpadaria/,
      /\bcafe\b/,
      /\bmcdonald/,
      /\bburger king/,
      /\bkfc\b/,
      /\bpizz/,
      /\bsushi\b/,
      /\buber eats/,
      /\bglovo\b/,
      /\bbolt food/,
      /\bstarbucks\b/,
      /\btasca\b/,
      /\bdining\b/,
    ],
  },
  {
    category: 'Transit',
    keywords: [
      /\buber\b/,
      /\bbolt\b/,
      /\bcp\b/,
      /\bcomboios\b/,
      /\bmetro\b/,
      /\bcarris\b/,
      /\bstcp\b/,
      /\bnavegante\b/,
      /\bvia verde\b/,
      /\bbrisa\b/,
      /\bgalp\b/,
      /\brepsol\b/,
      /\bbp\b/,
      /\bcepsa\b/,
      /\bprio\b/,
      /\bcombustivel\b/,
      /\bestacionamento\b/,
      /\bemel\b/,
      /\bparking\b/,
      /\bfuel\b/,
    ],
  },
  {
    category: 'Bills',
    keywords: [
      /\bedp\b/,
      /\bendesa\b/,
      /\biberdrola\b/,
      /\bepal\b/,
      /\baguas\b/,
      /\bvodafone\b/,
      /\bnos\b/,
      /\bmeo\b/,
      /\bnowo\b/,
      /\bdigi\b/,
      /\brenda\b/,
      /\brent\b/,
      /\bcondominio\b/,
      /\bseguro/,
      /\bfidelidade\b/,
      /\ballianz\b/,
      /\bnetflix\b/,
      /\bspotify\b/,
      /\bginasio\b/,
      /\bgym\b/,
      /\bfitness\b/,
    ],
  },
  {
    category: 'Health',
    keywords: [
      /\bfarmacia/,
      /\bpharmacy/,
      /\bwells\b/,
      /\bcuf\b/,
      /\blusiadas\b/,
      /\bhospital\b/,
      /\bclinica\b/,
      /\bdentista\b/,
      /\bmedico\b/,
      /\bsaude\b/,
      /\botica\b/,
    ],
  },
];

/**
 * Lightweight local merchant/transaction categorizer.
 * Maps normalized bank statement descriptions to B# categories in <1ms offline.
 */
export function suggestTransactionCategory(
  description: string,
  type: 'expense' | 'income',
): CategorySuggestion | undefined {
  const norm = normalizeText(description);
  if (!norm) return undefined;

  for (const rule of CATEGORY_RULES) {
    if (rule.category === 'Income' && type !== 'income') {
      continue;
    }
    if (rule.keywords.some((re) => re.test(norm))) {
      return {
        category: rule.category,
        confidence: 'high',
      };
    }
  }

  if (type === 'income') {
    return { category: 'Income', confidence: 'medium' };
  }

  return undefined;
}
