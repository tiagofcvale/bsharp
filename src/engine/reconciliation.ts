import { addDaysISO, diffDaysISO, type ISODateString } from '@/domain/dates';
import type {
  Basket,
  PlannedItem,
  RecurringRule,
  Transaction,
} from '@/domain/models';
import { multiplyCents, type Cents } from '@/domain/money';
import type { NormalizedCsvRow } from './csvParser';
import { calculateBasketSubtotalCents } from './forecast';
import { expandRecurringRules } from './recurrence';

export type ReconciliationActionKind =
  | 'import-new'
  | 'settle-recurring'
  | 'complete-basket'
  | 'purchase-planned-item'
  | 'skip';

export type ReconciliationConfidence = 'high' | 'medium' | 'none';

export type DuplicateStatus = 'none' | 'exact-hash' | 'possible-duplicate';

export type ReconciliationCandidate =
  | {
      kind: 'settle-recurring';
      targetKey: string;
      ruleId: string;
      occurrenceDate: ISODateString;
      cycleKey: string;
      label: string;
      expectedCents: Cents;
      dateDiffDays: number;
      score: number;
    }
  | {
      kind: 'complete-basket';
      targetKey: string;
      basketId: string;
      targetDate: ISODateString;
      label: string;
      expectedCents: Cents;
      dateDiffDays: number;
      score: number;
    }
  | {
      kind: 'purchase-planned-item';
      targetKey: string;
      itemId: string;
      scheduledDate: ISODateString;
      label: string;
      expectedCents: Cents;
      dateDiffDays: number;
      score: number;
    };

export interface ReconciliationRow {
  row: NormalizedCsvRow;
  duplicateStatus: DuplicateStatus;
  duplicateOfTransactionId?: string;
  suggestedAction: ReconciliationActionKind;
  suggestedCandidate?: ReconciliationCandidate;
  confidence: ReconciliationConfidence;
  candidates: ReconciliationCandidate[];
}

export interface ReconciliationSummary {
  totalRows: number;
  exactDuplicates: number;
  possibleDuplicates: number;
  matchedRecurring: number;
  matchedBaskets: number;
  matchedPlannedItems: number;
  newTransactions: number;
}

export interface ReconciliationPlan {
  rows: ReconciliationRow[];
  summary: ReconciliationSummary;
}

export interface ReconciliationInput {
  rows: readonly NormalizedCsvRow[];
  existingTransactions: readonly Transaction[];
  recurringRules: readonly RecurringRule[];
  baskets: readonly Basket[];
  plannedItems: readonly PlannedItem[];
}

const DATE_WINDOW_DAYS = 3;
const DUPLICATE_DATE_WINDOW_DAYS = 1;
const RECURRING_TOLERANCE = 0.05;
const BASKET_TOLERANCE = 0.15;
const PLANNED_ITEM_TOLERANCE = 0.10;

function tokenize(text: string): Set<string> {
  const tokens = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 2);
  return new Set(tokens);
}

function descriptionOverlapScore(a: string, b: string): number {
  const tokensA = tokenize(a);
  const tokensB = tokenize(b);
  if (tokensA.size === 0 || tokensB.size === 0) {
    return 0;
  }
  let shared = 0;
  for (const token of tokensA) {
    if (tokensB.has(token)) {
      shared += 1;
    }
  }
  const unionSize = tokensA.size + tokensB.size - shared;
  return unionSize > 0 ? Math.round((shared / unionSize) * 15) : 0;
}

function computeCandidateScore(
  actualCents: Cents,
  expectedCents: Cents,
  tolerance: number,
  absDateDiffDays: number,
  rowDescription: string,
  targetLabel: string,
): number {
  const diffRatio =
    expectedCents > 0 ? Math.abs(actualCents - expectedCents) / expectedCents : 1;
  const clampedRatio = Math.min(1, tolerance > 0 ? diffRatio / tolerance : 1);
  // 60 points for exact amount, scaling smoothly down to 20 points at the tolerance boundary
  const amountScore = Math.round(60 - clampedRatio * 40);

  // Up to 25 points for date proximity
  const dateScore =
    absDateDiffDays === 0
      ? 25
      : absDateDiffDays === 1
        ? 20
        : absDateDiffDays === 2
          ? 14
          : 8;

  const textScore = descriptionOverlapScore(rowDescription, targetLabel);
  return amountScore + dateScore + textScore;
}

function isWithinTolerance(
  actualCents: Cents,
  expectedCents: Cents,
  tolerance: number,
): boolean {
  if (expectedCents <= 0) {
    return false;
  }
  return Math.abs(actualCents - expectedCents) <= Math.round(expectedCents * tolerance);
}

