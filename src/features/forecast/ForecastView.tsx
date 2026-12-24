import { useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Pencil,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { deleteTransaction, loadDemoModeData } from '@/db';
import type { ISODateString } from '@/domain/dates';
import type {
  HorizonPreset,
  Transaction,
  WalletSettings,
} from '@/domain/models';
import type { ForecastResult } from '@/engine/forecast';
import { ConfirmDialog, HexStatusBadge, MoneyDisplay } from '@/components/ui';
import { FlightPathChart } from './FlightPathChart';
import { TransactionModal } from './TransactionModal';
import { WalletSettingsModal } from './WalletSettingsModal';

export interface ForecastViewProps {
  today: ISODateString;
  wallet: WalletSettings;
  transactions: readonly Transaction[];
  forecast: ForecastResult;
  horizonPreset: HorizonPreset;
  customEndDate: ISODateString;
  onSelectHorizonPreset: (preset: HorizonPreset) => void;
  onChangeCustomEndDate: (endDate: ISODateString) => void;
  isCleanSlate: boolean;
}

const HORIZON_OPTIONS: ReadonlyArray<{ preset: HorizonPreset; label: string }> = [
  { preset: '7d', label: '7 Days' },
  { preset: '14d', label: '14 Days' },
  { preset: '30d', label: '30 Days' },
  { preset: 'custom', label: 'Custom' },
];

export function ForecastView({
  today,
  wallet,
  transactions,
  forecast,
  horizonPreset,
  customEndDate,
  onSelectHorizonPreset,
  onChangeCustomEndDate,
  isCleanSlate,
}: ForecastViewProps) {
  const [isWalletModalOpen, setIsWalletModalOpen] = useState(false);
  const [isTxModalOpen, setIsTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [deletingTx, setDeletingTx] = useState<Transaction | null>(null);

  return (
    <div className="space-y-4">
      {/* Hero Wallet Card with Subtle Honeycomb Motif */}
      <section className="relative overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs">
        <svg
          aria-hidden="true"
          viewBox="0 0 120 120"
          className="pointer-events-none absolute -top-6 -right-6 h-36 w-36 text-[var(--brand-honey)] opacity-[0.06]"
        >
          <polygon
            points="60,6 108,33 108,87 60,114 12,87 12,33"
            fill="currentColor"
          />
        </svg>

        <div className="relative flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Current Wallet Balance
            </span>
            <p className="mt-1 text-3xl font-extrabold tracking-tight">
              <MoneyDisplay cents={wallet.currentBalanceCents} />
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Hive Reserve (Safety Buffer):{' '}
              <MoneyDisplay
                cents={wallet.safetyBufferCents}
                className="font-semibold"
              />
            </p>
          </div>

          <button
            type="button"
            onClick={() => setIsWalletModalOpen(true)}
            className="flex h-11 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition hover:opacity-90"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            Edit Wallet
          </button>
        </div>

        <div className="relative mt-4 flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => {
              setEditingTx(null);
              setIsTxModalOpen(true);
            }}
            className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--brand-honey)] px-4 text-sm font-bold text-[#0F0F12] transition hover:bg-[var(--brand-nectar)]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Transaction
          </button>

          {isCleanSlate && (
            <button
              type="button"
              onClick={() => void loadDemoModeData(today)}
              className="flex h-12 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 text-xs font-bold text-[var(--brand-honey-text)] transition hover:opacity-90"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Try Demo Mode
            </button>
          )}
        </div>
      </section>

      {/* Horizon Selector (US-04) */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Planning Horizon ({forecast.dayCount}d)
          </span>
          <HexStatusBadge level={forecast.riskLevel} />
        </div>

        <div className="mt-2.5 grid grid-cols-4 gap-1.5">
          {HORIZON_OPTIONS.map(({ preset, label }) => {
            const active = horizonPreset === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => onSelectHorizonPreset(preset)}
                className={`h-11 rounded-xl text-xs font-bold transition ${
                  active
                    ? 'bg-[var(--brand-honey)] text-[#0F0F12]'
                    : 'border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {horizonPreset === 'custom' && (
          <div className="mt-3 flex items-center gap-2">
            <label
              htmlFor="custom-horizon-end"
              className="text-xs font-semibold text-[var(--text-muted)]"
            >
              End date:
            </label>
            <input
              id="custom-horizon-end"
              type="date"
              min={today}
              value={customEndDate}
              onChange={(e) => onChangeCustomEndDate(e.target.value)}
              className="h-11 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 font-mono text-xs tabular-nums text-[var(--text-primary)]"
            />
          </div>
        )}

        {/* 3 Headline Forecast KPIs (US-04) */}
        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Ending Balance
            </span>
            <p className="mt-1 text-lg font-extrabold">
              <MoneyDisplay cents={forecast.endingBalanceCents} />
            </p>
            <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
              on {forecast.endDate}
            </p>
          </div>

          <div
            className={`rounded-xl border p-3.5 ${
              forecast.riskLevel === 'critical'
                ? 'border-[#EF4444]/40 bg-[#EF4444]/10'
                : forecast.riskLevel === 'warning'
                  ? 'border-[#F59E0B]/45 bg-[#F59E0B]/10'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]'
            }`}
          >
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Lowest Balance (Trough)
            </span>
            <p className="mt-1 text-lg font-extrabold">
              <MoneyDisplay
                cents={forecast.lowestBalanceCents}
                tone={
                  forecast.riskLevel === 'critical'
                    ? 'negative'
                    : forecast.riskLevel === 'warning'
                      ? 'honey'
                      : 'default'
                }
              />
            </p>
            <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
              dip on {forecast.lowestBalanceDate}
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Safe-to-Spend
            </span>
            <p className="mt-1 text-lg font-extrabold">
              <MoneyDisplay cents={forecast.safeToSpendCents} tone="positive" />
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
              <MoneyDisplay cents={forecast.dailySafeToSpendCents} /> / day
            </p>
          </div>
        </div>

        {/* Daily Projected Balance Chart ("The Flight Path") */}
        <div className="mt-4">
          <FlightPathChart
            days={forecast.days}
            safetyBufferCents={wallet.safetyBufferCents}
            lowestBalanceCents={forecast.lowestBalanceCents}
          />
        </div>
      </section>

      {/* Recent Actual Transactions (US-02) */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-[var(--text-primary)]">
            Recent Actual Transactions
          </h2>
          <span className="text-xs text-[var(--text-muted)]">
            {transactions.length} total
          </span>
        </div>

        {transactions.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-[var(--border-subtle)] p-4 text-center text-xs text-[var(--text-muted)]">
            No actual transactions logged yet. Tap &ldquo;Add Transaction&rdquo; above to
            record an expense or income.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-[var(--border-subtle)]">
            {transactions.slice(0, 15).map((tx) => {
              const signedCents =
                tx.type === 'expense' ? -tx.amountCents : tx.amountCents;

              return (
                <li
                  key={tx.id}
                  className="flex items-center justify-between gap-3 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        signedCents >= 0
                          ? 'bg-[#10B981]/12 text-[#047857] dark:text-[#34D399]'
                          : 'bg-[var(--bg-elevated)] text-[var(--text-muted)]'
                      }`}
                    >
                      {signedCents >= 0 ? (
                        <ArrowDownLeft className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {tx.description}
                      </p>
                      <p className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                        {tx.date}
                        {tx.category ? ` · ${tx.category}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <MoneyDisplay
                      cents={signedCents}
                      showPlusSign={true}
                      tone={signedCents > 0 ? 'positive' : 'default'}
                      className="mr-1 text-sm font-bold"
                    />
                    {tx.type !== 'adjustment' && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTx(tx);
                          setIsTxModalOpen(true);
                        }}
                        aria-label={`Edit ${tx.description}`}
                        className="flex h-10 w-10 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDeletingTx(tx)}
                      aria-label={`Delete ${tx.description}`}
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
      </section>

      <WalletSettingsModal
        isOpen={isWalletModalOpen}
        onClose={() => setIsWalletModalOpen(false)}
        wallet={wallet}
      />

      <TransactionModal
        isOpen={isTxModalOpen}
        onClose={() => {
          setIsTxModalOpen(false);
          setEditingTx(null);
        }}
        today={today}
        editingTransaction={editingTx}
      />

      <ConfirmDialog
        isOpen={deletingTx !== null}
        title="Delete Transaction?"
        description={
          deletingTx
            ? `Remove "${deletingTx.description}"? Its effect on your wallet balance will be reversed automatically.`
            : ''
        }
        confirmLabel="Delete"
        tone="danger"
        onCancel={() => setDeletingTx(null)}
        onConfirm={() => {
          if (deletingTx) {
            void deleteTransaction(deletingTx.id);
          }
          setDeletingTx(null);
        }}
      />
    </div>
  );
}
