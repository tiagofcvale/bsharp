import {
  computeExternalRowHash,
  detectCsvDelimiter,
  detectCsvProfileConfig,
  parseBankStatementCsv,
  parseCsvAmountCents,
  parseCsvDate,
  parseCsvMatrix,
  type CsvProfileConfig,
} from '@/engine/csvParser';

describe('engine/csvParser (Phase 2 — Step 2)', () => {
  it('parses RFC-4180 CSV with UTF-8 BOM, quoted delimiters, escaped quotes, and CRLF', () => {
    const raw =
      '\uFEFFDate,Description,Amount\r\n' +
      '2026-12-20,"Coffee, ""House"" Blend",-3.50\r\n' +
      '2026-12-21,"Groceries\nFresh Produce",-42.15\r\n';

    const matrix = parseCsvMatrix(raw, ',');
    expect(matrix).toHaveLength(3);
    expect(matrix[0]).toEqual(['Date', 'Description', 'Amount']);
    expect(matrix[1]).toEqual(['2026-12-20', 'Coffee, "House" Blend', '-3.50']);
    expect(matrix[2]).toEqual(['2026-12-21', 'Groceries\nFresh Produce', '-42.15']);
  });

  it('parses dates across YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, and MM/DD/YYYY and rejects invalid dates', () => {
    expect(parseCsvDate('2026-12-24', 'YYYY-MM-DD')).toBe('2026-12-24');
    expect(parseCsvDate('2026-12-24 15:30:00', 'YYYY-MM-DD')).toBe('2026-12-24');
    expect(parseCsvDate('24/12/2026', 'DD/MM/YYYY')).toBe('2026-12-24');
    expect(parseCsvDate('5/1/2026', 'DD/MM/YYYY')).toBe('2026-01-05');
    expect(parseCsvDate('24-12-2026', 'DD-MM-YYYY')).toBe('2026-12-24');
    expect(parseCsvDate('12/24/2026', 'MM/DD/YYYY')).toBe('2026-12-24');

    // Invalid calendar date (Feb 30)
    expect(parseCsvDate('30/02/2026', 'DD/MM/YYYY')).toBeNull();
    expect(parseCsvDate('not-a-date', 'YYYY-MM-DD')).toBeNull();
  });

  it('parses European and US amounts strictly into integer cents without float drift', () => {
    // European comma decimal
    expect(parseCsvAmountCents('-1.234,56 €', ',')).toBe(-123456);
    expect(parseCsvAmountCents('1.234,56', ',')).toBe(123456);
    expect(parseCsvAmountCents('(45,90)', ',')).toBe(-4590);
    expect(parseCsvAmountCents('12,5', ',')).toBe(1250);
    expect(parseCsvAmountCents('1.000', ',')).toBe(100000);
    expect(parseCsvAmountCents('19,99-', ',')).toBe(-1999);

    // US/ISO dot decimal
    expect(parseCsvAmountCents('-1,234.56 EUR', '.')).toBe(-123456);
    expect(parseCsvAmountCents('+250.00', '.')).toBe(25000);
    expect(parseCsvAmountCents('0.10', '.')).toBe(10);

    // Multi-line or space-split euros + 2-digit cents (e.g., "30\n50" or "30 50" -> €30.50, NOT €3,050.00)
    expect(parseCsvAmountCents('30\n50', ',')).toBe(3050);
    expect(parseCsvAmountCents('-30\n50 €', ',')).toBe(-3050);
    expect(parseCsvAmountCents('30 50', '.')).toBe(3050);
    expect(parseCsvAmountCents('1.230 50', ',')).toBe(123050);
    // 3-digit space-separated thousands still work
    expect(parseCsvAmountCents('1 000', ',')).toBe(100000);
    expect(parseCsvAmountCents('1 234,56', ',')).toBe(123456);

    // Invalid inputs
    expect(parseCsvAmountCents('12,345', ',')).toBeNull(); // >2 decimal digits
    expect(parseCsvAmountCents('abc', '.')).toBeNull();
    expect(parseCsvAmountCents('', ',')).toBeNull();
  });

  it('normalizes a European semicolon bank statement and distinguishes identical same-day rows', () => {
    const csv = [
      'Data;Descrição;Montante;Categoria',
      '23/12/2026;Padaria Central;-2,45;Dining',
      '23/12/2026;Padaria Central;-2,45;Dining',
      '24/12/2026;Salário Dezembro;1.650,00;Income',
      'invalid-date;Broken Row;-5,00;',
      '24/12/2026;Zero Fee;0,00;',
    ].join('\n');

    const config: CsvProfileConfig = {
      delimiter: ';',
      hasHeader: true,
      skipRows: 0,
      dateColumn: 0,
      dateFormat: 'DD/MM/YYYY',
      descriptionColumn: 1,
      amountMode: 'signed',
      amountColumn: 2,
      decimalSeparator: ',',
      categoryColumn: 3,
    };

    const result = parseBankStatementCsv(csv, config);
    expect(result.headers).toEqual(['Data', 'Descrição', 'Montante', 'Categoria']);
    expect(result.totalDataRows).toBe(5);
    expect(result.rows).toHaveLength(3);
    expect(result.errors).toHaveLength(2);

    // Same-day identical purchases get distinct deterministic hashes
    expect(result.rows[0].amountCents).toBe(245);
    expect(result.rows[0].type).toBe('expense');
    expect(result.rows[1].amountCents).toBe(245);
    expect(result.rows[0].externalHash).not.toBe(result.rows[1].externalHash);

    // Re-parsing produces identical hashes (idempotent re-import)
    const reparsed = parseBankStatementCsv(csv, config);
    expect(reparsed.rows[0].externalHash).toBe(result.rows[0].externalHash);
    expect(reparsed.rows[1].externalHash).toBe(result.rows[1].externalHash);

    // Income row
    expect(result.rows[2]).toMatchObject({
      date: '2026-12-24',
      type: 'income',
      amountCents: 165000,
      description: 'Salário Dezembro',
      category: 'Income',
    });
  });

  it('normalizes split Debit / Credit columns accurately', () => {
    const csv = [
      'Date;Description;Debit;Credit',
      '22-12-2026;Supermarket;48,20;',
      '23-12-2026;Refund;;12,00',
      '24-12-2026;Card Purchase;-15,50;',
    ].join('\n');

    const config: CsvProfileConfig = {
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
    };

    const result = parseBankStatementCsv(csv, config);
    expect(result.errors).toHaveLength(0);
    expect(result.rows).toHaveLength(3);
    expect(result.rows[0]).toMatchObject({ type: 'expense', amountCents: 4820 });
    expect(result.rows[1]).toMatchObject({ type: 'income', amountCents: 1200 });
    expect(result.rows[2]).toMatchObject({ type: 'expense', amountCents: 1550 });
  });

  it('auto-detects delimiter, leading metadata skipRows, date format, and columns', () => {
    const csvWithMetadata = [
      'Account: PT50 0000 1234',
      'Exported: 2026-12-26',
      'Data;Movimento;Débito;Crédito',
      '20/12/2026;Continente;-34,90;',
      '21/12/2026;Transferência;;200,00',
    ].join('\n');

    expect(detectCsvDelimiter(csvWithMetadata)).toBe(';');

    const detected = detectCsvProfileConfig(csvWithMetadata);
    expect(detected.config.delimiter).toBe(';');
    expect(detected.config.skipRows).toBe(2);
    expect(detected.config.hasHeader).toBe(true);
    expect(detected.config.dateColumn).toBe(0);
    expect(detected.config.dateFormat).toBe('DD/MM/YYYY');
    expect(detected.config.descriptionColumn).toBe(1);
    expect(detected.config.amountMode).toBe('split');
    expect(detected.config.debitColumn).toBe(2);
    expect(detected.config.creditColumn).toBe(3);
    expect(detected.config.decimalSeparator).toBe(',');
    expect(detected.previewRows).toHaveLength(2);
  });

  it('normalizes whitespace and case in computeExternalRowHash', () => {
    const h1 = computeExternalRowHash('2026-12-24', 'expense', 1299, '  Coffee   Shop ', 0);
    const h2 = computeExternalRowHash('2026-12-24', 'expense', 1299, 'coffee shop', 0);
    const h3 = computeExternalRowHash('2026-12-24', 'expense', 1299, 'coffee shop', 1);

    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
    expect(h1.startsWith('csv-')).toBe(true);
  });
});
