import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  Save,
  Upload,
} from 'lucide-react';
import {
  commitCsvImportBatch,
  saveCsvProfile,
  type CommitCsvImportResult,
  type CsvImportDecision,
} from '@/db';
import type {
  Basket,
  CsvAmountMode,
  CsvDateFormat,
  CsvDecimalSeparator,
  CsvDelimiter,
  CsvImportProfile,
  PlannedItem,
  RecurringRule,
  Transaction,
} from '@/domain/models';
import { formatCents } from '@/domain/money';
import {
  buildReconciliationPlan,
  CSV_BUILTIN_PRESETS,
  detectCsvProfileConfig,
  parseBankStatementCsv,
  parseCsvMatrix,
  type CsvDetectionResult,
  type CsvProfileConfig,
  type ReconciliationRow,
} from '@/engine';
import { readStatementFileToCsvText } from '@/services';
import { BottomSheet, HexCheckbox, MoneyDisplay } from '@/components/ui';

export interface CsvImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  transactions: readonly Transaction[];
  recurringRules: readonly RecurringRule[];
  baskets: readonly Basket[];
  plannedItems: readonly PlannedItem[];
  csvProfiles: readonly CsvImportProfile[];
  onImported?: (result: CommitCsvImportResult) => void;
  commitBatch?: typeof commitCsvImportBatch;
  saveProfile?: typeof saveCsvProfile;
}

type WizardStep = 'upload' | 'review' | 'done';

const INPUT_CLASS =
  'h-10 w-full rounded-xl border border-neutral-200 bg-white px-3 text-xs text-[var(--text-primary)] transition focus:border-amber-500 focus:ring-2 focus:ring-amber-500/30 focus:outline-none dark:border-neutral-800 dark:bg-neutral-900';

export function CsvImportModal(props: CsvImportModalProps) {
  return (
    <BottomSheet
      isOpen={props.isOpen}
      onClose={props.onClose}
      title="Import Bank Statement (CSV / Excel)"
      subtitle="Parse .csv, .xls, or .xlsx bank exports locally and reconcile against planned items & recurring bills."
    >
      {props.isOpen && <CsvImportWizard {...props} />}
    </BottomSheet>
  );
}

function defaultDecisionKey(entry: ReconciliationRow): string {
  if (entry.suggestedAction === 'skip') return 'skip';
  if (entry.suggestedAction === 'import-new' || !entry.suggestedCandidate) {
    return 'import-new';
  }
  return entry.suggestedCandidate.targetKey;
}

function decisionFromKey(
  entry: ReconciliationRow,
  key: string,
): CsvImportDecision {
  if (key === 'skip') {
    return { action: 'skip', row: entry.row };
  }
  if (key === 'import-new') {
    return { action: 'import-new', row: entry.row };
  }
  const cand = entry.candidates.find((c) => c.targetKey === key);
  if (!cand) {
    return { action: 'import-new', row: entry.row };
  }
  if (cand.kind === 'settle-recurring') {
    return {
      action: 'settle-recurring',
      row: entry.row,
      ruleId: cand.ruleId,
      occurrenceDate: cand.occurrenceDate,
    };
  }
  if (cand.kind === 'complete-basket') {
    return {
      action: 'complete-basket',
      row: entry.row,
      basketId: cand.basketId,
    };
  }
  return {
    action: 'purchase-planned-item',
    row: entry.row,
    itemId: cand.itemId,
  };
}

