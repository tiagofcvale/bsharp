import { formatDatePartsISO, isValidISODate, type ISODateString } from '@/domain/dates';
import type {
  CatalogItem,
  ReceiptLineDraft,
  ReceiptMatchConfidence,
} from '@/domain/models';
import { multiplyCents, type Cents } from '@/domain/money';

export interface PortugueseAtQrData {
  issuerNif?: string;
  date?: ISODateString;
  totalCents?: Cents;
  atcud?: string;
}

export interface ParsedReceipt {
  storeName?: string;
  date?: ISODateString;
  detectedTotalCents?: Cents;
  /** Sum of extracted positive product line totals before discounts. */
  sumOfLinesCents: Cents;
  /** Sum of detected receipt-level / inline discount lines (positive cents). */
  discountsCents: Cents;
  /** `sumOfLinesCents - discountsCents`. */
  netLinesCents: Cents;
  /** `detectedTotalCents - netLinesCents` when a receipt total was detected. */
  totalMismatchCents?: Cents;
  lines: ReceiptLineDraft[];
  atQrMetadata?: PortugueseAtQrData;
}

const KNOWN_STORES: ReadonlyArray<{ pattern: RegExp; display: string }> = [
  { pattern: /\bcontinente\b/i, display: 'Continente' },
  { pattern: /\bpingo\s*doce\b/i, display: 'Pingo Doce' },
  { pattern: /\blidl\b/i, display: 'Lidl' },
  { pattern: /\baldi\b/i, display: 'Aldi' },
  { pattern: /\bmercadona\b/i, display: 'Mercadona' },
  { pattern: /\bauchan\b/i, display: 'Auchan' },
  { pattern: /\bintermarch[eé]\b/i, display: 'Intermarché' },
  { pattern: /\bminipre[cç]o\b/i, display: 'Minipreço' },
  { pattern: /\bfroiz\b/i, display: 'Froiz' },
  { pattern: /\bspar\b/i, display: 'Spar' },
  { pattern: /\bwells\b/i, display: 'Wells' },
  { pattern: /\bworten\b/i, display: 'Worten' },
  { pattern: /\bdecathlon\b/i, display: 'Decathlon' },
  { pattern: /\bikea\b/i, display: 'IKEA' },
];

