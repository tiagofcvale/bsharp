import { useState, type FormEvent } from 'react';
import { createBasket } from '@/db';
import type { ISODateString } from '@/domain/dates';
import { BottomSheet } from '@/components/ui';

export interface BasketModalProps {
  isOpen: boolean;
  onClose: () => void;
  today: ISODateString;
}

const INPUT_CLASS =
  'h-11 w-full rounded-xl border border-neutral-200 bg-white px-3.5 text-sm text-[var(--text-primary)] transition placeholder:text-[var(--text-muted)]/60 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/30 focus:outline-none dark:border-neutral-800 dark:bg-neutral-900';

export function BasketModal(props: BasketModalProps) {
  return (
    <BottomSheet
      isOpen={props.isOpen}
      onClose={props.onClose}
      title="New Shopping Basket"
      subtitle="Group planned purchases under a target shopping date."
    >
      {props.isOpen && <BasketForm {...props} />}
    </BottomSheet>
  );
}

function BasketForm({ onClose, today }: BasketModalProps) {
  const [name, setName] = useState('');
  const [targetDate, setTargetDate] = useState<ISODateString>(today);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Enter a basket name (e.g., Saturday Groceries).');
      return;
    }

    setIsSaving(true);
    try {
      await createBasket({ name: cleanName, targetDate });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create basket.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <div>
        <label
          htmlFor="basket-name"
          className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
        >
          Basket Name
        </label>
        <input
          id="basket-name"
          type="text"
          autoFocus={true}
          placeholder="e.g. Saturday Groceries / Weekly Market"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (error) setError(null);
          }}
          className={INPUT_CLASS}
        />
      </div>

      <div>
        <label
          htmlFor="basket-date"
          className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
        >
          Target Shopping Date
        </label>
        <input
          id="basket-date"
          type="date"
          min={today}
          value={targetDate}
          onChange={(e) => setTargetDate(e.target.value)}
          className={`${INPUT_CLASS} font-mono tabular-nums`}
        />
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
          Create Basket
        </button>
      </div>
    </form>
  );
}
