import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import { motion } from 'framer-motion';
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
import {
  AnimatedContent,
  BeeEmptyState,
  ConfirmDialog,
  MoneyDisplay,
} from '@/components/ui';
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
    <div className="space-y-8">
      {statusBanner && (
        <div
          role="status"
          className={`rounded-xl px-4 py-3 text-xs font-medium ${
            statusBanner.tone === 'error'
              ? 'bg-[#EF4444]/10 text-[#B91C1C] dark:text-[#F87171]'
              : 'bg-[#10B981]/10 text-[#047857] dark:text-[#34D399]'
          }`}
        >
          {statusBanner.message}
        </div>
      )}

      {/* Open Recurring Commitments Section */}
      <section>
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Recurring Commitments
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Despesas fixas e receitas projetadas automaticamente.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setEditingRule(null);
              setIsRuleModalOpen(true);
            }}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-[var(--brand-honey)] px-3 text-xs font-bold text-[#111111] transition hover:bg-[var(--brand-nectar)]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add Rule
          </button>
        </div>

        {recurringRules.length === 0 ? (
          <div className="mt-2">
            <BeeEmptyState
              compact
              title="Sem regras recorrentes"
              message="Adiciona o teu salário, renda ou despesas fixas para prever automaticamente o saldo."
            />
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-neutral-100 dark:divide-neutral-800/60">
            {recurringRules.map((rule, idx) => {
              const scheduleText =
                rule.frequency === 'monthly'
                  ? `Mensal · Dia ${rule.dayOfMonth ?? 1}`
                  : `Semanal · ${WEEKDAY_NAMES[rule.dayOfWeek ?? 0]}`;
              return (
                <AnimatedContent
                  key={rule.id}
                  as="li"
                  delay={Math.min(idx, 8) * 0.025}
                  className={`-mx-2 flex items-center justify-between gap-3 rounded-xl px-2 py-3 transition hover:bg-neutral-50/70 dark:hover:bg-neutral-900/40 ${
                    rule.active ? '' : 'opacity-55'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <span
                      className={`block truncate text-sm font-medium ${
                        rule.active
                          ? 'text-[var(--text-primary)]'
                          : 'line-through text-[var(--text-muted)]'
                      }`}
                    >
                      {rule.title}
                    </span>
                    <p className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                      {scheduleText}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <MoneyDisplay
                      cents={
                        rule.type === 'income' ? rule.amountCents : -rule.amountCents
                      }
                      showPlusSign={true}
                      tone={rule.type === 'income' ? 'positive' : 'default'}
                      className="text-sm font-semibold"
                    />

                    {/* Modern Toggle Switch */}
                    <button
                      type="button"
                      role="switch"
                      aria-checked={rule.active}
                      aria-label={`${rule.active ? 'Pause' : 'Resume'} ${rule.title}`}
                      onClick={() =>
                        void toggleRecurringRuleActive(rule.id, !rule.active)
                      }
                      className={`relative inline-flex h-6 w-10 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                        rule.active
                          ? 'bg-[var(--brand-honey)]'
                          : 'bg-neutral-200 dark:bg-neutral-800'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-xs transition-transform ${
                          rule.active ? 'translate-x-4.5' : 'translate-x-0.5'
                        }`}
                      />
                    </button>

                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingRule(rule);
                          setIsRuleModalOpen(true);
                        }}
                        aria-label={`Edit ${rule.title}`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)]/75 transition hover:bg-neutral-200/60 hover:text-[var(--text-primary)] dark:hover:bg-neutral-800"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingRule(rule)}
                        aria-label={`Delete ${rule.title}`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)]/75 transition hover:bg-neutral-200/60 hover:text-[var(--status-critical)] dark:hover:bg-neutral-800"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </AnimatedContent>
              );
            })}
          </ul>
        )}
      </section>

      {/* Open Horizon Occurrences Section */}
      {horizonOccurrences.length > 0 && (
        <section>
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Occurrences in Active Horizon
            </h3>
            <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
              até {horizonEndDate}
            </span>
          </div>
          <ul className="mt-2 divide-y divide-neutral-100 dark:divide-neutral-800/60">
            {horizonOccurrences.map((occ) => (
              <li
                key={`${occ.ruleId}-${occ.date}`}
                className="-mx-2 flex items-center justify-between gap-2 rounded-xl px-2 py-2.5 text-xs transition hover:bg-neutral-50/70 dark:hover:bg-neutral-900/40"
              >
                <div className="min-w-0">
                  <span className="font-medium text-[var(--text-primary)]">
                    {occ.title}
                  </span>
                  <span className="ml-2 font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                    {occ.date}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-2.5">
                  <MoneyDisplay
                    cents={
                      occ.type === 'income' ? occ.amountCents : -occ.amountCents
                    }
                    showPlusSign={true}
                    tone={occ.type === 'income' ? 'positive' : 'default'}
                    className="font-semibold"
                  />
                  {occ.isSettled ? (
                    <span className="inline-flex items-center gap-1 rounded-md bg-[#10B981]/10 px-2 py-1 text-[11px] font-medium text-[#047857] dark:text-[#34D399]">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      Settled
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        void settleRecurringOccurrence(occ.ruleId, occ.date)
                      }
                      className="h-7 rounded-lg border border-neutral-200 bg-white px-2.5 text-[11px] font-medium text-[var(--text-primary)] transition hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:bg-neutral-800"
                    >
                      {occ.type === 'income' ? 'Mark Received' : 'Mark Paid'}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Open Appearance & On-Device Storage Section */}
      <section className="border-t border-neutral-100 pt-6 dark:border-neutral-800/60">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">
          Appearance & Storage
        </h2>

        <div className="mt-3 divide-y divide-neutral-100 dark:divide-neutral-800/60">
          <div className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div>
              <p className="text-xs font-medium text-[var(--text-primary)]">Tema</p>
              <p className="text-[11px] text-[var(--text-muted)]">
                Beeswax Light ou Charcoal Dark
              </p>
            </div>
            <div className="inline-grid grid-cols-2 rounded-xl bg-neutral-100 p-1 dark:bg-neutral-900">
              <button
                type="button"
                aria-pressed={theme === 'light'}
                onClick={() => onSetTheme('light')}
                className={`relative inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors ${
                  theme === 'light'
                    ? 'font-semibold text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {theme === 'light' && (
                  <motion.span
                    layoutId="theme-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-lg bg-white shadow-2xs dark:bg-neutral-800"
                  />
                )}
                <Sun className="relative z-10 h-3.5 w-3.5" aria-hidden="true" />
                <span className="relative z-10">Light</span>
              </button>
              <button
                type="button"
                aria-pressed={theme === 'dark'}
                onClick={() => onSetTheme('dark')}
                className={`relative inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors ${
                  theme === 'dark'
                    ? 'font-semibold text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {theme === 'dark' && (
                  <motion.span
                    layoutId="theme-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-lg bg-white shadow-2xs dark:bg-neutral-800"
                  />
                )}
                <Moon className="relative z-10 h-3.5 w-3.5" aria-hidden="true" />
                <span className="relative z-10">Dark</span>
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 py-3 text-xs">
            <div className="flex items-center gap-2 text-[var(--text-muted)]">
              <ShieldCheck
                className="h-4 w-4 shrink-0 text-[var(--status-safe)]"
                aria-hidden="true"
              />
              <span>IndexedDB local</span>
            </div>
            <span className="font-medium text-[var(--text-primary)]">
              {storageStatus === 'persisted'
                ? 'Persistent'
                : storageStatus === 'not-persisted'
                  ? 'Standard'
                  : 'Browser Managed'}
            </span>
          </div>
        </div>
      </section>

      {/* Open Backups & Demo Mode Section */}
      <section className="border-t border-neutral-100 pt-6 dark:border-neutral-800/60">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">
          Backup Portability & Demo Mode
        </h2>
        <p className="mt-0.5 text-xs text-[var(--text-muted)]">
          Exporta ou restaura cópias .json dos teus dados locais.
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleExportBackup()}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3.5 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:bg-neutral-800"
          >
            <Download className="h-3.5 w-3.5 text-[var(--brand-honey-text)]" aria-hidden="true" />
            Export .json Backup
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3.5 text-xs font-medium text-[var(--text-primary)] transition hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:bg-neutral-800"
          >
            <Upload className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
            Import .json Backup
          </button>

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
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3.5 text-xs font-medium text-[var(--text-muted)] transition hover:bg-neutral-50 hover:text-[var(--text-primary)] dark:border-neutral-800 dark:bg-neutral-900 dark:hover:bg-neutral-800"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Load Demo Mode
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => void handleImportFileChange(e)}
            className="hidden"
          />
        </div>
      </section>

      {/* Open Discreet Danger Zone */}
      <section className="border-t border-neutral-100 pt-6 dark:border-neutral-800/60">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Limpar dados locais
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Remove permanentemente todos os registos guardados neste dispositivo.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setConfirmResetOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#EF4444]/35 px-3.5 text-xs font-semibold text-[var(--status-critical)] transition hover:bg-[#EF4444]/8"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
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
