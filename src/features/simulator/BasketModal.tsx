import { useState, type FormEvent } from 'react';
import { createBasket } from '@/db';
import type { ISODateString } from '@/domain/dates';
import { BottomSheet } from '@/components/ui';

export interface BasketModalProps {
  isOpen: boolean;
  onClose: () => void;
  today: ISODateString;
}

export function BasketModal(props: BasketModalProps) {
  if (!props.isOpen) {
    return null;
  }
  return <BasketForm {...props} />;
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
    <BottomSheet
      isOpen={true}
      onClose={onClose}
      title="New Shopping Basket"
      subtitle="Group planned items under a target shopping date (US-07)."
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div>
          <label
            htmlFor="basket-name"
            className="mb-1.5 block text-xs font-semibold text-[var(--text-muted)]"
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
            className="h-12 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 text-sm text-[var(--text-primary)] focus:border-[var(--brand-honey)] focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="basket-date"
            className="mb-1.5 block text-xs font-semibold text-[var(--text-muted)]"
          >
            Target Shopping Date
          </label>
          <input
            id="basket-date"
            type="date"
            min={today}
            value={targetDate}
            onChange={(e) => setTargetDate(e.target.value)}
            className="h-12 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 font-mono text-sm tabular-nums text-[var(--text-primary)] focus:border-[var(--brand-honey)] focus:outline-none"
          />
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
            Create Basket
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}
