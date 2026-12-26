import { useState, type FormEvent } from 'react';
import { startShopSession } from '@/db';
import type { Basket, PlannedItem } from '@/domain/models';
import { parseCurrencyToCents, type Cents } from '@/domain/money';
import { calculateBasketSubtotalCents } from '@/engine/forecast';
import { BottomSheet, CurrencyInput, MoneyDisplay } from '@/components/ui';

export interface ShopModeStartModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStarted: () => void;
  plannedBaskets: readonly Basket[];
  plannedItems: readonly PlannedItem[];
  initialLinkedBasketId?: string;
}

const INPUT_CLASS =
  'h-11 w-full rounded-xl border border-neutral-200 bg-white px-3.5 text-sm text-[var(--text-primary)] transition placeholder:text-[var(--text-muted)]/60 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/30 focus:outline-none dark:border-neutral-800 dark:bg-neutral-900';

export function ShopModeStartModal(props: ShopModeStartModalProps) {
  return (
    <BottomSheet
      isOpen={props.isOpen}
      onClose={props.onClose}
      title="Start Live Shop Mode"
      subtitle="Track your in-store cart with real-time financial impact."
    >
      {props.isOpen && <ShopModeStartForm {...props} />}
    </BottomSheet>
  );
}

function ShopModeStartForm({
  onClose,
  onStarted,
  plannedBaskets,
  plannedItems,
  initialLinkedBasketId,
}: ShopModeStartModalProps) {
  const [linkedBasketId, setLinkedBasketId] = useState<string>(
    initialLinkedBasketId ?? '',
  );
  const [limitRaw, setLimitRaw] = useState('');
  const [limitCents, setLimitCents] = useState<Cents | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);

  const selectedBasket = plannedBaskets.find((b) => b.id === linkedBasketId);
  const selectedSubtotal = selectedBasket
    ? calculateBasketSubtotalCents(selectedBasket.id, plannedItems, {
        activeOnly: true,
      })
    : 0;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    let parsedLimit: Cents | undefined;

    if (limitRaw.trim().length > 0) {
      const candidate =
        limitCents ??
        parseCurrencyToCents(limitRaw, { allowNegative: false, allowZero: false });
      if (candidate === null || candidate <= 0) {
        setError('Enter a valid Trip Spending Limit greater than €0.00, or leave blank.');
        return;
      }
      parsedLimit = candidate;
    }

    setIsStarting(true);
    try {
      await startShopSession({
        linkedBasketId: linkedBasketId || undefined,
        tripLimitCents: parsedLimit,
      });
      onStarted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start Shop Mode.');
    } finally {
      setIsStarting(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <div>
        <label
          htmlFor="shop-start-source"
          className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
        >
          Starting Cart
        </label>
        <select
          id="shop-start-source"
          value={linkedBasketId}
          onChange={(e) => setLinkedBasketId(e.target.value)}
          className={INPUT_CLASS}
        >
          <option value="">Fresh Shopping Trip (Empty Cart)</option>
          {plannedBaskets.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name} ({b.targetDate})
            </option>
          ))}
        </select>

        {selectedBasket && (
          <p className="mt-1.5 text-xs text-[var(--text-muted)]">
            Pre-loads active items (estimated{' '}
            <MoneyDisplay cents={selectedSubtotal} className="font-semibold" />) without
            double-counting in your forecast.
          </p>
        )}
      </div>

      <CurrencyInput
        label="Trip Spending Limit (optional)"
        value={limitRaw}
        allowNegative={false}
        allowZero={false}
        placeholder="e.g. 50.00"
        helperText="Alerts at 85% and above 100% of your set limit."
        onValueChange={(raw, parsed) => {
          setLimitRaw(raw);
          setLimitCents(parsed);
          if (error) setError(null);
        }}
      />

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
          disabled={isStarting}
          className="h-10 rounded-xl bg-[var(--brand-honey)] px-5 text-sm font-bold text-[#111111] transition hover:bg-[var(--brand-nectar)] disabled:opacity-50"
        >
          Enter Shop Mode
        </button>
      </div>
    </form>
  );
}
