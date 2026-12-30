import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Fingerprint,
  KeyRound,
  Lock,
  Moon,
  Pencil,
  Plus,
  RotateCcw,
  ScanFace,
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
import type {
  Basket,
  CsvImportProfile,
  PlannedItem,
  RecurringRule,
  Transaction,
} from '@/domain/models';
import { formatCents } from '@/domain/money';
import { expandRecurringRules } from '@/engine/recurrence';
import type { PinLockController } from '@/hooks/usePinLock';
import type { AppTheme } from '@/hooks/useTheme';
import { OpenFactsAccountsSection } from './OpenFactsAccountsSection';
import {
  AnimatedContent,
  BeeEmptyState,
  ConfirmDialog,
  HexSwitch,
  MoneyDisplay,
} from '@/components/ui';
import { CsvImportModal } from '@/features/imports';
import { PinSetupModal, type PinSetupMode } from '@/features/security';
import { RecurringRuleModal } from './RecurringRuleModal';

export interface SettingsViewProps {
  today: ISODateString;
  horizonEndDate: ISODateString;
  recurringRules: readonly RecurringRule[];
  transactions?: readonly Transaction[];
  baskets?: readonly Basket[];
  plannedItems?: readonly PlannedItem[];
  csvProfiles?: readonly CsvImportProfile[];
  theme: AppTheme;
  onSetTheme: (theme: AppTheme) => void;
  reducedMotion?: boolean;
  onSetReducedMotion?: (enabled: boolean) => void;
  pinLock?: PinLockController;
  storageStatus: StoragePersistenceStatus;
  hasExistingData: boolean;
}

