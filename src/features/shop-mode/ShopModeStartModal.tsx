import { useState, type FormEvent } from 'react';
import { startShopSession } from '@/db';
import type { Basket } from '@/domain/models';
import { parseCurrencyToCents, type Cents } from '@/domain/money';
import { calculateBasketSubtotalCents } from '@/engine/forecast';
import type { PlannedItem } from '@/domain/models';
import { BottomSheet, CurrencyInput, MoneyDisplay } from '@/components/ui';

export interface ShopModeStartModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStarted: () => void;
  plannedBaskets: readonly Basket[];
  plannedItems: readonly PlannedItem[];
  initialLinkedBasketId?: string;
}

export function ShopModeStartModal(props: ShopModeStartModalProps) {
  if (!props.isOpen) {
    return null;
  }
  return <ShopModeStartForm {...props} />;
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
    <BottomSheet
      isOpen={true}
      onClose={onClose}
      title="Start Live Shop Mode"
      subtitle="Track every item in-store with live wallet impact and Buzz alerts (US-08)."
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div>
          <label
            htmlFor="shop-start-source"
            className="mb-1.5 block text-xs font-semibold text-[var(--text-muted)]"
          >
            Starting Cart
          </label>
          <select
            id="shop-start-source"
            value={linkedBasketId}
            onChange={(e) => setLinkedBasketId(e.target.value)}
            className="h-12 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 text-sm text-[var(--text-primary)]"
          >
            <option value="">Fresh Shopping Trip (Empty Cart)</option>
            {plannedBaskets.map((b) => (
              <option key={b.id} value={b.id}>
                Pre-load Basket: {b.name} ({b.targetDate})
              </option>
            ))}
          </select>

          {selectedBasket && (
            <p className="mt-1.5 text-xs text-[var(--text-muted)]">
              Pre-loads active items (estimated{' '}
              <MoneyDisplay cents={selectedSubtotal} className="font-semibold" />) and
              excludes this planned basket from the horizon so it isn&rsquo;t counted twice.
            </p>
          )}
        </div>

        <CurrencyInput
          label="Trip Spending Limit (optional)"
          value={limitRaw}
          allowNegative={false}
          allowZero={false}
          placeholder="e.g. 50.00"
          helperText="Alerts you at 85% (Warning) and >100% (Critical) of your trip budget."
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
            disabled={isStarting}
            className="h-12 flex-1 rounded-xl bg-[var(--brand-honey)] px-4 text-sm font-bold text-[#0F0F12] transition hover:bg-[var(--brand-nectar)] disabled:opacity-50"
          >
            Enter Shop Mode
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}
