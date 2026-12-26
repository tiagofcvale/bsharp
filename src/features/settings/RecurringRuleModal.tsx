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

const INPUT_CLASS =
  'h-11 w-full rounded-xl border border-neutral-200 bg-white px-3.5 text-sm text-[var(--text-primary)] transition placeholder:text-[var(--text-muted)]/60 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/30 focus:outline-none dark:border-neutral-800 dark:bg-neutral-900';

export function RecurringRuleModal(props: RecurringRuleModalProps) {
  const isEditing = Boolean(props.editingRule);

  return (
    <BottomSheet
      isOpen={props.isOpen}
      onClose={props.onClose}
      title={isEditing ? 'Edit Recurring Commitment' : 'New Recurring Commitment'}
      subtitle="Automatically projected across your forecast horizon."
    >
      {props.isOpen && <RecurringRuleForm {...props} />}
    </BottomSheet>
  );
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
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-neutral-100 p-1 dark:bg-neutral-900">
        <button
          type="button"
          onClick={() => setType('expense')}
          className={`h-9 rounded-lg text-xs font-semibold transition ${
            type === 'expense'
              ? 'bg-white text-[var(--text-primary)] shadow-2xs dark:bg-neutral-800'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          Fixed Expense (−)
        </button>
        <button
          type="button"
          onClick={() => setType('income')}
          className={`h-9 rounded-lg text-xs font-semibold transition ${
            type === 'income'
              ? 'bg-[var(--status-safe)] text-white shadow-2xs'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          Recurring Income (+)
        </button>
      </div>

      <div>
        <label
          htmlFor="rec-title"
          className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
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
          className={INPUT_CLASS}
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

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label
            htmlFor="rec-frequency"
            className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
          >
            Frequency
          </label>
          <select
            id="rec-frequency"
            value={frequency}
            onChange={(e) => setFrequency(e.target.value as RecurringFrequency)}
            className={INPUT_CLASS}
          >
            <option value="monthly">Monthly</option>
            <option value="weekly">Weekly</option>
          </select>
        </div>

        {frequency === 'monthly' ? (
          <div>
            <label
              htmlFor="rec-day-of-month"
              className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
            >
              Day of Month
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
              className={`${INPUT_CLASS} font-mono tabular-nums`}
            />
          </div>
        ) : (
          <div>
            <label
              htmlFor="rec-day-of-week"
              className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
            >
              Weekday
            </label>
            <select
              id="rec-day-of-week"
              value={dayOfWeek}
              onChange={(e) => setDayOfWeek(Number(e.target.value))}
              className={INPUT_CLASS}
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
          In shorter months, this automatically clamps to the last day of the month.
        </p>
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
          type="submit"
          disabled={isSaving}
          className="h-10 rounded-xl bg-[var(--brand-honey)] px-5 text-sm font-bold text-[#111111] transition hover:bg-[var(--brand-nectar)] disabled:opacity-50"
        >
          {isEditing ? 'Update Rule' : 'Save Rule'}
        </button>
      </div>
    </form>
  );
}
