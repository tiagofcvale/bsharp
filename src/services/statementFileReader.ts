import { formatDatePartsISO } from '@/domain/dates';

export type StatementFileKind = 'csv' | 'excel';

export interface ReadStatementFileResult {
  csvText: string;
  fileName: string;
  kind: StatementFileKind;
  sheetName?: string;
}

const EXCEL_EXTENSIONS = ['.xls', '.xlsx', '.xlsm', '.xlsb'];
const EXCEL_MIMES = new Set([
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel.sheet.macroenabled.12',
]);

export function isExcelStatementFile(file: Pick<File, 'name' | 'type'>): boolean {
  const lowerName = file.name.toLowerCase();
  if (EXCEL_EXTENSIONS.some((ext) => lowerName.endsWith(ext))) {
    return true;
  }
  return EXCEL_MIMES.has(file.type.toLowerCase());
}

function escapeCsvCell(value: string, delimiter: string): string {
  const needsQuote =
    value.includes(delimiter) ||
    value.includes('"') ||
    value.includes('\n') ||
    value.includes('\r');
  if (!needsQuote) {
    return value;
  }
  return `"${value.replace(/"/g, '""')}"`;
}

export function serializeMatrixToCsv(
  matrix: readonly (readonly string[])[],
  delimiter = ';',
): string {
  return matrix
    .map((row) => row.map((cell) => escapeCsvCell(cell, delimiter)).join(delimiter))
    .join('\n');
}

function formatCellValue(cell: unknown): string {
  if (cell === null || cell === undefined) {
    return '';
  }
  if (cell instanceof Date && !Number.isNaN(cell.getTime())) {
    // SheetJS `cellDates: true` produces UTC-anchored Date objects for Excel serial dates
    return formatDatePartsISO(
      cell.getUTCFullYear(),
      cell.getUTCMonth() + 1,
      cell.getUTCDate(),
    );
  }
  return String(cell).trim();
}

function decodeTextBuffer(buffer: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

function isHtmlBuffer(buffer: ArrayBuffer): boolean {
  const head = decodeTextBuffer(buffer.slice(0, 512))
    .trimStart()
    .toLowerCase();
  return (
    head.startsWith('<html') ||
    head.startsWith('<!doctype html') ||
    head.startsWith('<table') ||
    head.includes('<table')
  );
}

function extractHtmlCellText(cell: Element): string {
  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent ?? '';
      if (text.length > 0) parts.push(text);
      return;
    }
    if (node.nodeType === Node.ELEMENT_NODE) {
      const tag = (node as Element).tagName.toUpperCase();
      const isBreak = tag === 'BR' || tag === 'DIV' || tag === 'P' || tag === 'LI';
      if (isBreak && parts.length > 0) {
        parts.push('\n');
      }
      for (const child of Array.from(node.childNodes)) {
        walk(child);
      }
      if (isBreak) {
        parts.push('\n');
      }
    }
  };
  walk(cell);
  return parts
    .join('')
    .replace(/[ \t\u00A0]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
}

function parseHtmlTableMatrix(html: string): string[][] | null {
  if (typeof DOMParser === 'undefined') {
    return null;
  }
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const tables = Array.from(doc.querySelectorAll('table'));
  if (tables.length === 0) {
    return null;
  }

  // Pick the table with the most rows (bank HTML exports often wrap layout in an outer table or have a small header table)
  let bestRows: string[][] = [];
  for (const table of tables) {
    const trs = Array.from(table.querySelectorAll('tr'));
    const matrix: string[][] = [];
    for (const tr of trs) {
      const cells: string[] = [];
      for (const cell of Array.from(tr.querySelectorAll('th, td'))) {
        cells.push(extractHtmlCellText(cell));
        const span = Number(cell.getAttribute('colspan') ?? '1');
        if (Number.isInteger(span) && span > 1 && span <= 10) {
          for (let s = 1; s < span; s += 1) {
            cells.push('');
          }
        }
      }
      if (cells.some((c) => c.length > 0)) {
        matrix.push(cells);
      }
    }
    if (matrix.length > bestRows.length) {
      bestRows = matrix;
    }
  }

  return bestRows.length > 0 ? bestRows : null;
}

function normalizeRowCells(cells: string[]): string[] {
  const nonEmptyCount = cells.filter((c) => c.length > 0).length;
  // Collapse single-cell metadata/banner rows (e.g. ["Banco Montepio", "", ""])
  // so leading skipRows detection skips them, while preserving empty trailing columns on data rows.
  if (nonEmptyCount <= 1) {
    const firstNonEmpty = cells.find((c) => c.length > 0);
    return firstNonEmpty ? [firstNonEmpty] : [];
  }
  return cells;
}

function isSignedWholeInteger(value: string): boolean {
  return /^[+-]?\d{1,9}$/.test(value.trim());
}