/**
 * Matches normalized CSV bank statement rows against existing transactions (for deduplication)
 * and unsettled recurring rules, planned baskets, and standalone planned items
 * (for Planned -> Actual reconciliation without double-counting).
 */
export function buildReconciliationPlan(
  input: ReconciliationInput,
): ReconciliationPlan {
  const {
    rows,
    existingTransactions,
    recurringRules,
    baskets,
    plannedItems,
  } = input;

  if (rows.length === 0) {
    return {
      rows: [],
      summary: {
        totalRows: 0,
        exactDuplicates: 0,
        possibleDuplicates: 0,
        matchedRecurring: 0,
        matchedBaskets: 0,
        matchedPlannedItems: 0,
        newTransactions: 0,
      },
    };
  }

  // Index existing transactions by externalHash for O(1) exact duplicate detection
  const txByHash = new Map<string, Transaction>();
  for (const tx of existingTransactions) {
    if (tx.externalHash) {
      txByHash.set(tx.externalHash, tx);
    }
  }

  const consumedPossibleDupTxIds = new Set<string>();

  // Pass 1: Duplicate Detection
  const draftRows: ReconciliationRow[] = rows.map((row) => {
    const exactMatch = txByHash.get(row.externalHash);
    if (exactMatch) {
      return {
        row,
        duplicateStatus: 'exact-hash',
        duplicateOfTransactionId: exactMatch.id,
        suggestedAction: 'skip',
        confidence: 'high',
        candidates: [],
      };
    }

    const fuzzyMatch = existingTransactions.find((tx) => {
      if (tx.type === 'adjustment') return false;
      if (consumedPossibleDupTxIds.has(tx.id)) return false;
      if (tx.type !== row.type || tx.amountCents !== row.amountCents) return false;
      return Math.abs(diffDaysISO(tx.date, row.date)) <= DUPLICATE_DATE_WINDOW_DAYS;
    });

    if (fuzzyMatch) {
      consumedPossibleDupTxIds.add(fuzzyMatch.id);
      return {
        row,
        duplicateStatus: 'possible-duplicate',
        duplicateOfTransactionId: fuzzyMatch.id,
        suggestedAction: 'skip',
        confidence: 'medium',
        candidates: [],
      };
    }

    return {
      row,
      duplicateStatus: 'none',
      suggestedAction: 'import-new',
      confidence: 'none',
      candidates: [],
    };
  });

  // Pass 2: Candidate generation for non-duplicate rows
  const nonDupRows = draftRows.filter((entry) => entry.duplicateStatus === 'none');
  if (nonDupRows.length > 0) {
    let minDate = nonDupRows[0].row.date;
    let maxDate = nonDupRows[0].row.date;
    for (const entry of nonDupRows) {
      if (entry.row.date < minDate) minDate = entry.row.date;
      if (entry.row.date > maxDate) maxDate = entry.row.date;
    }

    const windowStart = addDaysISO(minDate, -DATE_WINDOW_DAYS);
    const windowEnd = addDaysISO(maxDate, DATE_WINDOW_DAYS);

    const openRecurring = expandRecurringRules(recurringRules, windowStart, windowEnd, {
      includeSettled: false,
    });

    const openBaskets = baskets
      .filter((b) => b.status === 'planned')
      .map((basket) => ({
        basket,
        subtotalCents: calculateBasketSubtotalCents(basket.id, plannedItems, {
          activeOnly: true,
        }),
      }))
      .filter((entry) => entry.subtotalCents > 0);

    const openStandaloneItems = plannedItems
      .filter((it) => it.status === 'planned' && it.basketId === undefined)
      .map((item) => ({
        item,
        totalCents: multiplyCents(item.unitPriceCents, item.quantity),
      }))
      .filter((entry) => entry.totalCents > 0);

    // Collect all valid (rowIdx, candidate) pairs for global 1-to-1 greedy assignment
    interface ScoredEdge {
      draftIndex: number;
      candidate: ReconciliationCandidate;
    }
    const allEdges: ScoredEdge[] = [];

    for (let i = 0; i < draftRows.length; i += 1) {
      const entry = draftRows[i];
      if (entry.duplicateStatus !== 'none') continue;

      const { row } = entry;
      const candidates: ReconciliationCandidate[] = [];

      // 1. Recurring rule occurrences
      for (const occ of openRecurring) {
        if (occ.type !== row.type) continue;
        const absDiff = Math.abs(diffDaysISO(occ.date, row.date));
        if (absDiff > DATE_WINDOW_DAYS) continue;
        if (!isWithinTolerance(row.amountCents, occ.amountCents, RECURRING_TOLERANCE)) {
          continue;
        }
        const score = computeCandidateScore(
          row.amountCents,
          occ.amountCents,
          RECURRING_TOLERANCE,
          absDiff,
          row.description,
          occ.title,
        );
        candidates.push({
          kind: 'settle-recurring',
          targetKey: `rec:${occ.ruleId}:${occ.cycleKey}`,
          ruleId: occ.ruleId,
          occurrenceDate: occ.date,
          cycleKey: occ.cycleKey,
          label: occ.title,
          expectedCents: occ.amountCents,
          dateDiffDays: absDiff,
          score,
        });
      }

      // 2. Planned baskets (expenses only)
      if (row.type === 'expense') {
        for (const { basket, subtotalCents } of openBaskets) {
          const absDiff = Math.abs(diffDaysISO(basket.targetDate, row.date));
          if (absDiff > DATE_WINDOW_DAYS) continue;
          if (!isWithinTolerance(row.amountCents, subtotalCents, BASKET_TOLERANCE)) {
            continue;
          }
          const score = computeCandidateScore(
            row.amountCents,
            subtotalCents,
            BASKET_TOLERANCE,
            absDiff,
            row.description,
            basket.name,
          );
          candidates.push({
            kind: 'complete-basket',
            targetKey: `bsk:${basket.id}`,
            basketId: basket.id,
            targetDate: basket.targetDate,
            label: basket.name,
            expectedCents: subtotalCents,
            dateDiffDays: absDiff,
            score,
          });
        }

        // 3. Standalone planned items (expenses only)
        for (const { item, totalCents } of openStandaloneItems) {
          const absDiff = Math.abs(diffDaysISO(item.scheduledDate, row.date));
          if (absDiff > DATE_WINDOW_DAYS) continue;
          if (!isWithinTolerance(row.amountCents, totalCents, PLANNED_ITEM_TOLERANCE)) {
            continue;
          }
          const score = computeCandidateScore(
            row.amountCents,
            totalCents,
            PLANNED_ITEM_TOLERANCE,
            absDiff,
            row.description,
            item.name,
          );
          candidates.push({
            kind: 'purchase-planned-item',
            targetKey: `pln:${item.id}`,
            itemId: item.id,
            scheduledDate: item.scheduledDate,
            label: item.name,
            expectedCents: totalCents,
            dateDiffDays: absDiff,
            score,
          });
        }
      }

      candidates.sort((a, b) => b.score - a.score);
      entry.candidates = candidates;

      for (const candidate of candidates) {
        allEdges.push({ draftIndex: i, candidate });
      }
    }

    // Global 1-to-1 greedy assignment (highest score first)
    allEdges.sort((a, b) => b.candidate.score - a.candidate.score);
    const assignedRows = new Set<number>();
    const assignedTargets = new Set<string>();

    for (const edge of allEdges) {
      if (assignedRows.has(edge.draftIndex)) continue;
      if (assignedTargets.has(edge.candidate.targetKey)) continue;

      assignedRows.add(edge.draftIndex);
      assignedTargets.add(edge.candidate.targetKey);

      const entry = draftRows[edge.draftIndex];
      entry.suggestedAction = edge.candidate.kind;
      entry.suggestedCandidate = edge.candidate;
      entry.confidence = edge.candidate.score >= 75 ? 'high' : 'medium';
    }
  }

  const summary: ReconciliationSummary = {
    totalRows: draftRows.length,
    exactDuplicates: 0,
    possibleDuplicates: 0,
    matchedRecurring: 0,
    matchedBaskets: 0,
    matchedPlannedItems: 0,
    newTransactions: 0,
  };

  for (const entry of draftRows) {
    if (entry.duplicateStatus === 'exact-hash') {
      summary.exactDuplicates += 1;
    } else if (entry.duplicateStatus === 'possible-duplicate') {
      summary.possibleDuplicates += 1;
    } else if (entry.suggestedAction === 'settle-recurring') {
      summary.matchedRecurring += 1;
    } else if (entry.suggestedAction === 'complete-basket') {
      summary.matchedBaskets += 1;
    } else if (entry.suggestedAction === 'purchase-planned-item') {
      summary.matchedPlannedItems += 1;
    } else if (entry.suggestedAction === 'import-new') {
      summary.newTransactions += 1;
    }
  }

  return { rows: draftRows, summary };
}
