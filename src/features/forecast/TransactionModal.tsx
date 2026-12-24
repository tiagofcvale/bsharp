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

export interface TransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  today: ISODateString;
  editingTransaction?: Transaction | null;
}

export function TransactionModal(props: TransactionModalProps) {
  if (!props.isOpen) {
    return null;
  }
  return <TransactionForm {...props} />;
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
    <BottomSheet
      isOpen={true}
      onClose={onClose}
      title={isEditing ? 'Edit Transaction' : 'Record Actual Transaction'}
      subtitle="Immediately updates your wallet balance and daily forecast (US-02)."
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {/* Segmented Type Selector */}
        <div className="grid grid-cols-2 gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-1">
          <button
            type="button"
            onClick={() => setType('expense')}
            className={`h-11 rounded-lg text-xs font-bold transition ${
              type === 'expense'
                ? 'bg-[var(--brand-honey)] text-[#0F0F12]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            Expense (−)
          </button>
          <button
            type="button"
            onClick={() => setType('income')}
            className={`h-11 rounded-lg text-xs font-bold transition ${
              type === 'income'
                ? 'bg-[var(--status-safe)] text-white'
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
              className="mb-1.5 block text-xs font-semibold text-[var(--text-muted)]"
            >
              Date
            </label>
            <input
              id="tx-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-12 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 font-mono text-sm tabular-nums text-[var(--text-primary)] focus:border-[var(--brand-honey)] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="tx-description"
              className="mb-1.5 block text-xs font-semibold text-[var(--text-muted)]"
            >
              Description
            </label>
            <input
              id="tx-description"
              type="text"
              placeholder={type === 'income' ? 'e.g. Salary / Refund' : 'e.g. Supermarket'}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="h-12 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 text-sm text-[var(--text-primary)] focus:border-[var(--brand-honey)] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <span className="mb-1.5 block text-xs font-semibold text-[var(--text-muted)]">
            Category (optional)
          </span>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_CATEGORIES.map((chip) => {
              const selected = category === chip;
              return (
                <button
                  key={chip}
                  type="button"
                  onClick={() => setCategory(selected ? '' : chip)}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                    selected
                      ? 'border-[var(--brand-honey)] bg-[var(--brand-honey)] text-[#0F0F12]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)]'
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
            {isEditing ? 'Update' : 'Save Transaction'}
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}