function CsvImportWizard({
  onClose,
  transactions,
  recurringRules,
  baskets,
  plannedItems,
  csvProfiles,
  onImported,
  commitBatch = commitCsvImportBatch,
  saveProfile = saveCsvProfile,
}: CsvImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [step, setStep] = useState<WizardStep>('upload');
  const [fileName, setFileName] = useState<string>('');
  const [isReadingFile, setIsReadingFile] = useState<boolean>(false);
  const [rawText, setRawText] = useState<string>('');
  const [detection, setDetection] = useState<CsvDetectionResult | null>(null);
  const [config, setConfig] = useState<CsvProfileConfig>(
    CSV_BUILTIN_PRESETS[0].config,
  );
  const [selectedProfileId, setSelectedProfileId] = useState<string>('');
  const [profileNameDraft, setProfileNameDraft] = useState<string>('');
  const [profileSavedMsg, setProfileSavedMsg] = useState<string | null>(null);

  const [decisionKeys, setDecisionKeys] = useState<Record<number, string>>({});
  const [applyToWalletBalance, setApplyToWalletBalance] = useState<boolean>(true);
  const [isCommitting, setIsCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [commitResult, setCommitResult] = useState<CommitCsvImportResult | null>(
    null,
  );

  const handleLoadRawText = (text: string, label: string) => {
    setError(null);
    setProfileSavedMsg(null);
    setRawText(text);
    setFileName(label);
    const detected = detectCsvProfileConfig(text);
    setDetection(detected);
    setConfig(detected.config);
    setSelectedProfileId('');
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setIsReadingFile(true);
    setError(null);
    try {
      const result = await readStatementFileToCsvText(file);
      handleLoadRawText(result.csvText, result.fileName);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not read the selected bank statement file.',
      );
    } finally {
      setIsReadingFile(false);
    }
  };

  const handleApplyProfileOrPreset = (id: string) => {
    setSelectedProfileId(id);
    const saved = csvProfiles.find((p) => p.id === id);
    if (saved) {
      setConfig({
        delimiter: saved.delimiter,
        hasHeader: saved.hasHeader,
        skipRows: saved.skipRows,
        dateColumn: saved.dateColumn,
        dateFormat: saved.dateFormat,
        descriptionColumn: saved.descriptionColumn,
        amountMode: saved.amountMode,
        amountColumn: saved.amountColumn,
        debitColumn: saved.debitColumn,
        creditColumn: saved.creditColumn,
        decimalSeparator: saved.decimalSeparator,
        categoryColumn: saved.categoryColumn,
      });
      return;
    }
    const preset = CSV_BUILTIN_PRESETS.find((p) => p.id === id);
    if (preset) {
      setConfig(preset.config);
    }
  };

  const handleSaveProfile = async () => {
    const trimmed = profileNameDraft.trim();
    if (!trimmed) {
      setError('Enter a name to save this bank mapping profile.');
      return;
    }
    setError(null);
    try {
      const saved = await saveProfile({
        name: trimmed,
        ...config,
      });
      setSelectedProfileId(saved.id);
      setProfileNameDraft('');
      setProfileSavedMsg(`Saved profile "${saved.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save CSV profile.');
    }
  };

  const matrix = useMemo(
    () => (rawText ? parseCsvMatrix(rawText, config.delimiter) : []),
    [rawText, config.delimiter],
  );

  const tableRows = useMemo(
    () => matrix.slice(Math.max(0, config.skipRows)),
    [matrix, config.skipRows],
  );

  const columnLabels = useMemo(() => {
    const first = tableRows[0] ?? [];
    return first.map((cell, idx) =>
      config.hasHeader && cell ? `${cell} (Col ${idx + 1})` : `Column ${idx + 1}`,
    );
  }, [tableRows, config.hasHeader]);

  const previewRows = useMemo(() => {
    const data = config.hasHeader ? tableRows.slice(1) : tableRows;
    return data.slice(0, 5);
  }, [tableRows, config.hasHeader]);

  const parseResult = useMemo(
    () => (rawText ? parseBankStatementCsv(rawText, config) : null),
    [rawText, config],
  );

  const reconciliationPlan = useMemo(() => {
    if (!parseResult || parseResult.rows.length === 0) {
      return null;
    }
    return buildReconciliationPlan({
      rows: parseResult.rows,
      existingTransactions: transactions,
      recurringRules,
      baskets,
      plannedItems,
    });
  }, [parseResult, transactions, recurringRules, baskets, plannedItems]);

  const handleProceedToReview = () => {
    if (!reconciliationPlan) return;
    const initial: Record<number, string> = {};
    for (const entry of reconciliationPlan.rows) {
      initial[entry.row.rowIndex] = defaultDecisionKey(entry);
    }
    setDecisionKeys(initial);
    setError(null);
    setStep('review');
  };

  const activeDecisions = useMemo<CsvImportDecision[]>(() => {
    if (!reconciliationPlan) return [];
    return reconciliationPlan.rows.map((entry) => {
      const key =
        decisionKeys[entry.row.rowIndex] ?? defaultDecisionKey(entry);
      return decisionFromKey(entry, key);
    });
  }, [reconciliationPlan, decisionKeys]);

  const reviewStats = useMemo(() => {
    let newCount = 0;
    let reconciledCount = 0;
    let skippedCount = 0;
    let netDeltaCents = 0;

    for (const d of activeDecisions) {
      if (d.action === 'skip') {
        skippedCount += 1;
        continue;
      }
      if (d.action === 'import-new') {
        newCount += 1;
      } else {
        reconciledCount += 1;
      }
      netDeltaCents +=
        d.row.type === 'income' ? d.row.amountCents : -d.row.amountCents;
    }

    return {
      newCount,
      reconciledCount,
      skippedCount,
      activeCount: newCount + reconciledCount,
      netDeltaCents,
    };
  }, [activeDecisions]);

  const handleCommit = async () => {
    setIsCommitting(true);
    setError(null);
    try {
      const result = await commitBatch(activeDecisions, {
        applyToWalletBalance,
      });
      setCommitResult(result);
      onImported?.(result);
      setStep('done');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to import CSV batch.',
      );
    } finally {
      setIsCommitting(false);
    }
  };

  if (step === 'done' && commitResult) {
    const totalReconciled =
      commitResult.settledRecurringCount +
      commitResult.completedBasketsCount +
      commitResult.purchasedPlannedItemsCount;

    return (
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-2xl border border-[#10B981]/30 bg-[#10B981]/10 p-4">
          <CheckCircle2
            className="mt-0.5 h-5 w-5 shrink-0 text-[#047857] dark:text-[#34D399]"
            aria-hidden="true"
          />
          <div className="space-y-1 text-xs">
            <p className="font-semibold text-[var(--text-primary)]">
              Bank statement import complete
            </p>
            <p className="text-[var(--text-muted)]">
              {commitResult.importedNewCount} new transactions imported ·{' '}
              {totalReconciled} planned/recurring reconciled ·{' '}
              {commitResult.skippedCount} skipped.
            </p>
            <p className="font-mono tabular-nums text-[var(--text-primary)]">
              Net imported delta:{' '}
              <MoneyDisplay
                cents={commitResult.netBalanceDeltaCents}
                showPlusSign={true}
                className="font-semibold"
              />{' '}
              ({commitResult.appliedToWalletBalance
                ? 'applied to wallet balance'
                : 'historical only — wallet unchanged'})
            </p>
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

  if (step === 'review' && reconciliationPlan) {
    return (
      <div className="space-y-4">
        {/* Summary Pills */}
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl border border-neutral-200/80 bg-neutral-50/70 p-2.5 dark:border-neutral-800 dark:bg-neutral-900/60">
            <span className="block text-[10px] font-semibold uppercase text-[var(--text-muted)]">
              New
            </span>
            <span className="mt-0.5 block font-mono text-base font-bold tabular-nums text-[var(--text-primary)]">
              {reviewStats.newCount}
            </span>
          </div>
          <div className="rounded-xl border border-[#10B981]/30 bg-[#10B981]/8 p-2.5">
            <span className="block text-[10px] font-semibold uppercase text-[#047857] dark:text-[#34D399]">
              Reconciled
            </span>
            <span className="mt-0.5 block font-mono text-base font-bold tabular-nums text-[#047857] dark:text-[#34D399]">
              {reviewStats.reconciledCount}
            </span>
          </div>
          <div className="rounded-xl border border-neutral-200/80 bg-neutral-50/70 p-2.5 dark:border-neutral-800 dark:bg-neutral-900/60">
            <span className="block text-[10px] font-semibold uppercase text-[var(--text-muted)]">
              Skipped
            </span>
            <span className="mt-0.5 block font-mono text-base font-bold tabular-nums text-[var(--text-muted)]">
              {reviewStats.skippedCount}
            </span>
          </div>
        </div>

        {/* Per-row Reconciliation List */}
        <ul className="max-h-72 divide-y divide-neutral-100 overflow-y-auto rounded-xl border border-neutral-200/80 dark:divide-neutral-800 dark:border-neutral-800">
          {reconciliationPlan.rows.map((entry) => {
            const currentKey =
              decisionKeys[entry.row.rowIndex] ?? defaultDecisionKey(entry);
            const signedCents =
              entry.row.type === 'income'
                ? entry.row.amountCents
                : -entry.row.amountCents;

            return (
              <li
                key={entry.row.rowIndex}
                className={`space-y-2 p-3 text-xs ${
                  currentKey === 'skip' ? 'opacity-55' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-[var(--text-primary)]">
                      {entry.row.description}
                    </p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                      <span className="font-mono tabular-nums">{entry.row.date}</span>
                      {entry.row.category && (
                        <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-muted)] dark:bg-neutral-800">
                          {entry.row.category}
                        </span>
                      )}
                      {entry.duplicateStatus === 'exact-hash' && (
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#B45309] dark:text-[#FBBF24]">
                          Duplicate
                        </span>
                      )}
                      {entry.duplicateStatus === 'possible-duplicate' && (
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#B45309] dark:text-[#FBBF24]">
                          Possible duplicate
                        </span>
                      )}
                    </div>
                  </div>
                  <MoneyDisplay
                    cents={signedCents}
                    showPlusSign={true}
                    tone={signedCents > 0 ? 'positive' : 'default'}
                    className="shrink-0 font-semibold"
                  />
                </div>

                <select
                  aria-label={`Action for ${entry.row.description}`}
                  value={currentKey}
                  onChange={(e) =>
                    setDecisionKeys((prev) => ({
                      ...prev,
                      [entry.row.rowIndex]: e.target.value,
                    }))
                  }
                  className={INPUT_CLASS}
                >
                  <option value="skip">Skip row</option>
                  <option value="import-new">Import as new transaction</option>
                  {entry.candidates.map((cand) => (
                    <option key={cand.targetKey} value={cand.targetKey}>
                      {cand.kind === 'settle-recurring'
                        ? `Settle Recurring: ${cand.label} (${formatCents(cand.expectedCents)})`
                        : cand.kind === 'complete-basket'
                          ? `Complete Basket: ${cand.label} (${formatCents(cand.expectedCents)})`
                          : `Purchase Planned: ${cand.label} (${formatCents(cand.expectedCents)})`}
                    </option>
                  ))}
                </select>
              </li>
            );
          })}
        </ul>

        {/* Apply to Wallet Balance Toggle */}
        <div className="rounded-xl border border-neutral-200/80 bg-neutral-50/70 p-3 dark:border-neutral-800 dark:bg-neutral-900/50">
          <label className="flex cursor-pointer items-start gap-2.5 text-xs">
            <HexCheckbox
              checked={applyToWalletBalance}
              ariaLabel="Update current wallet balance by net imported delta"
              onChange={setApplyToWalletBalance}
            />
            <div>
              <span className="font-medium text-[var(--text-primary)]">
                Update current wallet balance (
                <MoneyDisplay
                  cents={reviewStats.netDeltaCents}
                  showPlusSign={true}
                  className="font-semibold"
                />
                )
              </span>
              <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                Uncheck if importing past statements when your current balance is
                already up to date.
              </p>
            </div>
          </label>
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium text-[var(--status-critical)]">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => setStep('upload')}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-medium text-[var(--text-muted)] transition hover:bg-neutral-100 hover:text-[var(--text-primary)] dark:hover:bg-neutral-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back
          </button>
          <button
            type="button"
            disabled={isCommitting || reviewStats.activeCount === 0}
            onClick={() => void handleCommit()}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--brand-honey)] px-5 text-xs font-bold text-[#111111] transition hover:bg-[var(--brand-nectar)] disabled:opacity-50"
          >
            {isCommitting
              ? 'Importing…'
              : `Confirm Import (${reviewStats.activeCount})`}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* File Upload Trigger */}
      <div>
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,.xls,.xlsx,.txt,text/csv,text/plain,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          aria-label="Upload bank statement file"
          onChange={(e) => void handleFileChange(e)}
          className="hidden"
        />
        <button
          type="button"
          disabled={isReadingFile}
          onClick={() => fileInputRef.current?.click()}
          className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-amber-300 bg-amber-50/50 px-4 py-4 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--brand-honey)] hover:bg-amber-50 disabled:opacity-60 dark:border-neutral-700 dark:bg-neutral-900/50 dark:hover:border-amber-500/60"
        >
          {isReadingFile ? (
            <span>Reading statement file…</span>
          ) : fileName ? (
            <>
              <FileSpreadsheet className="h-4 w-4 text-[var(--brand-honey-text)]" aria-hidden="true" />
              <span className="truncate">{fileName}</span>
            </>
          ) : (
            <>
              <Upload className="h-4 w-4 text-[var(--brand-honey-text)]" aria-hidden="true" />
              <span>Choose .csv, .xls, or .xlsx bank statement</span>
            </>
          )}
        </button>
      </div>

      {rawText && (
        <>
          {/* Smart Statement Classifier Summary */}
          {detection && (
            <div className="rounded-xl border border-amber-200/70 bg-amber-50/50 px-3 py-2 text-[11px] text-[var(--text-muted)] dark:border-neutral-800 dark:bg-neutral-900/60">
              <span className="font-semibold text-[var(--text-primary)]">
                Smart detection:
              </span>{' '}
              {detection.classification.transactions} transactions
              {detection.classification.metadata > 0
                ? ` · ${detection.classification.metadata} metadata skipped`
                : ''}
              {detection.classification.summary > 0
                ? ` · ${detection.classification.summary} summary/footer skipped`
                : ''}
              {detection.detectedBalanceColumn !== undefined
                ? ` · Balance column (#${detection.detectedBalanceColumn + 1}) ignored`
                : ''}
            </div>
          )}

          {/* Saved Profile / Preset Selector */}
          <div>
            <label
              htmlFor="csv-profile-select"
              className="mb-1 block text-xs font-medium text-[var(--text-muted)]"
            >
              Bank Format Profile / Preset
            </label>
            <select
              id="csv-profile-select"
              value={selectedProfileId}
              onChange={(e) => handleApplyProfileOrPreset(e.target.value)}
              className={INPUT_CLASS}
            >
              <option value="">Auto-detected mapping</option>
              {csvProfiles.length > 0 && (
                <optgroup label="Saved Profiles">
                  {csvProfiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Built-in Presets">
                {CSV_BUILTIN_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.name}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          {/* Core Format Controls */}
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label
                htmlFor="csv-delimiter"
                className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]"
              >
                Delimiter
              </label>
              <select
                id="csv-delimiter"
                value={config.delimiter}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    delimiter: e.target.value as CsvDelimiter,
                  }))
                }
                className={INPUT_CLASS}
              >
                <option value=";">Semicolon (;)</option>
                <option value=",">Comma (,)</option>
                <option value={'\t'}>Tab</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="csv-date-format"
                className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]"
              >
                Date Format
              </label>
              <select
                id="csv-date-format"
                value={config.dateFormat}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    dateFormat: e.target.value as CsvDateFormat,
                  }))
                }
                className={INPUT_CLASS}
              >
                <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                <option value="DD-MM-YYYY">DD-MM-YYYY</option>
                <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                <option value="MM/DD/YYYY">MM/DD/YYYY</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="csv-decimal"
                className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]"
              >
                Decimal
              </label>
              <select
                id="csv-decimal"
                value={config.decimalSeparator}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    decimalSeparator: e.target.value as CsvDecimalSeparator,
                  }))
                }
                className={INPUT_CLASS}
              >
                <option value=",">Comma (12,50)</option>
                <option value=".">Dot (12.50)</option>
              </select>
            </div>
          </div>

          {/* Column Mapping */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="csv-col-date"
                className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]"
              >
                Date Column
              </label>
              <select
                id="csv-col-date"
                value={config.dateColumn}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    dateColumn: Number(e.target.value),
                  }))
                }
                className={INPUT_CLASS}
              >
                {columnLabels.map((label, idx) => (
                  <option key={idx} value={idx}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="csv-col-desc"
                className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]"
              >
                Description Column
              </label>
              <select
                id="csv-col-desc"
                value={config.descriptionColumn}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    descriptionColumn: Number(e.target.value),
                  }))
                }
                className={INPUT_CLASS}
              >
                {columnLabels.map((label, idx) => (
                  <option key={idx} value={idx}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="csv-amount-mode"
                className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]"
              >
                Amount Mode
              </label>
              <select
                id="csv-amount-mode"
                value={config.amountMode}
                onChange={(e) => {
                  const nextMode = e.target.value as CsvAmountMode;
                  setConfig((prev) =>
                    nextMode === 'signed'
                      ? {
                          ...prev,
                          amountMode: 'signed',
                          amountColumn: prev.amountColumn ?? prev.debitColumn ?? 2,
                          debitColumn: undefined,
                          creditColumn: undefined,
                        }
                      : {
                          ...prev,
                          amountMode: 'split',
                          debitColumn: prev.debitColumn ?? prev.amountColumn ?? 2,
                          creditColumn:
                            prev.creditColumn ??
                            Math.min(3, Math.max(0, columnLabels.length - 1)),
                          amountColumn: undefined,
                        },
                  );
                }}
                className={INPUT_CLASS}
              >
                <option value="signed">Single Signed Column</option>
                <option value="split">Separate Debit / Credit</option>
              </select>
            </div>

            {config.amountMode === 'signed' ? (
              <div>
                <label
                  htmlFor="csv-col-amount"
                  className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]"
                >
                  Amount Column
                </label>
                <select
                  id="csv-col-amount"
                  value={config.amountColumn ?? 0}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      amountColumn: Number(e.target.value),
                    }))
                  }
                  className={INPUT_CLASS}
                >
                  {columnLabels.map((label, idx) => (
                    <option key={idx} value={idx}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <>
                <div>
                  <label
                    htmlFor="csv-col-debit"
                    className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]"
                  >
                    Debit (Expense) Column
                  </label>
                  <select
                    id="csv-col-debit"
                    value={config.debitColumn ?? 0}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        debitColumn: Number(e.target.value),
                      }))
                    }
                    className={INPUT_CLASS}
                  >
                    {columnLabels.map((label, idx) => (
                      <option key={idx} value={idx}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="csv-col-credit"
                    className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]"
                  >
                    Credit (Income) Column
                  </label>
                  <select
                    id="csv-col-credit"
                    value={config.creditColumn ?? 0}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        creditColumn: Number(e.target.value),
                      }))
                    }
                    className={INPUT_CLASS}
                  >
                    {columnLabels.map((label, idx) => (
                      <option key={idx} value={idx}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}
          </div>

          {/* Skip rows + Header toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text-primary)]">
              <HexCheckbox
                checked={config.hasHeader}
                ariaLabel="First row contains column headers"
                onChange={(checked) =>
                  setConfig((prev) => ({ ...prev, hasHeader: checked }))
                }
              />
              First row is header
            </label>

            <div className="flex items-center gap-2">
              <label
                htmlFor="csv-skip-rows"
                className="text-xs text-[var(--text-muted)]"
              >
                Skip top rows:
              </label>
              <input
                id="csv-skip-rows"
                type="number"
                min={0}
                max={20}
                value={config.skipRows}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    skipRows: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="h-8 w-16 rounded-lg border border-neutral-200 bg-white px-2 font-mono text-xs tabular-nums text-[var(--text-primary)] dark:border-neutral-800 dark:bg-neutral-900"
              />
            </div>
          </div>

          {/* Live 5-Row Preview + Parse Summary */}
          {parseResult && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--text-primary)]">
                  Preview ({parseResult.rows.length} valid rows
                  {parseResult.errors.length > 0
                    ? `, ${parseResult.errors.length} skipped`
                    : ''}
                  )
                </span>
              </div>

              {previewRows.length > 0 && (
                <div className="overflow-x-auto rounded-xl border border-neutral-200/80 dark:border-neutral-800">
                  <table className="w-full text-left font-mono text-[11px] tabular-nums">
                    <tbody>
                      {previewRows.map((cells, rIdx) => (
                        <tr
                          key={rIdx}
                          className="border-b border-neutral-100 last:border-b-0 dark:border-neutral-800/60"
                        >
                          {cells.slice(0, 5).map((cell, cIdx) => (
                            <td
                              key={cIdx}
                              className="max-w-28 truncate px-2 py-1.5 text-[var(--text-muted)]"
                            >
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {parseResult.rows.length === 0 && (
                <div className="flex items-center gap-2 rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-[#B45309] dark:text-[#FBBF24]">
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    No valid rows parsed yet. Adjust delimiter, date format, or
                    column mapping above.
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Save Profile Bar */}
          <div className="flex items-center gap-2 border-t border-neutral-100 pt-3 dark:border-neutral-800/70">
            <input
              type="text"
              placeholder="Save mapping as profile (e.g. My Bank)"
              value={profileNameDraft}
              onChange={(e) => setProfileNameDraft(e.target.value)}
              className={INPUT_CLASS}
            />
            <button
              type="button"
              onClick={() => void handleSaveProfile()}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3 text-xs font-medium text-[var(--text-primary)] transition hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:bg-neutral-800"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              Save Profile
            </button>
          </div>
          {profileSavedMsg && (
            <p className="text-xs font-medium text-[#047857] dark:text-[#34D399]">
              {profileSavedMsg}
            </p>
          )}
        </>
      )}

      {error && (
        <p role="alert" className="text-xs font-medium text-[var(--status-critical)]">
          {error}
        </p>
      )}

      <div className="flex items-center justify-end gap-2 pt-2">
        <button
          type="button"
          onClick={onClose}
          className="h-10 rounded-xl px-4 text-sm font-medium text-[var(--text-muted)] transition hover:bg-neutral-100 hover:text-[var(--text-primary)] dark:hover:bg-neutral-800"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={!parseResult || parseResult.rows.length === 0}
          onClick={handleProceedToReview}
          className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--brand-honey)] px-5 text-xs font-bold text-[#111111] transition hover:bg-[var(--brand-nectar)] disabled:opacity-50"
        >
          Review & Reconcile
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
