import { detectCsvProfileConfig, parseBankStatementCsv } from '@/engine/csvParser';
import {
  classifyStatementRows,
  suggestTransactionCategory,
} from '@/engine/statementClassifier';

describe('engine/statementClassifier (Smart local row/column/category classifier)', () => {
  it('classifies Montepio-style bank statements with metadata, two date columns, running balance, and summary footer', () => {
    const montepioCsv = [
      'Banco Montepio',
      'Conta: PT50 0036 0000 1234 5678 9012 3',
      'Período: 01/12/2026 a 26/12/2026',
      'Data Mov.;Data Valor;Descrição;Valor;Saldo',
      '22/12/2026;22/12/2026;COMPRA CONTINENTE MODELO;-42,80;957,20',
      '23/12/2026;23/12/2026;UBER TRIP LISBOA;-8,50;948,70',
      '24/12/2026;24/12/2026;VENCIMENTO DEZEMBRO;1.650,00;2.598,70',
      '25/12/2026;25/12/2026;EDP COMERCIAL;-64,20;2.534,50',
      'Saldo Final;;;2.534,50;',
    ].join('\n');

    const detected = detectCsvProfileConfig(montepioCsv);

    // Row roles classified accurately
    expect(detected.classification.metadata).toBe(3);
    expect(detected.classification.headerIndex).toBe(3);
    expect(detected.classification.transactions).toBe(4);
    expect(detected.classification.summary).toBe(1);

    // Columns classified accurately: Data Mov. (0), Descrição (2), Valor (3), ignoring Saldo (4)
    expect(detected.config.skipRows).toBe(3);
    expect(detected.config.hasHeader).toBe(true);
    expect(detected.config.dateColumn).toBe(0);
    expect(detected.config.dateFormat).toBe('DD/MM/YYYY');
    expect(detected.config.descriptionColumn).toBe(2);
    expect(detected.config.amountMode).toBe('signed');
    expect(detected.config.amountColumn).toBe(3);
    expect(detected.detectedBalanceColumn).toBe(4);

    // Parsed rows skip summary footer and auto-categorize merchants
    const parsed = parseBankStatementCsv(montepioCsv, detected.config);
    expect(parsed.errors).toHaveLength(0);
    expect(parsed.rows).toHaveLength(4);
    expect(parsed.rows[0]).toMatchObject({
      date: '2026-12-22',
      type: 'expense',
      amountCents: 4280,
      category: 'Groceries',
    });
    expect(parsed.rows[1]).toMatchObject({
      date: '2026-12-23',
      type: 'expense',
      amountCents: 850,
      category: 'Transit',
    });
    expect(parsed.rows[2]).toMatchObject({
      date: '2026-12-24',
      type: 'income',
      amountCents: 165000,
      category: 'Income',
    });
    expect(parsed.rows[3]).toMatchObject({
      date: '2026-12-25',
      type: 'expense',
      amountCents: 6420,
      category: 'Bills',
    });
  });

  it('classifies headerless transaction matrices without false metadata drops', () => {
    const matrix = [
      ['2026-12-20', 'Pingo Doce', '-19.50'],
      ['2026-12-21', 'Farmácia Central', '-12.00'],
      ['Total', '', '-31.50'],
    ];

    const result = classifyStatementRows(matrix);
    expect(result.headerIndex).toBeNull();
    expect(result.transactions).toBe(2);
    expect(result.summary).toBe(1);
  });

  it('auto-categorizes common Portuguese & international merchants locally', () => {
    expect(suggestTransactionCategory('COMPRA LIDL PORTUGAL', 'expense')?.category).toBe('Groceries');
    expect(suggestTransactionCategory('FARMACIA NOVA', 'expense')?.category).toBe('Health');
    expect(suggestTransactionCategory('VODAFONE PT', 'expense')?.category).toBe('Bills');
    expect(suggestTransactionCategory('UBER EATS ORDER', 'expense')?.category).toBe('Dining');
    expect(suggestTransactionCategory('VIA VERDE PORTAGENS', 'expense')?.category).toBe('Transit');
    expect(suggestTransactionCategory('TRANSFERENCIA SALARIO', 'income')?.category).toBe('Income');
  });
});