function isCentInteger(value: string): boolean {
  const trimmed = value.trim();
  if (!/^\d{1,2}$/.test(trimmed)) return false;
  const n = Number(trimmed);
  return n >= 0 && n <= 99;
}

function normalizeHeaderToken(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function isMonetaryHeaderLabel(value: string): boolean {
  const norm = normalizeHeaderToken(value);
  return /\b(importancia|valor|montante|amount|saldo|balance|debito|debit|credito|credit)\b/.test(
    norm,
  );
}

/**
 * Detects and merges split whole-euro + cent columns exported by banks like Montepio Net24
 * (e.g. `IMPORTÂNCIA` spanning 2 columns: `-23` | `25` -> `-23,25`, `20` | `0` -> `20,00`, `8` | `4` -> `8,04`).
 */
export function mergeSplitEuroCentColumns(matrix: string[][]): string[][] {
  if (matrix.length < 2) return matrix;

  // Locate header row (row with at least 2 known bank header tokens)
  let headerIdx = -1;
  for (let i = 0; i < Math.min(matrix.length, 25); i += 1) {
    const row = matrix[i];
    const hasMonetary = row.some((c) => isMonetaryHeaderLabel(c));
    const hasDateOrDesc = row.some((c) =>
      /\b(data|date|descri|movimento|description)\b/.test(normalizeHeaderToken(c)),
    );
    if (hasMonetary && hasDateOrDesc) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx === -1) return matrix;

  const headerRow = matrix[headerIdx];
  const dataRows = matrix.slice(headerIdx + 1).filter((r) => r.length >= 4);
  if (dataRows.length === 0) return matrix;

  // Identify column pairs `(col, col + 1)` to merge
  const mergeStartCols: number[] = [];

  // Case A: Merged header cells (`IMPORTÂNCIA`, `""`, `SALDO CONTABILÍSTICO`, `""`)
  for (let col = 0; col < headerRow.length - 1; col += 1) {
    if (!isMonetaryHeaderLabel(headerRow[col])) continue;
    if ((headerRow[col + 1] ?? '').trim() !== '') continue;

    const sample = dataRows.slice(0, 15);
    const matches = sample.filter(
      (r) =>
        isSignedWholeInteger(r[col] ?? '') && isCentInteger(r[col + 1] ?? ''),
    ).length;

    if (matches >= Math.max(1, Math.ceil(sample.length * 0.6))) {
      mergeStartCols.push(col);
      col += 1;
    }
  }

  // Case B: Unpadded header (e.g. 5 header cells, 7 data cells where last 2 monetary headers each map to 2 integer columns)
  if (mergeStartCols.length === 0) {
    const maxDataLen = Math.max(...dataRows.slice(0, 15).map((r) => r.length));
    const extraCols = maxDataLen - headerRow.length;
    if (extraCols > 0) {
      // Find trailing monetary header columns and test if data rows split them into (whole, cents)
      const monetaryHeaderCols: number[] = [];
      for (let c = 0; c < headerRow.length; c += 1) {
        if (isMonetaryHeaderLabel(headerRow[c])) {
          monetaryHeaderCols.push(c);
        }
      }
      if (monetaryHeaderCols.length === extraCols) {
        let offset = 0;
        let allValid = true;
        const candidatePairs: number[] = [];
        const sample = dataRows.slice(0, 15);
        for (const hCol of monetaryHeaderCols) {
          const dataCol = hCol + offset;
          const matches = sample.filter(
            (r) =>
              isSignedWholeInteger(r[dataCol] ?? '') &&
              isCentInteger(r[dataCol + 1] ?? ''),
          ).length;
          if (matches < Math.max(1, Math.ceil(sample.length * 0.6))) {
            allValid = false;
            break;
          }
          candidatePairs.push(dataCol);
          offset += 1;
        }
        if (allValid) {
          mergeStartCols.push(...candidatePairs);
        }
      }
    }
  }

  if (mergeStartCols.length === 0) {
    return matrix;
  }

  const mergeSet = new Set(mergeStartCols);

  return matrix.map((row, rIdx) => {
    if (rIdx < headerIdx) {
      return row;
    }
    if (rIdx === headerIdx) {
      // If header had empty placeholder cells right after monetary headers, drop them
      const out: string[] = [];
      for (let c = 0; c < row.length; c += 1) {
        out.push(row[c]);
        if (mergeSet.has(c) && (row[c + 1] ?? '').trim() === '') {
          c += 1;
        }
      }
      return out;
    }

    const out: string[] = [];
    for (let c = 0; c < row.length; c += 1) {
      if (
        mergeSet.has(c) &&
        isSignedWholeInteger(row[c] ?? '') &&
        isCentInteger(row[c + 1] ?? '')
      ) {
        const wholeStr = (row[c] ?? '').trim();
        const centStr = String(Number((row[c + 1] ?? '').trim())).padStart(2, '0');
        out.push(`${wholeStr},${centStr}`);
        c += 1;
      } else {
        out.push(row[c]);
      }
    }
    return out;
  });
}

function isBinaryExcelBuffer(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 4) return false;
  const bytes = new Uint8Array(buffer.slice(0, 8));
  // ZIP / OOXML (.xlsx, .xlsm, .xlsb): "PK\x03\x04" or "PK\x05\x06"
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    return true;
  }
  // OLE2 Compound Document (BIFF8 .xls): D0 CF 11 E0 A1 B1 1A E1
  if (
    bytes.length >= 8 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0
  ) {
    return true;
  }
  // Legacy BIFF2-4 .xls BOF records
  if (bytes[0] === 0x09 && (bytes[1] === 0x00 || bytes[1] === 0x02 || bytes[1] === 0x04 || bytes[1] === 0x08)) {
    return true;
  }
  return false;
}

