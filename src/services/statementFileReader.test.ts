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

  it('preserves line breaks inside HTML .xls cells so "30<br>50" parses as €30.50 instead of €3,050.00', async () => {
    const htmlXls = `
      <html><body>
        <table>
          <tr><td>Data</td><td>Descrição</td><td>Valor</td></tr>
          <tr><td>22/12/2026</td><td>Supermercado</td><td>-30<br/>50</td></tr>
          <tr><td>23/12/2026</td><td>Café</td><td><div>4</div><div>25</div></td></tr>
        </table>
      </body></html>
    `;
    const bytes = new TextEncoder().encode(htmlXls).buffer;
    const file = new File([bytes], 'montepio-multiline.xls', {
      type: 'application/vnd.ms-excel',
    });
    Object.defineProperty(file, 'arrayBuffer', {
      value: () => Promise.resolve(bytes),
    });

    const result = await readStatementFileToCsvText(file);
    const detected = detectCsvProfileConfig(result.csvText);
    const parsed = parseBankStatementCsv(result.csvText, detected.config);

    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]).toMatchObject({
      date: '2026-12-22',
      type: 'expense',
      amountCents: 3050,
    });
    expect(parsed.rows[1]).toMatchObject({
      date: '2026-12-23',
      type: 'income',
      amountCents: 425,
    });
  });

  it('merges Montepio Net24 split euros + cents columns (e.g. -23 | 25 -> -€23.25, 20 | 0 -> €20.00, 8 | 4 -> €8.04)', async () => {
    const aoa = [
      ['Balcão', 'PORTO DE MÓS', 'Produto da conta', 'CONTA ESPECIAL JOVEM'],
      ['DATA MOV.', 'DATA VALOR', 'DESCRIÇÃO', 'IMPORTÂNCIA', '', 'SALDO CONTABILÍSTICO', ''],
      [new Date(Date.UTC(2026, 11, 26)), new Date(Date.UTC(2026, 11, 26)), 'Transferência', 20, 0, 27, 81],
      [new Date(Date.UTC(2026, 11, 25)), new Date(Date.UTC(2026, 11, 25)), 'Supermercado', -23, 25, 7, 81],
      [new Date(Date.UTC(2026, 11, 24)), new Date(Date.UTC(2026, 11, 24)), 'Depósito', 25, 0, 31, 6],
      [new Date(Date.UTC(2026, 11, 23)), new Date(Date.UTC(2026, 11, 23)), 'Café', -1, 98, 6, 6],
      [new Date(Date.UTC(2026, 11, 22)), new Date(Date.UTC(2026, 11, 22)), 'Padaria', -1, 49, 8, 4],
      [new Date(Date.UTC(2026, 11, 21)), new Date(Date.UTC(2026, 11, 21)), 'Farmácia', -19, 15, 9, 53],
      [new Date(Date.UTC(2026, 11, 20)), new Date(Date.UTC(2026, 11, 20)), 'MB Way', 10, 0, 28, 68],
    ];
    const sheet = XLSX.utils.aoa_to_sheet(aoa);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheet, 'Net24');
    const bytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

    const file = new File([bytes], 'Net24_UltMovs.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    Object.defineProperty(file, 'arrayBuffer', {
      value: () => Promise.resolve(bytes),
    });

    const result = await readStatementFileToCsvText(file);
    const detected = detectCsvProfileConfig(result.csvText);
    const parsed = parseBankStatementCsv(result.csvText, detected.config);

    expect(parsed.errors).toHaveLength(0);
    expect(parsed.rows).toHaveLength(7);
    expect(parsed.rows.map((r) => (r.type === 'income' ? r.amountCents : -r.amountCents))).toEqual([
      2000,
      -2325,
      2500,
      -198,
      -149,
      -1915,
      1000,
    ]);
  });

  it('decodes plain-text TSV saved as .xls without SheetJS multiplying comma decimals by 100', async () => {
    const tsvText = [
      'Balcao\tPORTO DE MOS\tProduto da conta\tCONTA ESPECIAL JOVEM',
      'DATA MOV.\tDATA VALOR\tDESCRICAO\tIMPORTANCIA\tSALDO CONTABILISTICO',
      '26/12/2026\t26/12/2026\tTransferencia\t20,00\t27,81',
      '25/12/2026\t25/12/2026\tSupermercado\t-23,25\t7,81',
      '24/12/2026\t24/12/2026\tDeposito\t25,00\t31,06',
    ].join('\r\n');

    const bytes = new TextEncoder().encode(tsvText).buffer;
    const file = new File([bytes], 'Net24_UltMovs.xls', {
      type: 'application/vnd.ms-excel',
    });
    Object.defineProperty(file, 'arrayBuffer', {
      value: () => Promise.resolve(bytes),
    });

    const result = await readStatementFileToCsvText(file);
    expect(result.kind).toBe('csv');

    const detected = detectCsvProfileConfig(result.csvText);
    const parsed = parseBankStatementCsv(result.csvText, detected.config);

    expect(parsed.errors).toHaveLength(0);
    expect(parsed.rows).toHaveLength(3);
    expect(parsed.rows.map((r) => (r.type === 'income' ? r.amountCents : -r.amountCents))).toEqual([
      2000, // +€20.00 (NOT +€2,000.00!)
      -2325, // -€23.25 (NOT -€2,325.00!)
      2500, // +€25.00 (NOT +€2,500.00!)
    ]);
  });
});
