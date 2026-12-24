import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  CheckCircle2,
  Download,
  Moon,
  Pencil,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  buildBackupFilename,
  deleteRecurringRule,
  exportDatabaseToBackupJson,
  importBackupIntoDatabase,
  loadDemoModeData,
  parseAndValidateBackupJson,
  resetAllDatabaseData,
  settleRecurringOccurrence,
  toggleRecurringRuleActive,
  type BSharpBackupEnvelope,
  type StoragePersistenceStatus,
} from '@/db';
import { WEEKDAY_NAMES, type ISODateString } from '@/domain/dates';
import type { RecurringRule } from '@/domain/models';
import { formatCents } from '@/domain/money';
import { expandRecurringRules } from '@/engine/recurrence';
import type { AppTheme } from '@/hooks/useTheme';
import { ConfirmDialog, MoneyDisplay } from '@/components/ui';
import { RecurringRuleModal } from './RecurringRuleModal';

export interface SettingsViewProps {
  today: ISODateString;
  horizonEndDate: ISODateString;
  recurringRules: readonly RecurringRule[];
  theme: AppTheme;
  onSetTheme: (theme: AppTheme) => void;
  storageStatus: StoragePersistenceStatus;
  hasExistingData: boolean;
}

export function SettingsView({
  today,
  horizonEndDate,
  recurringRules,
  theme,
  onSetTheme,
  storageStatus,
  hasExistingData,
}: SettingsViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isRuleModalOpen, setIsRuleModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<RecurringRule | null>(null);
  const [deletingRule, setDeletingRule] = useState<RecurringRule | null>(null);

  const [pendingImport, setPendingImport] = useState<BSharpBackupEnvelope | null>(
    null,
  );
  const [confirmDemoOpen, setConfirmDemoOpen] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{
    tone: 'success' | 'error';
    message: string;
  } | null>(null);

  const horizonOccurrences = useMemo(
    () =>
      expandRecurringRules(recurringRules, today, horizonEndDate, {
        includeSettled: true,
      }),
    [recurringRules, today, horizonEndDate],
  );

  const handleExportBackup = async () => {
    try {
      const json = await exportDatabaseToBackupJson();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = buildBackupFilename();
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setStatusBanner({
        tone: 'success',
        message: 'Local .json backup exported successfully.',
      });
    } catch (err) {
      setStatusBanner({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Failed to export backup.',
      });
    }
  };

  const handleImportFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const validation = parseAndValidateBackupJson(text);
      if (!validation.ok) {
        setStatusBanner({ tone: 'error', message: validation.error });
        return;
      }
      setStatusBanner(null);
      setPendingImport(validation.envelope);
    } catch {
      setStatusBanner({
        tone: 'error',
        message: 'Could not read the selected backup file.',
      });
    }
  };

  return (
    <div className="space-y-4">
      {statusBanner && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-xs font-semibold ${
            statusBanner.tone === 'error'
              ? 'border-[#EF4444]/40 bg-[#EF4444]/10 text-[#B91C1C] dark:text-[#F87171]'
              : 'border-[#10B981]/35 bg-[#10B981]/10 text-[#047857] dark:text-[#34D399]'
          }`}
        >
          {statusBanner.message}
        </div>
      )}

      {/* Recurring Commitments Management (US-03) */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Recurring Commitments
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Fixed bills & regular income projected automatically across your horizon.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setEditingRule(null);
              setIsRuleModalOpen(true);
            }}
            className="flex h-11 items-center gap-1.5 rounded-xl bg-[var(--brand-honey)] px-3.5 text-xs font-bold text-[#0F0F12] transition hover:bg-[var(--brand-nectar)]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Rule
          </button>
        </div>

        {recurringRules.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-[var(--border-subtle)] p-4 text-center text-xs text-[var(--text-muted)]">
            No recurring rules yet. Add your salary, rent, or weekly expenses so B#
            forecasts them automatically.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-[var(--border-subtle)]">
            {recurringRules.map((rule) => {
              const scheduleText =
                rule.frequency === 'monthly'
                  ? `Monthly · Day ${rule.dayOfMonth ?? 1}`
                  : `Weekly · ${WEEKDAY_NAMES[rule.dayOfWeek ?? 0]}`;

              return (
                <li
                  key={rule.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`truncate text-sm font-semibold ${
                          rule.active
                            ? 'text-[var(--text-primary)]'
                            : 'line-through text-[var(--text-muted)]'
                        }`}
                      >
                        {rule.title}
                      </span>
                      {!rule.active && (
                        <span className="rounded-md bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
                          Paused
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[var(--text-muted)]">{scheduleText}</p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <MoneyDisplay
                      cents={
                        rule.type === 'income' ? rule.amountCents : -rule.amountCents
                      }
                      showPlusSign={true}
                      tone={rule.type === 'income' ? 'positive' : 'default'}
                      className="mr-1 text-sm font-bold"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        void toggleRecurringRuleActive(rule.id, !rule.active)
                      }
                      className="h-10 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-semibold text-[var(--text-primary)]"
                    >
                      {rule.active ? 'Pause' : 'Resume'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingRule(rule);
                        setIsRuleModalOpen(true);
                      }}
                      aria-label={`Edit ${rule.title}`}
                      className="flex h-10 w-10 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingRule(rule)}
                      aria-label={`Delete ${rule.title}`}
                      className="flex h-10 w-10 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--status-critical)]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {/* Horizon Occurrences Settlement (US-03 Double-Counting Prevention) */}
        {horizonOccurrences.length > 0 && (
          <div className="mt-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Occurrences in Active Horizon (up to {horizonEndDate})
            </h3>
            <ul className="mt-2 space-y-2">
              {horizonOccurrences.map((occ) => (
                <li
                  key={`${occ.ruleId}-${occ.date}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--bg-surface)] px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-semibold text-[var(--text-primary)]">
                      {occ.title}
                    </span>
                    <span className="ml-2 font-mono tabular-nums text-[var(--text-muted)]">
                      {occ.date}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <MoneyDisplay
                      cents={
                        occ.type === 'income' ? occ.amountCents : -occ.amountCents
                      }
                      showPlusSign={true}
                      tone={occ.type === 'income' ? 'positive' : 'default'}
                      className="font-bold"
                    />
                    {occ.isSettled ? (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-[#10B981]/15 px-2.5 py-1 font-semibold text-[#047857] dark:text-[#34D399]">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Settled
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          void settleRecurringOccurrence(occ.ruleId, occ.date)
                        }
                        className="h-9 rounded-lg bg-[var(--brand-honey)] px-2.5 font-bold text-[#0F0F12] transition hover:bg-[var(--brand-nectar)]"
                      >
                        {occ.type === 'income' ? 'Mark Received' : 'Mark Paid'}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Appearance & Storage Durability */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">
          Appearance & On-Device Storage
        </h2>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onSetTheme('light')}
            className={`flex h-12 items-center justify-center gap-2 rounded-xl border text-xs font-bold transition ${
              theme === 'light'
                ? 'border-[var(--brand-honey)] bg-[var(--brand-honey)] text-[#0F0F12]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)]'
            }`}
          >
            <Sun className="h-4 w-4" aria-hidden="true" />
            Beeswax Light (Default)
          </button>
          <button
            type="button"
            onClick={() => onSetTheme('dark')}
            className={`flex h-12 items-center justify-center gap-2 rounded-xl border text-xs font-bold transition ${
              theme === 'dark'
                ? 'border-[var(--brand-honey)] bg-[var(--brand-honey)] text-[#0F0F12]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)]'
            }`}
          >
            <Moon className="h-4 w-4" aria-hidden="true" />
            Charcoal Dark
          </button>
        </div>

        <div className="mt-3 flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-xs text-[var(--text-muted)]">
          <ShieldCheck
            className="h-4 w-4 shrink-0 text-[var(--status-safe)]"
            aria-hidden="true"
          />
          <span>
            100% Local IndexedDB · Storage durability:{' '}
            <strong className="text-[var(--text-primary)]">
              {storageStatus === 'persisted'
                ? 'Protected (Persistent)'
                : storageStatus === 'not-persisted'
                  ? 'Standard Browser Storage'
                  : 'Browser Managed'}
            </strong>
          </span>
        </div>
      </section>

      {/* Local .json Backup & Portfolio Demo Mode (ADR-04, US-09) */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">
          Backup Portability & Demo Mode
        </h2>
        <p className="mt-0.5 text-xs text-[var(--text-muted)]">
          Export or restore versioned .json snapshots, or load sample data to explore B#.
        </p>

        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => void handleExportBackup()}
            className="flex h-12 items-center justify-center gap-2 rounded-xl bg-[var(--brand-honey)] px-4 text-xs font-bold text-[#0F0F12] transition hover:bg-[var(--brand-nectar)]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Export .json Backup
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex h-12 items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 text-xs font-bold text-[var(--text-primary)] transition hover:opacity-90"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            Import .json Backup
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => void handleImportFileChange(e)}
            className="hidden"
          />
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => {
              if (hasExistingData) {
                setConfirmDemoOpen(true);
              } else {
                void loadDemoModeData(today).then(() =>
                  setStatusBanner({
                    tone: 'success',
                    message: 'Demo Mode dataset loaded.',
                  }),
                );
              }
            }}
            className="flex h-12 items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 text-xs font-bold text-[var(--brand-honey-text)] transition hover:opacity-90"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            Load Demo Mode
          </button>

          <button
            type="button"
            onClick={() => setConfirmResetOpen(true)}
            className="flex h-12 items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 text-xs font-bold text-[var(--status-critical)] transition hover:opacity-90"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Reset All Local Data
          </button>
        </div>
      </section>

      <RecurringRuleModal
        isOpen={isRuleModalOpen}
        onClose={() => {
          setIsRuleModalOpen(false);
          setEditingRule(null);
        }}
        editingRule={editingRule}
      />

      <ConfirmDialog
        isOpen={deletingRule !== null}
        title="Delete Recurring Rule?"
        description={
          deletingRule
            ? `Remove "${deletingRule.title}" from future forecasts? Past logged transactions remain intact.`
            : ''
        }
        confirmLabel="Delete Rule"
        tone="danger"
        onCancel={() => setDeletingRule(null)}
        onConfirm={() => {
          if (deletingRule) {
            void deleteRecurringRule(deletingRule.id);
          }
          setDeletingRule(null);
        }}
      />

      <ConfirmDialog
        isOpen={pendingImport !== null}
        title="Overwrite Local Data with Backup?"
        description={
          pendingImport
            ? `Restore backup from ${pendingImport.exportedAt} (Wallet: ${formatCents(
                pendingImport.data.wallet.currentBalanceCents,
              )}, ${pendingImport.data.transactions.length} transactions, ${
                pendingImport.data.catalogItems.length
              } catalog items)? Current device data will be replaced.`
            : ''
        }
        confirmLabel="Restore Backup"
        onCancel={() => setPendingImport(null)}
        onConfirm={() => {
          if (pendingImport) {
            void importBackupIntoDatabase(pendingImport).then(() =>
              setStatusBanner({
                tone: 'success',
                message: 'Backup restored successfully.',
              }),
            );
          }
          setPendingImport(null);
        }}
      />

      <ConfirmDialog
        isOpen={confirmDemoOpen}
        title="Load Demo Mode Dataset?"
        description="Loading the sample dataset will replace your current local records. Export a .json backup first if you want to keep them."
        confirmLabel="Load Demo Data"
        onCancel={() => setConfirmDemoOpen(false)}
        onConfirm={() => {
          setConfirmDemoOpen(false);
          void loadDemoModeData(today).then(() =>
            setStatusBanner({
              tone: 'success',
              message: 'Demo Mode dataset loaded.',
            }),
          );
        }}
      />

      <ConfirmDialog
        isOpen={confirmResetOpen}
        title="Reset All Local Data?"
        description="This permanently clears your wallet, transactions, recurring bills, catalog, and planned baskets from this browser."
        confirmLabel="Clear Everything"
        tone="danger"
        onCancel={() => setConfirmResetOpen(false)}
        onConfirm={() => {
          setConfirmResetOpen(false);
          void resetAllDatabaseData().then(() =>
            setStatusBanner({
              tone: 'success',
              message: 'All local data has been reset to a clean slate.',
            }),
          );
        }}
      />
    </div>
  );
}
