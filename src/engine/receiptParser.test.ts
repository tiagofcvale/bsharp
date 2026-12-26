import type { CatalogItem } from '@/domain/models';
import {
  parsePortugueseAtQr,
  parseReceiptText,
} from '@/engine/receiptParser';

const SAMPLE_CATALOG: CatalogItem[] = [
  {
    id: 'cat-milk',
    barcode: '5601009911111',
    name: 'Semi-Skimmed Milk 1L',
    brand: 'Mimosa',
    category: 'Dairy',
    currentPriceCents: 105,
    priceHistory: [{ priceCents: 105, recordedAt: '2026-12-01T10:00:00Z' }],
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
  },
  {
    id: 'cat-bananas',
    name: 'Banana Madeira',
    category: 'Produce',
    currentPriceCents: 199,
    priceHistory: [{ priceCents: 199, recordedAt: '2026-12-01T10:00:00Z' }],
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
  },
];

describe('engine/receiptParser (Phase 2 — Step 6)', () => {
  it('extracts store, date, multi-qty, weighted produce, discounts, and matches catalog items', () => {
    const receipt = [
      'CONTINENTE MODELO LISBOA',
      'NIF: 500123456',
      'Fatura Simplificada FS 2026/1234',
      'Data: 26/12/2026 14:22',
      '--------------------------------',
      'LEITE MIMOSA 1L  2 x 1,09  2,18 A',
      'BANANA MADEIRA',
      '0,500 kg x 1,98/kg  0,99 A',
      'PAO DE FORMA INTEGRAL  1,85 B',
      'DESCONTO CARTAO CONTINENTE  -0,50',
      '--------------------------------',
      'TOTAL A PAGAR  4,52',
      'MULTIBANCO  4,52',
      'IVA 6%  Base 4,26  IVA 0,26',
      'Obrigado pela sua visita!',
    ].join('\n');

    const parsed = parseReceiptText(receipt, SAMPLE_CATALOG);

    expect(parsed.storeName).toBe('Continente');
    expect(parsed.date).toBe('2026-12-26');
    expect(parsed.detectedTotalCents).toBe(452);
    expect(parsed.discountsCents).toBe(50);
    expect(parsed.sumOfLinesCents).toBe(502); // 218 + 99 + 185
    expect(parsed.netLinesCents).toBe(452); // 502 - 50
    expect(parsed.totalMismatchCents).toBe(0);

    expect(parsed.lines).toHaveLength(3);
    expect(parsed.lines[0]).toMatchObject({
      name: 'LEITE MIMOSA 1L',
      quantity: 2,
      unitPriceCents: 109,
      lineTotalCents: 218,
      matchedCatalogItemId: 'cat-milk',
    });
    expect(parsed.lines[1]).toMatchObject({
      name: 'BANANA MADEIRA',
      quantity: 0.5,
      unitPriceCents: 198,
      lineTotalCents: 99,
      matchedCatalogItemId: 'cat-bananas',
      confidence: 'high',
    });
    expect(parsed.lines[2]).toMatchObject({
      name: 'PAO DE FORMA INTEGRAL',
      quantity: 1,
      unitPriceCents: 185,
      lineTotalCents: 185,
    });
  });

  it('flags total mismatch when extracted lines do not add up to the detected receipt total', () => {
    const receipt = [
      'PINGO DOCE',
      '2026-12-24',
      'ARROZ AGULHA 1KG  1,39',
      'AZEITE VIRGEM EXTRA  7,99',
      'TOTAL  11,50',
    ].join('\n');

    const parsed = parseReceiptText(receipt);
    expect(parsed.storeName).toBe('Pingo Doce');
    expect(parsed.date).toBe('2026-12-24');
    expect(parsed.sumOfLinesCents).toBe(938);
    expect(parsed.detectedTotalCents).toBe(1150);
    expect(parsed.totalMismatchCents).toBe(212);
  });

  it('parses Portuguese AT fiscal QR code metadata', () => {
    const qr =
      'A:500123456*B:999999990*C:PT*D:FS*E:N*F:20261226*G:FS 2026/42*H:ATCUD123-42*I1:PT*O:24.90*Q:ABCD*R:1234';
    const meta = parsePortugueseAtQr(qr);

    expect(meta).toEqual({
      issuerNif: '500123456',
      date: '2026-12-26',
      totalCents: 2490,
      atcud: 'ATCUD123-42',
    });
  });
});