export function SettingsView({
  today,
  horizonEndDate,
  recurringRules,
  transactions = [],
  baskets = [],
  plannedItems = [],
  csvProfiles = [],
  theme,
  onSetTheme,
  reducedMotion = false,
  onSetReducedMotion,
  pinLock,
  storageStatus,
  hasExistingData,
}: SettingsViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isRuleModalOpen, setIsRuleModalOpen] = useState(false);
  const [isCsvModalOpen, setIsCsvModalOpen] = useState(false);
  const [pinModalMode, setPinModalMode] = useState<PinSetupMode | null>(null);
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
              Fixed expenses and income automatically projected into your forecast.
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
              title="No recurring rules"
              message="Add your salary, rent, or fixed bills to project your balance automatically."
            />
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-neutral-100 dark:divide-neutral-800/60">
            {recurringRules.map((rule, idx) => {
              const scheduleText =
                rule.frequency === 'monthly'
                  ? `Monthly · Day ${rule.dayOfMonth ?? 1}`
                  : `Weekly · ${WEEKDAY_NAMES[rule.dayOfWeek ?? 0]}`;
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

                    {/* Hexagonal B# Toggle Switch */}
                    <HexSwitch
                      checked={rule.active}
                      ariaLabel={`${rule.active ? 'Pause' : 'Resume'} ${rule.title}`}
                      onChange={(nextActive) =>
                        void toggleRecurringRuleActive(rule.id, nextActive)
                      }
                    />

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
              until {horizonEndDate}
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
              <p className="text-xs font-medium text-[var(--text-primary)]">Theme</p>
              <p className="text-[11px] text-[var(--text-muted)]">
                Beeswax Light or Charcoal Dark
              </p>
            </div>
            <div className="inline-grid grid-cols-2 rounded-xl bg-amber-100/60 p-1 dark:bg-neutral-900">
              <button
                type="button"
                aria-pressed={theme === 'light'}
                onClick={() => onSetTheme('light')}
                className={`relative inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors ${
                  theme === 'light'
                    ? 'bg-white font-semibold text-[var(--text-primary)] shadow-2xs dark:bg-neutral-800'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Light</span>
              </button>
              <button
                type="button"
                aria-pressed={theme === 'dark'}
                onClick={() => onSetTheme('dark')}
                className={`relative inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors ${
                  theme === 'dark'
                    ? 'bg-white font-semibold text-[var(--text-primary)] shadow-2xs dark:bg-neutral-800'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Dark</span>
              </button>
            </div>
          </div>

          {onSetReducedMotion && (
            <div className="flex items-center justify-between gap-3 py-3">
              <div>
                <p className="text-xs font-medium text-[var(--text-primary)]">
                  Reduce animations
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Instant transitions for smoother performance and accessibility
                </p>
              </div>
              <HexSwitch
                checked={reducedMotion}
                onChange={onSetReducedMotion}
                ariaLabel="Reduce animations"
              />
            </div>
          )}

          {pinLock && (
            <div className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <p className="text-xs font-medium text-[var(--text-primary)]">
                  PIN-Mode
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {pinLock.isEnabled
                    ? 'Active · Requires your 4–6 digit PIN every time you re-enter B#'
                    : 'Require a 4–6 digit PIN to protect balances and transactions'}
                </p>
              </div>
              {pinLock.isEnabled ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={pinLock.lockNow}
                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-[var(--brand-honey)] px-2.5 text-[11px] font-bold text-[#111111] transition hover:bg-[var(--brand-nectar)]"
                  >
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    Lock Now
                  </button>
                  <button
                    type="button"
                    onClick={() => setPinModalMode('change')}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 text-[11px] font-medium text-[var(--text-primary)] transition hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:bg-neutral-800"
                  >
                    <KeyRound className="h-3 w-3" aria-hidden="true" />
                    Change PIN
                  </button>
                  <button
                    type="button"
                    onClick={() => setPinModalMode('disable')}
                    className="inline-flex h-8 items-center rounded-lg px-2.5 text-[11px] font-medium text-[var(--status-critical)] transition hover:bg-[#EF4444]/8"
                  >
                    Disable
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setPinModalMode('enable')}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--brand-honey)] hover:bg-amber-50/60 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:bg-neutral-800"
                >
                  <Lock className="h-3.5 w-3.5 text-[var(--brand-honey-text)]" aria-hidden="true" />
                  Use PIN-Mode
                </button>
              )}
            </div>
          )}

          {pinLock && pinLock.isEnabled && pinLock.biometricSupported && (
            <div className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <p className="text-xs font-medium text-[var(--text-primary)]">
                  Biometric Unlock
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Choose Fingerprint or Face as your primary unlock method
                </p>
              </div>
              <div
                role="group"
                aria-label="Biometric unlock method"
                className="inline-grid grid-cols-3 rounded-xl bg-amber-100/60 p-1 dark:bg-neutral-900"
              >
                <button
                  type="button"
                  aria-pressed={pinLock.biometricMethod === 'none'}
                  onClick={() => {
                    if (pinLock.biometricMethod !== 'none') {
                      pinLock.disableBiometric();
                      setStatusBanner({
                        tone: 'success',
                        message: 'Biometric unlock disabled.',
                      });
                    }
                  }}
                  className={`inline-flex h-8 items-center justify-center rounded-lg px-2.5 text-xs font-medium transition-colors ${
                    pinLock.biometricMethod === 'none'
                      ? 'bg-white font-semibold text-[var(--text-primary)] shadow-2xs dark:bg-neutral-800'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Off
                </button>
                <button
                  type="button"
                  aria-pressed={pinLock.biometricMethod === 'fingerprint'}
                  onClick={() => {
                    if (pinLock.biometricMethod === 'fingerprint') return;
                    void pinLock.enableBiometric('fingerprint').then((res) => {
                      if (res.ok) {
                        setStatusBanner({
                          tone: 'success',
                          message: 'Fingerprint unlock enabled as primary method.',
                        });
                      } else if (!res.cancelled && res.error) {
                        setStatusBanner({ tone: 'error', message: res.error });
                      }
                    });
                  }}
                  className={`inline-flex h-8 items-center justify-center gap-1 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                    pinLock.biometricMethod === 'fingerprint'
                      ? 'bg-white font-semibold text-[var(--text-primary)] shadow-2xs dark:bg-neutral-800'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Fingerprint className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Fingerprint</span>
                </button>
                <button
                  type="button"
                  aria-pressed={pinLock.biometricMethod === 'face'}
                  onClick={() => {
                    if (pinLock.biometricMethod === 'face') return;
                    void pinLock.enableBiometric('face').then((res) => {
                      if (res.ok) {
                        setStatusBanner({
                          tone: 'success',
                          message: 'Face unlock enabled as primary method.',
                        });
                      } else if (!res.cancelled && res.error) {
                        setStatusBanner({ tone: 'error', message: res.error });
                      }
                    });
                  }}
                  className={`inline-flex h-8 items-center justify-center gap-1 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                    pinLock.biometricMethod === 'face'
                      ? 'bg-white font-semibold text-[var(--text-primary)] shadow-2xs dark:bg-neutral-800'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <ScanFace className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Face</span>
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 py-3 text-xs">
            <div className="flex items-center gap-2 text-[var(--text-muted)]">
              <ShieldCheck
                className="h-4 w-4 shrink-0 text-[var(--status-safe)]"
                aria-hidden="true"
              />
              <span>Local IndexedDB</span>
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

      {/* Optional Open Facts Accounts (Food, Beauty, Products) */}
      <OpenFactsAccountsSection />

      {/* Open Backups & Demo Mode Section */}
      <section className="border-t border-neutral-100 pt-6 dark:border-neutral-800/60">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">
          Backup Portability & Demo Mode
        </h2>
        <p className="mt-0.5 text-xs text-[var(--text-muted)]">
          Export or restore .json backups of your local data.
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setIsCsvModalOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--brand-honey)] px-3.5 text-xs font-bold text-[#111111] transition hover:bg-[var(--brand-nectar)]"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
            Import Bank Statement
          </button>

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
              Clear local data
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Permanently removes all records stored on this device.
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

      <CsvImportModal
        isOpen={isCsvModalOpen}
        onClose={() => setIsCsvModalOpen(false)}
        transactions={transactions}
        recurringRules={recurringRules}
        baskets={baskets}
        plannedItems={plannedItems}
        csvProfiles={csvProfiles}
        onImported={(res) =>
          setStatusBanner({
            tone: 'success',
            message: `Imported ${res.importedNewCount} transactions and reconciled ${
              res.settledRecurringCount +
              res.completedBasketsCount +
              res.purchasedPlannedItemsCount
            } items from CSV.`,
          })
        }
      />

      {pinLock && (
        <PinSetupModal
          isOpen={pinModalMode !== null}
          mode={pinModalMode ?? 'enable'}
          onClose={() => setPinModalMode(null)}
          onEnablePin={pinLock.enablePin}
          onChangePin={pinLock.changePin}
          onDisablePin={pinLock.disablePin}
          onCompleted={(message) =>
            setStatusBanner({ tone: 'success', message })
          }
        />
      )}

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
