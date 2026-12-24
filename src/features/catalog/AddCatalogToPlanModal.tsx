import { useState, type FormEvent } from 'react';
import { addPlannedItem } from '@/db';
import type { ISODateString } from '@/domain/dates';
import type { Basket, CatalogItem } from '@/domain/models';
import { centsToInputString, parseCurrencyToCents, type Cents } from '@/domain/money';
import { BottomSheet, CurrencyInput } from '@/components/ui';

export interface AddCatalogToPlanModalProps {
  item: CatalogItem | null;
  onClose: () => void;
  today: ISODateString;
  plannedBaskets: readonly Basket[];
}

export function AddCatalogToPlanModal(props: AddCatalogToPlanModalProps) {
  if (!props.item) {
    return null;
  }
  return <AddCatalogToPlanForm {...props} item={props.item} />;
}

function AddCatalogToPlanForm({
  item,
  onClose,
  today,
  plannedBaskets,
}: AddCatalogToPlanModalProps & { item: CatalogItem }) {
  const [target, setTarget] = useState<string>(
    plannedBaskets[0]?.id ?? 'standalone',
  );
  const [quantity, setQuantity] = useState('1');
  const [priceRaw, setPriceRaw] = useState(() =>
    centsToInputString(item.currentPriceCents),
  );
  const [priceCents, setPriceCents] = useState<Cents | null>(
    item.currentPriceCents,
  );
  const [scheduledDate, setScheduledDate] = useState<ISODateString>(today);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const qty = Number(quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      setError('Quantity must be greater than 0.');
      return;
    }

    const parsedPrice =
      priceCents ?? parseCurrencyToCents(priceRaw, { allowNegative: false });
    if (parsedPrice === null || parsedPrice < 0) {
      setError('Enter a valid unit price.');
      return;
    }

    setIsSaving(true);
    try {
      const selectedBasket =
        target !== 'standalone'
          ? plannedBaskets.find((b) => b.id === target)
          : undefined;

      await addPlannedItem({
        basketId: selectedBasket?.id,
        catalogItemId: item.id,
        barcode: item.barcode,
        name: item.name,
        quantity: qty,
        unitPriceCents: parsedPrice,
        scheduledDate: selectedBasket ? selectedBasket.targetDate : scheduledDate,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add item to plan.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <BottomSheet
      isOpen={true}
      onClose={onClose}
      title={`Add "${item.name}" to Simulator`}
      subtitle="Simulate how this purchase impacts your projected cash-flow (US-07)."
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div>
          <label
            htmlFor="plan-dest"
            className="mb-1.5 block text-xs font-semibold text-[var(--text-muted)]"
          >
            Destination
          </label>
          <select
            id="plan-dest"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            className="h-12 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 text-sm text-[var(--text-primary)]"
          >
            {plannedBaskets.map((b) => (
              <option key={b.id} value={b.id}>
                Basket: {b.name} ({b.targetDate})
              </option>
            ))}
            <option value="standalone">Standalone Planned Expense</option>
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="plan-qty"
              className="mb-1.5 block text-xs font-semibold text-[var(--text-muted)]"
            >
              Quantity
            </label>
            <input
              id="plan-qty"
              type="number"
              step="any"
              min="0.01"
              autoFocus={true}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="h-12 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 font-mono text-base tabular-nums text-[var(--text-primary)]"
            />
          </div>

          <CurrencyInput
            label="Unit Price"
            value={priceRaw}
            allowNegative={false}
            allowZero={true}
            onValueChange={(raw, parsed) => {
              setPriceRaw(raw);
              setPriceCents(parsed);
            }}
          />
        </div>

        {target === 'standalone' && (
          <div>
            <label
              htmlFor="plan-sched-date"
              className="mb-1.5 block text-xs font-semibold text-[var(--text-muted)]"
            >
              Scheduled Date
            </label>
            <input
              id="plan-sched-date"
              type="date"
              min={today}
              value={scheduledDate}
              onChange={(e) => setScheduledDate(e.target.value)}
              className="h-12 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 font-mono text-sm tabular-nums text-[var(--text-primary)]"
            />
          </div>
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
            Add to Simulator
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}
