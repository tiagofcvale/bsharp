import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FileText,
  Plus,
  ReceiptText,
  Upload,
} from 'lucide-react';
import {
  commitReceiptImport,
  type CommitReceiptImportResult,
  type ReceiptImportLineInput,
} from '@/db';
import type { ISODateString } from '@/domain/dates';
import type { Basket, CatalogItem } from '@/domain/models';
import {
  centsToInputString,
  formatCents,
  multiplyCents,
  parseCurrencyToCents,
  type Cents,
} from '@/domain/money';
import { parseReceiptText, type ParsedReceipt } from '@/engine';
import {
  extractReceiptTextFromFile,
  type ReceiptExtractionProgress,
} from '@/services';
import {
  BeeLoader,
  BottomSheet,
  CurrencyInput,
  HexCheckbox,
  MoneyDisplay,
} from '@/components/ui';

export interface ReceiptImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  today: ISODateString;
  catalogItems: readonly CatalogItem[];
  plannedBaskets: readonly Basket[];
  onImported?: (result: CommitReceiptImportResult) => void;
  commitReceipt?: typeof commitReceiptImport;
}

type Step = 'input' | 'review' | 'done';

interface EditableReceiptRow {
  id: string;
  selected: boolean;
  name: string;
  quantityRaw: string;
  unitPriceRaw: string;
  matchedCatalogItemId: string;
}

const INPUT_CLASS =
  'h-9 w-full rounded-xl border border-neutral-200 bg-white px-3 text-xs text-[var(--text-primary)] transition focus:border-amber-500 focus:ring-2 focus:ring-amber-500/30 focus:outline-none dark:border-neutral-800 dark:bg-neutral-900';

export function ReceiptImportModal(props: ReceiptImportModalProps) {
  return (
    <BottomSheet
      isOpen={props.isOpen}
      onClose={props.onClose}
      title="Import Digital Receipt"
      subtitle="Extract line-item prices from a PDF, text, or photo receipt into your local catalog."
    >
      {props.isOpen && <ReceiptImportWizard {...props} />}
    </BottomSheet>
  );
}

