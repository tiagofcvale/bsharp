import { useMemo, useState } from 'react';
import { CheckCircle2, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  deleteRecurringRule,
  settleRecurringOccurrence,
  toggleRecurringRuleActive,
} from '@/db';
import { WEEKDAY_NAMES, type ISODateString } from '@/domain/dates';
import type { RecurringRule } from '@/domain/models';
import { expandRecurringRules } from '@/engine/recurrence';
import {
  AnimatedContent,
  BeeEmptyState,
  ConfirmDialog,
  HexSwitch,
  MoneyDisplay,
} from '@/components/ui';
import { RecurringRuleModal } from './RecurringRuleModal';

export interface SettingsViewProps {
  today: ISODateString;
  horizonEndDate: ISODateString;
  recurringRules: readonly RecurringRule[];
}

export function SettingsView({
  today,
  horizonEndDate,
  recurringRules,
}: SettingsViewProps) {
  const [isRuleModalOpen, setIsRuleModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<RecurringRule | null>(null);
  const [deletingRule, setDeletingRule] = useState<RecurringRule | null>(null);

  const horizonOccurrences = useMemo(
    () =>
      expandRecurringRules(recurringRules, today, horizonEndDate, {
        includeSettled: true,
      }),
    [recurringRules, today, horizonEndDate],
  );

  return (
    <div className="space-y-8">
      {/* Open Recurring Commitments Section */}
      <section>
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-base font-bold tracking-tight text-[var(--text-primary)]">
            <span
              className="h-4 w-1 rounded-full bg-[var(--brand-honey)]"
              aria-hidden="true"
            />
            Recurring Commitments
          </h2>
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
    </div>
  );
}
