import { useState, type FormEvent } from 'react';
import { saveRecurringRule } from '@/db';
import { WEEKDAY_NAMES } from '@/domain/dates';
import type { RecurringFrequency, RecurringRule } from '@/domain/models';
import { centsToInputString, parseCurrencyToCents, type Cents } from '@/domain/money';
import { BottomSheet, CurrencyInput } from '@/components/ui';

export interface RecurringRuleModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingRule?: RecurringRule | null;
}

export function RecurringRuleModal(props: RecurringRuleModalProps) {
  if (!props.isOpen) {
    return null;
  }
  return <RecurringRuleForm {...props} />;
}

function RecurringRuleForm({ onClose, editingRule }: RecurringRuleModalProps) {
  const isEditing = Boolean(editingRule);

  const [title, setTitle] = useState(editingRule?.title ?? '');
  const [type, setType] = useState<'expense' | 'income'>(
    editingRule?.type ?? 'expense',
  );
  const [amountRaw, setAmountRaw] = useState(() =>
    editingRule ? centsToInputString(editingRule.amountCents) : '',
  );
  const [amountCents, setAmountCents] = useState<Cents | null>(
    editingRule ? editingRule.amountCents : null,
  );
  const [frequency, setFrequency] = useState<RecurringFrequency>(
    editingRule?.frequency ?? 'monthly',
  );
  const [dayOfMonth, setDayOfMonth] = useState<number>(
    editingRule?.dayOfMonth ?? 1,
  );
  const [dayOfWeek, setDayOfWeek] = useState<number>(
    editingRule?.dayOfWeek ?? 1,
  );
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Enter a title (e.g., Monthly Salary, Rent, Gym).');
      return;
    }

    const parsed =
      amountCents ??
      parseCurrencyToCents(amountRaw, { allowNegative: false, allowZero: false });
    if (parsed === null || parsed <= 0) {
      setError('Enter an amount greater than €0.00.');
      return;
    }

    setIsSaving(true);
    try {
      await saveRecurringRule({
        id: editingRule?.id,
        title: cleanTitle,
        type,
        amountCents: parsed,
        frequency,
        dayOfMonth: frequency === 'monthly' ? dayOfMonth : undefined,
        dayOfWeek: frequency === 'weekly' ? dayOfWeek : undefined,
        active: editingRule?.active ?? true,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save recurring rule.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <BottomSheet
      isOpen={true}
      onClose={onClose}
      title={isEditing ? 'Edit Recurring Commitment' : 'New Recurring Commitment'}
      subtitle="Automatically projected whenever your planning horizon spans its date (US-03)."
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="grid grid-cols-2 gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-1">
          <button
            type="button"
            onClick={() => setType('expense')}
            className={`h-11 rounded-lg text-xs font-bold transition ${
              type === 'expense'
                ? 'bg-[var(--brand-honey)] text-[#0F0F12]'
                : 'text-[var(--text-muted)]'
            }`}
          >
            Fixed Expense (−)
          </button>
          <button
            type="button"
            onClick={() => setType('income')}
            className={`h-11 rounded-lg text-xs font-bold transition ${
              type === 'income'
                ? 'bg-[var(--status-safe)] text-white'
                : 'text-[var(--text-muted)]'
            }`}
          >
            Recurring Income (+)
          </button>
        </div>

        <div>
          <label
            htmlFor="rec-title"
            className="mb-1.5 block text-xs font-semibold text-[var(--text-muted)]"
          >
            Title
          </label>
          <input
            id="rec-title"
            type="text"
            autoFocus={true}
            placeholder={type === 'income' ? 'e.g. Monthly Salary' : 'e.g. Apartment Rent'}
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (error) setError(null);
            }}
            className="h-12 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 text-sm text-[var(--text-primary)] focus:border-[var(--brand-honey)] focus:outline-none"
          />
        </div>

        <CurrencyInput
          label="Amount"
          value={amountRaw}
          allowNegative={false}
          allowZero={false}
          onValueChange={(raw, parsed) => {
            setAmountRaw(raw);
            setAmountCents(parsed);
            if (error) setError(null);
          }}
        />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="rec-frequency"
              className="mb-1.5 block text-xs font-semibold text-[var(--text-muted)]"
            >
              Frequency
            </label>
            <select
              id="rec-frequency"
              value={frequency}
              onChange={(e) => setFrequency(e.target.value as RecurringFrequency)}
              className="h-12 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--brand-honey)] focus:outline-none"
            >
              <option value="monthly">Monthly</option>
              <option value="weekly">Weekly</option>
            </select>
          </div>

          {frequency === 'monthly' ? (
            <div>
              <label
                htmlFor="rec-day-of-month"
                className="mb-1.5 block text-xs font-semibold text-[var(--text-muted)]"
              >
                Day of Month (1–31)
              </label>
              <input
                id="rec-day-of-month"
                type="number"
                min={1}
                max={31}
                value={dayOfMonth}
                onChange={(e) =>
                  setDayOfMonth(Math.min(31, Math.max(1, Number(e.target.value) || 1)))
                }
                className="h-12 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 font-mono text-sm tabular-nums text-[var(--text-primary)] focus:border-[var(--brand-honey)] focus:outline-none"
              />
            </div>
          ) : (
            <div>
              <label
                htmlFor="rec-day-of-week"
                className="mb-1.5 block text-xs font-semibold text-[var(--text-muted)]"
              >
                Weekday
              </label>
              <select
                id="rec-day-of-week"
                value={dayOfWeek}
                onChange={(e) => setDayOfWeek(Number(e.target.value))}
                className="h-12 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--brand-honey)] focus:outline-none"
              >
                {WEEKDAY_NAMES.map((dayName, idx) => (
                  <option key={dayName} value={idx}>
                    {dayName}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {frequency === 'monthly' && dayOfMonth >= 29 && (
          <p className="text-xs text-[var(--text-muted)]">
            Short-month rule: Days 29–31 automatically clamp onto the last valid day of
            shorter months (e.g., Feb 28/29 or day 30).
          </p>
        )}

        {error && (
          <p role="alert" className="text-xs font-medium text-[var(--status-critical)]">
            {error}
          </p>
        )}

        <div className="flex gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="h-12 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 text-sm font-semibold text-[var(--text-primary)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="h-12 flex-1 rounded-xl bg-[var(--brand-honey)] px-4 text-sm font-bold text-[#0F0F12] transition hover:bg-[var(--brand-nectar)] disabled:opacity-50"
          >
            {isEditing ? 'Update Rule' : 'Save Rule'}
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}
