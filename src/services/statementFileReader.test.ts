import * as XLSX from 'xlsx';
import { detectCsvProfileConfig, parseBankStatementCsv } from '@/engine/csvParser';
import {
  isExcelStatementFile,
  readStatementFileToCsvText,
} from '@/services/statementFileReader';

describe('services/statementFileReader (.csv / .xls / .xlsx)', () => {
  it('detects Excel vs CSV files by extension and MIME type', () => {
    expect(isExcelStatementFile({ name: 'montepio.xls', type: '' })).toBe(true);
    expect(
      isExcelStatementFile({
        name: 'statement.xlsx',
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
    ).toBe(true);
    expect(isExcelStatementFile({ name: 'statement.csv', type: 'text/csv' })).toBe(false);
  });

  it('reads a binary .xlsx bank statement with metadata rows and Date cells into parseable CSV', async () => {
    const aoa = [
      ['Banco Montepio'],
      ['Conta: PT50 0036 0000 1234'],
      ['Data Mov.', 'Descrição', 'Valor'],
      [new Date(Date.UTC(2026, 11, 23)), 'Continente Modelo', -38.4],
      [new Date(Date.UTC(2026, 11, 24)), 'Transferência Salário', 1650],
    ];
    const sheet = XLSX.utils.aoa_to_sheet(aoa);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheet, 'Movimentos');
    const bytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

    const file = new File([bytes], 'montepio-movimentos.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    Object.defineProperty(file, 'arrayBuffer', {
      value: () => Promise.resolve(bytes),
    });

    const result = await readStatementFileToCsvText(file);
    expect(result.kind).toBe('excel');
    expect(result.sheetName).toBe('Movimentos');

    const detected = detectCsvProfileConfig(result.csvText);
    const parsed = parseBankStatementCsv(result.csvText, detected.config);

    expect(parsed.errors).toHaveLength(0);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]).toMatchObject({
      date: '2026-12-23',
      type: 'expense',
      amountCents: 3840,
      description: 'Continente Modelo',
    });
    expect(parsed.rows[1]).toMatchObject({
      date: '2026-12-24',
      type: 'income',
      amountCents: 165000,
      description: 'Transferência Salário',
    });
  });

  it('reads an HTML-table .xls bank export cleanly', async () => {
    const htmlXls = `
      <html><body>
        <table>
          <tr><td>Data</td><td>Descrição</td><td>Débito</td><td>Crédito</td></tr>
          <tr><td>22/12/2026</td><td>Pingo Doce</td><td>24,90</td><td></td></tr>
          <tr><td>24/12/2026</td><td>Reembolso</td><td></td><td>10,00</td></tr>
        </table>
      </body></html>
    `;
    const bytes = new TextEncoder().encode(htmlXls).buffer;
    const file = new File([bytes], 'montepio.xls', {
      type: 'application/vnd.ms-excel',
    });
    Object.defineProperty(file, 'arrayBuffer', {
      value: () => Promise.resolve(bytes),
    });

    const result = await readStatementFileToCsvText(file);
    expect(result.kind).toBe('excel');

    const detected = detectCsvProfileConfig(result.csvText);
    const parsed = parseBankStatementCsv(result.csvText, detected.config);

    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]).toMatchObject({
      date: '2026-12-22',
      type: 'expense',
      amountCents: 2490,
      description: 'Pingo Doce',
    });
    expect(parsed.rows[1]).toMatchObject({
      date: '2026-12-24',
      type: 'income',
      amountCents: 1000,
      description: 'Reembolso',
    });
  });
});
