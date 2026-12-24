import { useState } from 'react';
import { motion } from 'framer-motion';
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
import {
  AnimatedContent,
  BeeEmptyState,
  BorderBeam,
  ConfirmDialog,
  CountUpMoney,
  HexStatusBadge,
  HoneycombPattern,
  MoneyDisplay,
} from '@/components/ui';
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
  { preset: '7d', label: '7 dias' },
  { preset: '14d', label: '14 dias' },
  { preset: '30d', label: '30 dias' },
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
    <div className="space-y-8">
      {/* Single Focal Block: Saldo atual + Safe-to-Spend */}
      <section className="relative overflow-hidden rounded-2xl border border-neutral-200/80 bg-neutral-50 p-5 dark:border-neutral-800 dark:bg-neutral-900/60">
        <HoneycombPattern />

        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-[var(--text-muted)]">
                Saldo atual
              </span>
              <button
                type="button"
                onClick={() => setIsWalletModalOpen(true)}
                aria-label="Edit Wallet"
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-muted)] transition hover:bg-neutral-200/60 hover:text-[var(--text-primary)] dark:hover:bg-neutral-800"
              >
                <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
                Editar
              </button>
            </div>
            <p className="mt-1 text-3xl font-bold tracking-tight">
              <CountUpMoney cents={wallet.currentBalanceCents} />
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Reserva:{' '}
              <MoneyDisplay
                cents={wallet.safetyBufferCents}
                className="font-medium text-[var(--text-primary)]"
              />
            </p>
          </div>

          <div className="flex items-center gap-2">
            {isCleanSlate && (
              <button
                type="button"
                onClick={() => void loadDemoModeData(today)}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3 text-xs font-medium text-[var(--text-muted)] transition hover:bg-neutral-50 hover:text-[var(--text-primary)] dark:border-neutral-800 dark:bg-neutral-900 dark:hover:bg-neutral-800"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Demo
              </button>
            )}
            <div
              className={`relative rounded-xl ${
                transactions.length === 0 ? 'p-[1.5px]' : ''
              }`}
            >
              <BorderBeam
                active={transactions.length === 0}
                borderWidth={1.5}
                duration={3.8}
              />
              <button
                type="button"
                onClick={() => {
                  setEditingTx(null);
                  setIsTxModalOpen(true);
                }}
                className="relative inline-flex h-10 items-center gap-1.5 rounded-[10.5px] bg-[var(--brand-honey)] px-3.5 text-xs font-bold text-[#111111] transition hover:bg-[var(--brand-nectar)]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Transação
              </button>
            </div>
          </div>
        </div>

        {/* Safe-to-Spend highlight integrated inside the focal block */}
        <div className="relative mt-5 flex flex-wrap items-end justify-between gap-3 border-t border-neutral-200/70 pt-4 dark:border-neutral-800/70">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="text-xs font-medium text-[var(--text-muted)]">
                Safe-to-Spend
              </span>
              <HexStatusBadge level={forecast.riskLevel} dotOnly />
            </div>
            <div className="mt-1 flex items-baseline gap-2.5">
              <CountUpMoney
                cents={forecast.safeToSpendCents}
                tone={
                  forecast.riskLevel === 'critical'
                    ? 'negative'
                    : forecast.riskLevel === 'warning'
                      ? 'honey'
                      : 'positive'
                }
                className="text-2xl font-bold tracking-tight"
              />
              <span className="text-xs text-[var(--text-muted)]">
                <CountUpMoney
                  cents={forecast.dailySafeToSpendCents}
                  tone="muted"
                  className="font-medium"
                />{' '}
                / dia
              </span>
            </div>
          </div>

          <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
            {forecast.dayCount} dias
          </span>
        </div>
      </section>

      {/* Open Borderless Forecast Chart Section */}
      <section>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Horizonte de previsão"
            className="inline-grid w-full grid-cols-4 rounded-xl bg-neutral-100 p-1 sm:w-auto dark:bg-neutral-900"
          >
            {HORIZON_OPTIONS.map(({ preset, label }) => {
              const active = horizonPreset === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectHorizonPreset(preset)}
                  className={`relative h-8 rounded-lg px-3 text-xs font-medium transition-colors ${
                    active
                      ? 'font-semibold text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="horizon-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-lg bg-white shadow-2xs dark:bg-neutral-800"
                    />
                  )}
                  <span className="relative z-10">{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {horizonPreset === 'custom' && (
          <div className="mt-3 flex items-center gap-2">
            <label
              htmlFor="custom-horizon-end"
              className="text-xs font-medium text-[var(--text-muted)]"
            >
              Até:
            </label>
            <input
              id="custom-horizon-end"
              type="date"
              min={today}
              value={customEndDate}
              onChange={(e) => onChangeCustomEndDate(e.target.value)}
              className="h-9 flex-1 rounded-lg border border-neutral-200 bg-white px-3 font-mono text-xs tabular-nums text-[var(--text-primary)] dark:border-neutral-800 dark:bg-neutral-900"
            />
          </div>
        )}

        {/* Daily Projected Balance Chart */}
        <div className="mt-4">
          <FlightPathChart
            days={forecast.days}
            safetyBufferCents={wallet.safetyBufferCents}
            lowestBalanceCents={forecast.lowestBalanceCents}
            lowestBalanceDate={forecast.lowestBalanceDate}
          />
        </div>

        {/* Discreet Minimum & Ending Balance summary line */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 pt-3 text-xs text-[var(--text-muted)] dark:border-neutral-800/60">
          <div className="flex items-center gap-1.5">
            <span>Mínimo:</span>
            <MoneyDisplay
              cents={forecast.lowestBalanceCents}
              tone={
                forecast.riskLevel === 'critical'
                  ? 'negative'
                  : forecast.riskLevel === 'warning'
                    ? 'honey'
                    : 'default'
              }
              className="font-semibold"
            />
            <span className="font-mono text-[11px] tabular-nums">
              ({forecast.lowestBalanceDate})
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span>Final:</span>
            <MoneyDisplay
              cents={forecast.endingBalanceCents}
              className="font-semibold"
            />
          </div>
        </div>
      </section>

      {/* Open Borderless Recent Actual Transactions */}
      <section>
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Transações recentes
          </h2>
          <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
            {transactions.length}
          </span>
        </div>

        {transactions.length === 0 ? (
          <div className="mt-2">
            <BeeEmptyState
              compact
              title="Sem transações registadas"
              message="Adiciona uma despesa ou receita para começar a acompanhar o teu fluxo de caixa."
            />
          </div>
        ) : (
          <ul className="mt-3 divide-y divide-neutral-100 dark:divide-neutral-800/60">
            {transactions.slice(0, 15).map((tx, index) => {
              const signedCents =
                tx.type === 'expense' ? -tx.amountCents : tx.amountCents;

              return (
                <AnimatedContent
                  key={tx.id}
                  as="li"
                  delay={Math.min(index, 8) * 0.025}
                  className="-mx-2 flex items-center justify-between gap-3 rounded-xl px-2 py-3 transition hover:bg-neutral-50/70 dark:hover:bg-neutral-900/40"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                        signedCents >= 0
                          ? 'bg-[#10B981]/10 text-[#047857] dark:text-[#34D399]'
                          : 'bg-neutral-100 text-[var(--text-muted)] dark:bg-neutral-900'
                      }`}
                    >
                      {signedCents >= 0 ? (
                        <ArrowDownLeft className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[var(--text-primary)]">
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
                      className="text-sm font-semibold"
                    />
                    <div className="ml-1 flex items-center gap-0.5">
                      {tx.type !== 'adjustment' && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTx(tx);
                            setIsTxModalOpen(true);
                          }}
                          aria-label={`Edit ${tx.description}`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)]/75 transition hover:bg-neutral-200/60 hover:text-[var(--text-primary)] dark:hover:bg-neutral-800"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setDeletingTx(tx)}
                        aria-label={`Delete ${tx.description}`}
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