const NOISE_LINE_PATTERNS: readonly RegExp[] = [
  /^[-=_*#.\s]{3,}$/,
  /\b(nif|nipc|contribuinte|morada|tel\.|telefone|fax|www\.|http|@)\b/i,
  /\b(fatura|factura|recibo|tal[aã]o|documento|original|duplicado|atcud|processado por programa)\b/i,
  /\b(iva|taxa|incid[eê]ncia|base\s*trib|resumo\s*iva|imposto)\b/i,
  /\b(multibanco|mb\s*way|visa|mastercard|numer[aá]rio|dinheiro|troco|cart[aã]o|pagamento|valor\s*pago|entregue)\b/i,
  /\b(subtotal|sub-total|total\s*a\s*pagar|total\s*eur|total\s*geral|a\s*pagar|^total\b)\b/i,
  /\b(artigo|descri[cç][aã]o|qtd|quant\.|pre[cç]o|p\.unit|valor\s*eur)\b/i,
  /\b(obrigado|volte\s*sempre|conserve|trocas\s*e\s*devolu)\b/i,
  /\b(saldo\s*cart[aã]o|pontos|cup[aã]o|tal[aã]o\s*de\s*desconto)\b/i,
];

const DISCOUNT_LINE_PATTERN =
  /\b(desconto|desc\.|poupan[cç]a|promo[cç][aã]o|abatimento|voucher|discount)\b/i;

function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const STOP_TOKENS = new Set([
  'kg',
  'gr',
  'ml',
  'cl',
  'lt',
  'un',
  'und',
  'cx',
  'pct',
  'pack',
  'de',
  'da',
  'do',
  'com',
  'sem',
  'em',
  'eur',
]);

function tokenizeProduct(text: string): Set<string> {
  const norm = normalizeForMatch(text);
  const tokens = norm
    .split(' ')
    .filter((t) => t.length >= 2 && !STOP_TOKENS.has(t) && !/^\d+$/.test(t));
  return new Set(tokens);
}

/**
 * Parses a positive or negative receipt price token (e.g. `1,49`, `-0.50`, `12,90€`)
 * into exact integer cents.
 */
export function parseReceiptPriceCents(raw: string): Cents | null {
  let cleaned = raw
    .trim()
    .replace(/€/g, '')
    .replace(/\s+/g, '');
  if (!cleaned) return null;

  let isNegative = false;
  if (cleaned.startsWith('-')) {
    isNegative = true;
    cleaned = cleaned.slice(1);
  } else if (cleaned.endsWith('-')) {
    isNegative = true;
    cleaned = cleaned.slice(0, -1);
  } else if (cleaned.startsWith('+')) {
    cleaned = cleaned.slice(1);
  }

  // Must have a decimal separator (`,` or `.`) with 2 digits to avoid matching barcodes/quantities as prices
  const match = /^(\d{1,5})[.,](\d{2})$/.exec(cleaned);
  if (!match) return null;

  const whole = Number(match[1]);
  const frac = Number(match[2]);
  const abs = whole * 100 + frac;
  return isNegative ? -abs : abs;
}

function parseReceiptQuantity(raw: string): number | null {
  const normalized = raw.trim().replace(',', '.');
  const num = Number(normalized);
  if (!Number.isFinite(num) || num <= 0 || num > 1000) {
    return null;
  }
  return Math.round(num * 1000) / 1000;
}

/**
 * Parses a Portuguese AT fiscal QR code string (`A:NIF*...*F:YYYYMMDD*...*O:24.90*...`).
 */
export function parsePortugueseAtQr(raw: string): PortugueseAtQrData | undefined {
  if (!raw.includes('A:') || !raw.includes('*')) {
    return undefined;
  }

  const fields = new Map<string, string>();
  for (const part of raw.split('*')) {
    const colonIdx = part.indexOf(':');
    if (colonIdx <= 0) continue;
    const key = part.slice(0, colonIdx).trim().toUpperCase();
    const val = part.slice(colonIdx + 1).trim();
    if (key && val) {
      fields.set(key, val);
    }
  }

  const issuerNif = fields.get('A');
  const atcud = fields.get('H');

  let date: ISODateString | undefined;
  const rawDate = fields.get('F');
  if (rawDate && /^\d{8}$/.test(rawDate)) {
    const iso = formatDatePartsISO(
      Number(rawDate.slice(0, 4)),
      Number(rawDate.slice(4, 6)),
      Number(rawDate.slice(6, 8)),
    );
    if (isValidISODate(iso)) {
      date = iso;
    }
  }

  let totalCents: Cents | undefined;
  const rawTotal = fields.get('O');
  if (rawTotal) {
    const parsed = parseReceiptPriceCents(rawTotal);
    if (parsed !== null && parsed > 0) {
      totalCents = parsed;
    }
  }

  if (!issuerNif && !date && totalCents === undefined && !atcud) {
    return undefined;
  }

  return { issuerNif, date, totalCents, atcud };
}

function detectStoreName(lines: readonly string[]): string | undefined {
  const headerSlice = lines.slice(0, 10);
  for (const line of headerSlice) {
    for (const store of KNOWN_STORES) {
      if (store.pattern.test(line)) {
        return store.display;
      }
    }
  }
  return undefined;
}

function detectReceiptDate(lines: readonly string[]): ISODateString | undefined {
  for (const line of lines) {
    const isoMatch = /\b(\d{4})[-/](\d{2})[-/](\d{2})\b/.exec(line);
    if (isoMatch) {
      const candidate = formatDatePartsISO(
        Number(isoMatch[1]),
        Number(isoMatch[2]),
        Number(isoMatch[3]),
      );
      if (isValidISODate(candidate)) return candidate;
    }
    const euMatch = /\b(\d{2})[/-](\d{2})[/-](\d{4})\b/.exec(line);
    if (euMatch) {
      const candidate = formatDatePartsISO(
        Number(euMatch[3]),
        Number(euMatch[2]),
        Number(euMatch[1]),
      );
      if (isValidISODate(candidate)) return candidate;
    }
  }
  return undefined;
}

function detectReceiptTotalCents(lines: readonly string[]): Cents | undefined {
  let detected: Cents | undefined;
  for (const line of lines) {
    if (/\bsub-?total\b/i.test(line)) continue;
    if (/\b(total\s*a\s*pagar|total\s*eur|a\s*pagar|total\s*geral|^total\b|\btotal\b)/i.test(line)) {
      const prices = line.match(/-?\d{1,5}[.,]\d{2}/g);
      if (prices && prices.length > 0) {
        const last = parseReceiptPriceCents(prices[prices.length - 1]);
        if (last !== null && last > 0) {
          detected = last;
        }
      }
    }
  }
  return detected;
}

function cleanProductName(raw: string): string {
  return raw
    .replace(/^[A-Z0-9]{1,2}\s+(?=[A-Za-zÀ-ÿ]{3,})/, '') // Leading VAT code like "A " or "23 "
    .replace(/\s+(?:EUR|€)$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripTrailingTaxCode(line: string): string {
  // Remove trailing VAT flags like " A", " B", " 23%", " 6%", " EUR"
  return line
    .replace(/\s+(?:EUR|€)$/i, '')
    .replace(/\s+(?:[A-E]|\d{1,2}%)$/i, '')
    .trim();
}

export function matchCatalogItemForReceiptLine(
  itemName: string,
  catalogItems: readonly CatalogItem[],
): { catalogItemId?: string; confidence: ReceiptMatchConfidence } {
  if (catalogItems.length === 0) {
    return { confidence: 'low' };
  }

  const lineTokens = tokenizeProduct(itemName);
  if (lineTokens.size === 0) {
    return { confidence: 'low' };
  }

  let bestId: string | undefined;
  let bestScore = 0;

  for (const cat of catalogItems) {
    const catTokens = tokenizeProduct(
      [cat.name, cat.brand].filter(Boolean).join(' '),
    );
    if (catTokens.size === 0) continue;

    let shared = 0;
    for (const token of lineTokens) {
      if (catTokens.has(token)) {
        shared += 1;
      } else {
        // Prefix match for abbreviated receipt labels (e.g. "IOG" -> "iogurte", "CHOC" -> "chocolate")
        for (const ct of catTokens) {
          if (
            (token.length >= 4 && ct.startsWith(token)) ||
            (ct.length >= 4 && token.startsWith(ct))
          ) {
            shared += 0.75;
            break;
          }
        }
      }
    }

    if (shared === 0) continue;
    const minSize = Math.min(lineTokens.size, catTokens.size);
    const maxSize = Math.max(lineTokens.size, catTokens.size);
    const score = (shared / minSize) * 0.6 + (shared / maxSize) * 0.4;

    if (score > bestScore) {
      bestScore = score;
      bestId = cat.id;
    }
  }

  if (bestId && bestScore >= 0.65) {
    return { catalogItemId: bestId, confidence: 'high' };
  }
  if (bestId && bestScore >= 0.38) {
    return { catalogItemId: bestId, confidence: 'medium' };
  }
  return { confidence: 'low' };
}

/**
 * Pure TypeScript digital receipt line-item parser (Phase 2 — Step 6).
 * Extracts store name, date, total, discounts, and individual product line items
 * with integer-cent pricing and fuzzy catalog matching.
 */
export function parseReceiptText(
  rawText: string,
  catalogItems: readonly CatalogItem[] = [],
): ParsedReceipt {
  const atQrMetadata = parsePortugueseAtQr(rawText);

  const rawLines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l.length > 0);

  const storeName = detectStoreName(rawLines);
  const date = atQrMetadata?.date ?? detectReceiptDate(rawLines);
  const detectedTotalCents =
    atQrMetadata?.totalCents ?? detectReceiptTotalCents(rawLines);

  const lines: ReceiptLineDraft[] = [];
  let discountsCents: Cents = 0;
  let pendingNameLine: string | null = null;

  for (let i = 0; i < rawLines.length; i += 1) {
    const rawLine = rawLines[i];
    const line = stripTrailingTaxCode(rawLine);

    // Check inline discount line (e.g. "DESCONTO CARTAO -0,50" or "POUPANCA 0,50-")
    if (DISCOUNT_LINE_PATTERN.test(line)) {
      const negMatch = /(-?\d{1,5}[.,]\d{2}-?)\s*$/.exec(line);
      if (negMatch) {
        const parsed = parseReceiptPriceCents(negMatch[1]);
        if (parsed !== null && parsed !== 0) {
          discountsCents += Math.abs(parsed);
        }
      }
      pendingNameLine = null;
      continue;
    }

    if (NOISE_LINE_PATTERNS.some((re) => re.test(line))) {
      pendingNameLine = null;
      continue;
    }

    // Pattern 1: Standalone quantity/weight detail line following a product name line
    // e.g. "0,450 kg x 3,99/kg  1,80" or "2 x 1,49  2,98"
    const detailOnlyMatch =
      /^(\d+(?:[.,]\d{1,3})?)\s*(?:kg|un|und|x)?\s*[x×*]\s*(\d{1,5}[.,]\d{2})(?:\s*(?:eur|€)?\/?kg)?\s+(\d{1,5}[.,]\d{2})$/i.exec(
        line,
      );
    if (detailOnlyMatch && pendingNameLine) {
      const qty = parseReceiptQuantity(detailOnlyMatch[1]);
      const unitCents = parseReceiptPriceCents(detailOnlyMatch[2]);
      const totalCents = parseReceiptPriceCents(detailOnlyMatch[3]);
      if (qty !== null && unitCents !== null && unitCents >= 0 && totalCents !== null && totalCents > 0) {
        const name = cleanProductName(pendingNameLine);
        const match = matchCatalogItemForReceiptLine(name, catalogItems);
        lines.push({
          rawText: `${pendingNameLine} | ${rawLine}`,
          name,
          quantity: qty,
          unitPriceCents: unitCents,
          lineTotalCents: totalCents,
          matchedCatalogItemId: match.catalogItemId,
          confidence: match.confidence,
        });
        pendingNameLine = null;
        continue;
      }
    }

    // Pattern 2: Inline product + qty x unit price + total
    // e.g. "LEITE MIMOSA 1L  2 x 1,09  2,18" or "BANANA  0,450 kg x 1,99/kg  0,90"
    const inlineQtyMatch =
      /^(.+?)\s+(\d+(?:[.,]\d{1,3})?)\s*(?:kg|un|und)?\s*[x×*]\s*(\d{1,5}[.,]\d{2})(?:\s*(?:eur|€)?\/?kg)?\s+(\d{1,5}[.,]\d{2})$/i.exec(
        line,
      );
    if (inlineQtyMatch) {
      const name = cleanProductName(inlineQtyMatch[1]);
      const qty = parseReceiptQuantity(inlineQtyMatch[2]);
      const unitCents = parseReceiptPriceCents(inlineQtyMatch[3]);
      const totalCents = parseReceiptPriceCents(inlineQtyMatch[4]);
      if (
        name.length >= 2 &&
        qty !== null &&
        unitCents !== null &&
        unitCents >= 0 &&
        totalCents !== null &&
        totalCents > 0
      ) {
        const match = matchCatalogItemForReceiptLine(name, catalogItems);
        lines.push({
          rawText: rawLine,
          name,
          quantity: qty,
          unitPriceCents: unitCents,
          lineTotalCents: totalCents,
          matchedCatalogItemId: match.catalogItemId,
          confidence: match.confidence,
        });
        pendingNameLine = null;
        continue;
      }
    }

    // Pattern 3: Leading quantity + product + line total (e.g. "2 LEITE MIMOSA 1L  2,18")
    const leadingQtyMatch =
      /^(\d{1,2})\s*[x×]?\s+([A-Za-zÀ-ÿ].+?)\s+(\d{1,5}[.,]\d{2})$/i.exec(line);
    if (leadingQtyMatch) {
      const qty = parseReceiptQuantity(leadingQtyMatch[1]);
      const name = cleanProductName(leadingQtyMatch[2]);
      const totalCents = parseReceiptPriceCents(leadingQtyMatch[3]);
      if (qty !== null && name.length >= 2 && totalCents !== null && totalCents > 0) {
        const unitCents = Math.round(totalCents / qty);
        const match = matchCatalogItemForReceiptLine(name, catalogItems);
        lines.push({
          rawText: rawLine,
          name,
          quantity: qty,
          unitPriceCents: unitCents,
          lineTotalCents:
            multiplyCents(unitCents, qty) === totalCents ? totalCents : totalCents,
          matchedCatalogItemId: match.catalogItemId,
          confidence: match.confidence,
        });
        pendingNameLine = null;
        continue;
      }
    }

    // Pattern 4: Simple "PRODUCT NAME   1,89"
    const simpleMatch = /^([A-Za-zÀ-ÿ].+?)\s+(-?\d{1,5}[.,]\d{2}-?)$/.exec(line);
    if (simpleMatch) {
      const name = cleanProductName(simpleMatch[1]);
      const priceCents = parseReceiptPriceCents(simpleMatch[2]);
      if (priceCents !== null && priceCents < 0) {
        discountsCents += Math.abs(priceCents);
        pendingNameLine = null;
        continue;
      }
      if (name.length >= 2 && priceCents !== null && priceCents > 0) {
        const match = matchCatalogItemForReceiptLine(name, catalogItems);
        lines.push({
          rawText: rawLine,
          name,
          quantity: 1,
          unitPriceCents: priceCents,
          lineTotalCents: priceCents,
          matchedCatalogItemId: match.catalogItemId,
          confidence: match.confidence,
        });
        pendingNameLine = null;
        continue;
      }
    }

    // Otherwise, if the line looks like a standalone product name (text with letters, no price),
    // remember it in case the very next line is a quantity/weight detail line.
    if (/^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9\s/.,-]{2,}$/.test(line) && !/\d{1,5}[.,]\d{2}/.test(line)) {
      pendingNameLine = line;
    } else {
      pendingNameLine = null;
    }
  }

  const sumOfLinesCents = lines.reduce((sum, item) => sum + item.lineTotalCents, 0);
  const netLinesCents = Math.max(0, sumOfLinesCents - discountsCents);
  const totalMismatchCents =
    detectedTotalCents !== undefined
      ? detectedTotalCents - netLinesCents
      : undefined;

  return {
    storeName,
    date,
    detectedTotalCents,
    sumOfLinesCents,
    discountsCents,
    netLinesCents,
    totalMismatchCents,
    lines,
    atQrMetadata,
  };
}
