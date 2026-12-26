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

function isHtmlBuffer(buffer: ArrayBuffer): boolean {
  const head = new TextDecoder('utf-8', { fatal: false })
    .decode(buffer.slice(0, 512))
    .trimStart()
    .toLowerCase();
  return (
    head.startsWith('<html') ||
    head.startsWith('<!doctype html') ||
    head.startsWith('<table') ||
    head.includes('<table')
  );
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
      const cells = Array.from(tr.querySelectorAll('th, td')).map((cell) =>
        (cell.textContent ?? '').replace(/\s+/g, ' ').trim(),
      );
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

/**
 * Reads a bank statement file (`.csv`, `.txt`, `.xls`, or `.xlsx`) locally in the browser
 * and returns normalized CSV text ready for `detectCsvProfileConfig` / `parseBankStatementCsv`.
 *
 * The `xlsx` parser is dynamically imported only when an Excel file is selected,
 * keeping the main PWA bundle lightweight.
 */
export async function readStatementFileToCsvText(
  file: File,
): Promise<ReadStatementFileResult> {
  if (!isExcelStatementFile(file)) {
    const csvText = await file.text();
    return {
      csvText,
      fileName: file.name,
      kind: 'csv',
    };
  }

  const buffer = await file.arrayBuffer();

  // Fast path: HTML-table `.xls` files exported by many European/Portuguese banks
  if (isHtmlBuffer(buffer)) {
    const html = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
    const htmlMatrix = parseHtmlTableMatrix(html);
    if (htmlMatrix && htmlMatrix.length > 0) {
      const normalized = htmlMatrix
        .map(normalizeRowCells)
        .filter((row) => row.length > 0);
      return {
        csvText: serializeMatrixToCsv(normalized, ';'),
        fileName: file.name,
        kind: 'excel',
        sheetName: 'HTML Table',
      };
    }
  }

  const XLSX = await import('xlsx');
  const workbook = XLSX.read(buffer, {
    type: 'array',
    cellDates: true,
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

  const stringMatrix: string[][] = rows
    .map((row) =>
      Array.isArray(row)
        ? normalizeRowCells(row.map((cell) => formatCellValue(cell)))
        : [],
    )
    .filter((row) => row.length > 0);

  return {
    csvText: serializeMatrixToCsv(stringMatrix, ';'),
    fileName: file.name,
    kind: 'excel',
    sheetName: selectedSheetName,
  };
}