function isXmlSpreadsheetBuffer(buffer: ArrayBuffer): boolean {
  const head = decodeTextBuffer(buffer.slice(0, 512))
    .trimStart()
    .toLowerCase();
  return head.startsWith('<?xml') && (head.includes('<workbook') || head.includes('spreadsheet'));
}

/**
 * Reads a bank statement file (`.csv`, `.txt`, `.xls`, or `.xlsx`) locally in the browser
 * and returns normalized CSV text ready for `detectCsvProfileConfig` / `parseBankStatementCsv`.
 *
 * The `xlsx` parser is dynamically imported only when a genuine binary Excel or XML
 * Spreadsheet file is selected—plain-text TSV/CSV files saved with a `.xls` extension
 * (such as Montepio Net24 exports) are decoded directly with UTF-8 / Windows-1252 so
 * European comma decimals (`-23,25`) are never mangled into `-2325` by US-locale parsing.
 */
export async function readStatementFileToCsvText(
  file: File,
): Promise<ReadStatementFileResult> {
  if (!isExcelStatementFile(file)) {
    const csvText =
      typeof file.arrayBuffer === 'function'
        ? decodeTextBuffer(await file.arrayBuffer())
        : await file.text();
    return {
      csvText,
      fileName: file.name,
      kind: 'csv',
    };
  }

  const buffer = await file.arrayBuffer();

  // Path 1: HTML-table `.xls` files exported by many European/Portuguese banks
  if (isHtmlBuffer(buffer)) {
    const html = decodeTextBuffer(buffer);
    const htmlMatrix = parseHtmlTableMatrix(html);
    if (htmlMatrix && htmlMatrix.length > 0) {
      const normalized = mergeSplitEuroCentColumns(
        htmlMatrix.map(normalizeRowCells).filter((row) => row.length > 0),
      );
      return {
        csvText: serializeMatrixToCsv(normalized, ';'),
        fileName: file.name,
        kind: 'excel',
        sheetName: 'HTML Table',
      };
    }
  }

  // Path 2: Plain-text TSV/CSV saved with a `.xls` extension (e.g., Montepio Net24)
  // Decode directly so SheetJS never corrupts European comma decimals ("-23,25" -> -2325).
  if (!isBinaryExcelBuffer(buffer) && !isXmlSpreadsheetBuffer(buffer)) {
    const csvText = decodeTextBuffer(buffer);
    return {
      csvText,
      fileName: file.name,
      kind: 'csv',
    };
  }

  // Path 3: True binary `.xls` / `.xlsx` or SpreadsheetML XML workbook
  const XLSX = await import('xlsx');
  const workbook = XLSX.read(buffer, {
    type: 'array',
    cellDates: true,
    codepage: 1252,
  });

  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new Error('The selected Excel file contains no worksheets.');
  }

  let selectedSheetName = workbook.SheetNames[0];
  let rows: unknown[][] = [];

  for (const name of workbook.SheetNames) {
    const sheet = workbook.Sheets[name];
    if (!sheet) continue;
    const candidate = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
      blankrows: false,
      raw: true,
    });
    if (candidate.length > 0) {
      selectedSheetName = name;
      rows = candidate;
      break;
    }
  }

  if (rows.length === 0) {
    throw new Error('The selected Excel worksheet is empty.');
  }

  const stringMatrix: string[][] = mergeSplitEuroCentColumns(
    rows
      .map((row) =>
        Array.isArray(row)
          ? normalizeRowCells(row.map((cell) => formatCellValue(cell)))
          : [],
      )
      .filter((row) => row.length > 0),
  );

  return {
    csvText: serializeMatrixToCsv(stringMatrix, ';'),
    fileName: file.name,
    kind: 'excel',
    sheetName: selectedSheetName,
  };
}
