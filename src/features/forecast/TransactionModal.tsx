import { useState, type FormEvent } from 'react';
import { recordTransaction, updateTransaction } from '@/db';
import type { ISODateString } from '@/domain/dates';
import type { Transaction } from '@/domain/models';
import { centsToInputString, parseCurrencyToCents, type Cents } from '@/domain/money';
import { BottomSheet, CurrencyInput } from '@/components/ui';

const QUICK_CATEGORIES = [
  'Groceries',
  'Dining',
  'Transit',
  'Bills',
  'Health',
  'Income',
  'Other',
] as const;

const INPUT_CLASS =
  'h-11 w-full rounded-xl border border-neutral-200 bg-white px-3.5 text-sm text-[var(--text-primary)] transition placeholder:text-[var(--text-muted)]/60 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/30 focus:outline-none dark:border-neutral-800 dark:bg-neutral-900';

export interface TransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  today: ISODateString;
  editingTransaction?: Transaction | null;
}

export function TransactionModal(props: TransactionModalProps) {
  const isEditing = Boolean(props.editingTransaction);

  return (
    <BottomSheet
      isOpen={props.isOpen}
      onClose={props.onClose}
      title={isEditing ? 'Edit Transaction' : 'Record Actual Transaction'}
      subtitle="Immediately updates your balance and forecast."
    >
      {props.isOpen && <TransactionForm {...props} />}
    </BottomSheet>
  );
}

function TransactionForm({
  onClose,
  today,
  editingTransaction,
}: TransactionModalProps) {
  const isEditing = Boolean(editingTransaction);

  const [type, setType] = useState<'expense' | 'income'>(
    editingTransaction?.type === 'income' ? 'income' : 'expense',
  );
  const [amountRaw, setAmountRaw] = useState(() =>
    editingTransaction ? centsToInputString(editingTransaction.amountCents) : '',
  );
  const [amountCents, setAmountCents] = useState<Cents | null>(
    editingTransaction ? editingTransaction.amountCents : null,
  );
  const [date, setDate] = useState<ISODateString>(
    editingTransaction?.date ?? today,
  );
  const [description, setDescription] = useState(
    editingTransaction?.description ?? '',
  );
  const [category, setCategory] = useState(editingTransaction?.category ?? '');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const parsed =
      amountCents ??
      parseCurrencyToCents(amountRaw, { allowNegative: false, allowZero: false });

    if (parsed === null || parsed <= 0) {
      setError('Enter an amount greater than €0.00.');
      return;
    }

    setIsSaving(true);
    try {
      if (editingTransaction) {
        await updateTransaction(editingTransaction.id, {
          type,
          amountCents: parsed,
          date,
          description: description.trim() || (type === 'income' ? 'Income' : 'Expense'),
          category: category.trim() || undefined,
        });
      } else {
        await recordTransaction({
          type,
          amountCents: parsed,
          date,
          description: description.trim() || (type === 'income' ? 'Income' : 'Expense'),
          category: category.trim() || undefined,
        });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save transaction.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      {/* Clean Segmented Type Selector */}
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
          Expense (−)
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
          Income (+)
        </button>
      </div>

      <CurrencyInput
        label="Amount"
        value={amountRaw}
        allowNegative={false}
        allowZero={false}
        autoFocus={true}
        onValueChange={(raw, parsed) => {
          setAmountRaw(raw);
          setAmountCents(parsed);
          if (error) setError(null);
        }}
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor="tx-date"
            className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
          >
            Date
          </label>
          <input
            id="tx-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={`${INPUT_CLASS} font-mono tabular-nums`}
          />
        </div>

        <div>
          <label
            htmlFor="tx-description"
            className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
          >
            Description
          </label>
          <input
            id="tx-description"
            type="text"
            placeholder={type === 'income' ? 'e.g. Salary / Refund' : 'e.g. Supermarket'}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className={INPUT_CLASS}
          />
        </div>
      </div>

      <div>
        <span className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]">
          Category
        </span>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_CATEGORIES.map((chip) => {
            const selected = category === chip;
            return (
              <button
                key={chip}
                type="button"
                onClick={() => setCategory(selected ? '' : chip)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                  selected
                    ? 'border-[var(--brand-honey)] bg-[var(--brand-honey)] font-semibold text-[#111111]'
                    : 'border-neutral-200 bg-white text-[var(--text-muted)] hover:text-[var(--text-primary)] dark:border-neutral-800 dark:bg-neutral-900'
                }`}
              >
                {chip}
              </button>
            );
          })}
        </div>
      </div>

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
          {isEditing ? 'Update' : 'Save Transaction'}
        </button>
      </div>
    </form>
  );
}