function ReceiptImportWizard({
  onClose,
  today,
  catalogItems,
  plannedBaskets,
  onImported,
  commitReceipt = commitReceiptImport,
}: ReceiptImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [step, setStep] = useState<Step>('input');
  const [pastedText, setPastedText] = useState('');
  const [extractionProgress, setExtractionProgress] =
    useState<ReceiptExtractionProgress | null>(null);

  const [parsedMeta, setParsedMeta] = useState<ParsedReceipt | null>(null);
  const [storeName, setStoreName] = useState('');
  const [receiptDate, setReceiptDate] = useState<ISODateString>(today);
  const [rows, setRows] = useState<EditableReceiptRow[]>([]);

  const [logExpense, setLogExpense] = useState(false);
  const [receiptTotalRaw, setReceiptTotalRaw] = useState('');
  const [receiptTotalCents, setReceiptTotalCents] = useState<Cents | null>(null);
  const [reconcileBasketId, setReconcileBasketId] = useState('');

  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [commitResult, setCommitResult] =
    useState<CommitReceiptImportResult | null>(null);

  const loadParsedReceipt = (rawText: string) => {
    const parsed = parseReceiptText(rawText, catalogItems);
    setParsedMeta(parsed);
    setStoreName(parsed.storeName ?? '');
    setReceiptDate(parsed.date ?? today);

    const editable: EditableReceiptRow[] = parsed.lines.map((line, idx) => ({
      id: `rcpt-row-${idx}`,
      selected: true,
      name: line.name,
      quantityRaw: String(line.quantity),
      unitPriceRaw: centsToInputString(line.unitPriceCents),
      matchedCatalogItemId: line.matchedCatalogItemId ?? '',
    }));
    setRows(editable);

    const initialTotal = parsed.detectedTotalCents ?? parsed.netLinesCents;
    setReceiptTotalRaw(initialTotal > 0 ? centsToInputString(initialTotal) : '');
    setReceiptTotalCents(initialTotal > 0 ? initialTotal : null);
    setError(null);
    setStep('review');
  };

  const handleFileSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setError(null);
    setExtractionProgress({
      stage: 'reading',
      progress: 0.05,
      label: `Opening ${file.name}…`,
    });
    try {
      const extracted = await extractReceiptTextFromFile(file, (info) =>
        setExtractionProgress(info),
      );
      if (!extracted.rawText.trim()) {
        setError('No readable text was found in this receipt file.');
        return;
      }
      setPastedText(extracted.rawText);
      loadParsedReceipt(extracted.rawText);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to extract receipt text.',
      );
    } finally {
      setExtractionProgress(null);
    }
  };

  const handleParsePastedText = () => {
    if (!pastedText.trim()) {
      setError('Paste receipt text or upload a PDF/photo receipt first.');
      return;
    }
    loadParsedReceipt(pastedText);
  };

  const handleAddEmptyRow = () => {
    setRows((prev) => [
      ...prev,
      {
        id: `rcpt-row-manual-${Date.now()}`,
        selected: true,
        name: '',
        quantityRaw: '1',
        unitPriceRaw: '',
        matchedCatalogItemId: '',
      },
    ]);
  };

  const selectedSummary = useMemo(() => {
    let selectedCount = 0;
    let totalCents = 0;

    for (const row of rows) {
      if (!row.selected) continue;
      const qty = Number(row.quantityRaw.replace(',', '.'));
      const price = parseCurrencyToCents(row.unitPriceRaw, { allowNegative: false });
      if (row.name.trim() && Number.isFinite(qty) && qty > 0 && price !== null) {
        selectedCount += 1;
        totalCents += multiplyCents(price, qty);
      }
    }

    return { selectedCount, totalCents };
  }, [rows]);

  const handleCommit = async () => {
    const validItems: ReceiptImportLineInput[] = [];
    for (const row of rows) {
      if (!row.selected) continue;
      const cleanName = row.name.trim();
      const qty = Number(row.quantityRaw.replace(',', '.'));
      const unitCents = parseCurrencyToCents(row.unitPriceRaw, {
        allowNegative: false,
      });
      if (!cleanName || !Number.isFinite(qty) || qty <= 0 || unitCents === null) {
        setError('Check selected rows: every item needs a name, quantity > 0, and valid price.');
        return;
      }
      validItems.push({
        name: cleanName,
        quantity: qty,
        unitPriceCents: unitCents,
        matchedCatalogItemId: row.matchedCatalogItemId || undefined,
      });
    }

    if (validItems.length === 0) {
      setError('Select at least one valid item to import.');
      return;
    }

    let finalTotal: Cents | undefined;
    if (logExpense) {
      const parsedTotal =
        receiptTotalCents ??
        parseCurrencyToCents(receiptTotalRaw, {
          allowNegative: false,
          allowZero: false,
        });
      if (parsedTotal === null || parsedTotal <= 0) {
        setError('Enter a valid receipt total greater than €0.00 to log the expense.');
        return;
      }
      finalTotal = parsedTotal;
    }

    setIsSaving(true);
    setError(null);
    try {
      const result = await commitReceipt({
        items: validItems,
        storeName: storeName.trim() || undefined,
        date: receiptDate,
        logExpenseTransaction: logExpense,
        finalReceiptTotalCents: finalTotal,
        reconcileBasketId: logExpense && reconcileBasketId ? reconcileBasketId : undefined,
      });
      setCommitResult(result);
      onImported?.(result);
      setStep('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save receipt items.');
    } finally {
      setIsSaving(false);
    }
  };

  if (step === 'done' && commitResult) {
    return (
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-2xl border border-[#10B981]/30 bg-[#10B981]/10 p-4">
          <CheckCircle2
            className="mt-0.5 h-5 w-5 shrink-0 text-[#047857] dark:text-[#34D399]"
            aria-hidden="true"
          />
          <div className="space-y-1 text-xs">
            <p className="font-semibold text-[var(--text-primary)]">
              Receipt synced to Local Catalog
            </p>
            <p className="text-[var(--text-muted)]">
              {commitResult.catalogCreatedCount} new catalog items created ·{' '}
              {commitResult.catalogUpdatedCount} existing items updated with price
              history.
            </p>
            {commitResult.loggedTransactionId && (
              <p className="font-medium text-[var(--text-primary)]">
                Actual expense logged to your wallet
                {commitResult.reconciledBasketId ? ' and planned basket marked completed.' : '.'}
              </p>
            )}
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-xl bg-[var(--brand-honey)] px-5 text-sm font-bold text-[#111111] transition hover:bg-[var(--brand-nectar)]"
          >
            Done
          </button>
        </div>
      </div>
    );
  }

  if (step === 'review') {
    const mismatch = parsedMeta?.totalMismatchCents;

    return (
      <div className="space-y-4">
        {/* Store & Date metadata */}
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label
              htmlFor="rcpt-store"
              className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]"
            >
              Store (optional)
            </label>
            <input
              id="rcpt-store"
              type="text"
              placeholder="e.g. Continente"
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label
              htmlFor="rcpt-date"
              className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]"
            >
              Receipt Date
            </label>
            <input
              id="rcpt-date"
              type="date"
              value={receiptDate}
              onChange={(e) => setReceiptDate(e.target.value)}
              className={`${INPUT_CLASS} font-mono tabular-nums`}
            />
          </div>
        </div>

        {/* Mismatch warning if detected receipt total != sum of extracted lines */}
        {parsedMeta?.detectedTotalCents !== undefined &&
          mismatch !== undefined &&
          Math.abs(mismatch) > 0 && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-300/70 bg-amber-50/70 px-3 py-2 text-[11px] text-[#B45309] dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-[#FBBF24]">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                Detected receipt total ({formatCents(parsedMeta.detectedTotalCents)})
                differs from extracted lines ({formatCents(parsedMeta.netLinesCents)})
                by {formatCents(Math.abs(mismatch))}. Review or add missing items below.
              </span>
            </div>
          )}

        {/* Extracted Line Items Editor */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[var(--text-primary)]">
              Extracted Items ({selectedSummary.selectedCount} selected ·{' '}
              <MoneyDisplay
                cents={selectedSummary.totalCents}
                className="font-semibold"
              />
              )
            </span>
            <button
              type="button"
              onClick={handleAddEmptyRow}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[var(--brand-honey-text)] hover:bg-amber-50 dark:hover:bg-neutral-800"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              Add Line
            </button>
          </div>

          {rows.length === 0 ? (
            <p className="rounded-xl border border-neutral-200/80 px-3 py-4 text-center text-xs text-[var(--text-muted)] dark:border-neutral-800">
              No product lines were automatically detected. Click &ldquo;Add Line&rdquo; or go back to adjust the receipt text.
            </p>
          ) : (
            <ul className="max-h-64 space-y-2 overflow-y-auto pr-0.5">
              {rows.map((row) => (
                <li
                  key={row.id}
                  className={`space-y-2 rounded-xl border border-neutral-200/80 p-2.5 dark:border-neutral-800 ${
                    row.selected ? '' : 'opacity-55'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <HexCheckbox
                      checked={row.selected}
                      ariaLabel={`Include ${row.name || 'item'}`}
                      onChange={(checked) =>
                        setRows((prev) =>
                          prev.map((r) =>
                            r.id === row.id ? { ...r, selected: checked } : r,
                          ),
                        )
                      }
                    />
                    <input
                      type="text"
                      aria-label="Item name"
                      placeholder="Product name"
                      value={row.name}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((r) =>
                            r.id === row.id ? { ...r, name: e.target.value } : r,
                          ),
                        )
                      }
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label={`Quantity for ${row.name || 'item'}`}
                      placeholder="Qty"
                      value={row.quantityRaw}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((r) =>
                            r.id === row.id
                              ? { ...r, quantityRaw: e.target.value }
                              : r,
                          ),
                        )
                      }
                      className={`${INPUT_CLASS} font-mono tabular-nums`}
                    />
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label={`Unit price for ${row.name || 'item'}`}
                      placeholder="Price €"
                      value={row.unitPriceRaw}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((r) =>
                            r.id === row.id
                              ? { ...r, unitPriceRaw: e.target.value }
                              : r,
                          ),
                        )
                      }
                      className={`${INPUT_CLASS} font-mono tabular-nums`}
                    />
                    <select
                      aria-label={`Catalog link for ${row.name || 'item'}`}
                      value={row.matchedCatalogItemId}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((r) =>
                            r.id === row.id
                              ? { ...r, matchedCatalogItemId: e.target.value }
                              : r,
                          ),
                        )
                      }
                      className={INPUT_CLASS}
                    >
                      <option value="">+ New catalog item</option>
                      {catalogItems.map((c) => (
                        <option key={c.id} value={c.id}>
                          Link: {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Optional: Also log total as Expense / Reconcile Planned Basket */}
        <div className="space-y-3 rounded-xl border border-neutral-200/80 bg-neutral-50/70 p-3 dark:border-neutral-800 dark:bg-neutral-900/50">
          <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-[var(--text-primary)]">
            <HexCheckbox
              checked={logExpense}
              ariaLabel="Also log receipt total as an actual Expense"
              onChange={setLogExpense}
            />
            Also log receipt total as an actual Expense
          </label>

          {logExpense && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <CurrencyInput
                label="Final Receipt Total"
                value={receiptTotalRaw}
                allowNegative={false}
                allowZero={false}
                onValueChange={(raw, parsed) => {
                  setReceiptTotalRaw(raw);
                  setReceiptTotalCents(parsed);
                }}
              />
              {plannedBaskets.length > 0 && (
                <div>
                  <label
                    htmlFor="rcpt-reconcile-basket"
                    className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
                  >
                    Reconcile Planned Basket
                  </label>
                  <select
                    id="rcpt-reconcile-basket"
                    value={reconcileBasketId}
                    onChange={(e) => setReconcileBasketId(e.target.value)}
                    className="h-11 w-full rounded-xl border border-neutral-200 bg-white px-3 text-xs text-[var(--text-primary)] dark:border-neutral-800 dark:bg-neutral-900"
                  >
                    <option value="">None (standalone expense)</option>
                    {plannedBaskets.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.targetDate})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium text-[var(--status-critical)]">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => setStep('input')}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-medium text-[var(--text-muted)] transition hover:bg-neutral-100 hover:text-[var(--text-primary)] dark:hover:bg-neutral-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back
          </button>
          <button
            type="button"
            disabled={isSaving || selectedSummary.selectedCount === 0}
            onClick={() => void handleCommit()}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--brand-honey)] px-5 text-xs font-bold text-[#111111] transition hover:bg-[var(--brand-nectar)] disabled:opacity-50"
          >
            {isSaving
              ? 'Saving…'
              : `Sync ${selectedSummary.selectedCount} Items`}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.txt,application/pdf,text/plain,image/*"
        aria-label="Upload digital receipt file"
        onChange={(e) => void handleFileSelected(e)}
        className="hidden"
      />

      {extractionProgress ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-neutral-200/80 py-8 dark:border-neutral-800">
          <BeeLoader label={extractionProgress.label} />
        </div>
      ) : (
        <>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-amber-300 bg-amber-50/50 px-4 py-4 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--brand-honey)] hover:bg-amber-50 dark:border-neutral-700 dark:bg-neutral-900/50 dark:hover:border-amber-500/60"
          >
            <Upload className="h-4 w-4 text-[var(--brand-honey-text)]" aria-hidden="true" />
            <span>Upload Digital Receipt (PDF, Photo, or .txt)</span>
          </button>

          <div className="relative flex items-center py-1">
            <div className="flex-1 border-t border-neutral-200 dark:border-neutral-800" />
            <span className="px-2.5 text-[11px] font-medium text-[var(--text-muted)]">
              or paste receipt text
            </span>
            <div className="flex-1 border-t border-neutral-200 dark:border-neutral-800" />
          </div>

          <div>
            <label
              htmlFor="rcpt-paste-text"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)]"
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              Receipt Text
            </label>
            <textarea
              id="rcpt-paste-text"
              rows={5}
              placeholder={'CONTINENTE\nLEITE MIMOSA 1L  2 x 1,09  2,18\nPAO DE FORMA  1,85\nTOTAL  4,03'}
              value={pastedText}
              onChange={(e) => {
                setPastedText(e.target.value);
                if (error) setError(null);
              }}
              className="w-full rounded-xl border border-neutral-200 bg-white p-3 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/60 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/30 focus:outline-none dark:border-neutral-800 dark:bg-neutral-900"
            />
          </div>
        </>
      )}

      {error && (
        <p role="alert" className="text-xs font-medium text-[var(--status-critical)]">
          {error}
        </p>
      )}

      <div className="flex items-center justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={onClose}
          className="h-10 rounded-xl px-4 text-sm font-medium text-[var(--text-muted)] transition hover:bg-neutral-100 hover:text-[var(--text-primary)] dark:hover:bg-neutral-800"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={Boolean(extractionProgress) || !pastedText.trim()}
          onClick={handleParsePastedText}
          className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--brand-honey)] px-5 text-xs font-bold text-[#111111] transition hover:bg-[var(--brand-nectar)] disabled:opacity-50"
        >
          <ReceiptText className="h-3.5 w-3.5" aria-hidden="true" />
          Extract Items
        </button>
      </div>
    </div>
  );
}
