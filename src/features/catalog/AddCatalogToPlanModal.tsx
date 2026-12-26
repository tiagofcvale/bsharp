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

const INPUT_CLASS =
  'h-11 w-full rounded-xl border border-neutral-200 bg-white px-3.5 text-sm text-[var(--text-primary)] transition placeholder:text-[var(--text-muted)]/60 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/30 focus:outline-none dark:border-neutral-800 dark:bg-neutral-900';

export function AddCatalogToPlanModal(props: AddCatalogToPlanModalProps) {
  return (
    <BottomSheet
      isOpen={props.item !== null}
      onClose={props.onClose}
      title={props.item ? `Add "${props.item.name}" to Simulator` : 'Add to Simulator'}
      subtitle="Simulate the impact of this purchase on your projected balance."
    >
      {props.item && <AddCatalogToPlanForm {...props} item={props.item} />}
    </BottomSheet>
  );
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
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <div>
        <label
          htmlFor="plan-dest"
          className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
        >
          Destination
        </label>
        <select
          id="plan-dest"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          className={INPUT_CLASS}
        >
          {plannedBaskets.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name} ({b.targetDate})
            </option>
          ))}
          <option value="standalone">Standalone Planned Expense</option>
        </select>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label
            htmlFor="plan-qty"
            className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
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
            className={`${INPUT_CLASS} font-mono text-base tabular-nums`}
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
            className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
          >
            Scheduled Date
          </label>
          <input
            id="plan-sched-date"
            type="date"
            min={today}
            value={scheduledDate}
            onChange={(e) => setScheduledDate(e.target.value)}
            className={`${INPUT_CLASS} font-mono tabular-nums`}
          />
        </div>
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
          Add to Simulator
        </button>
      </div>
    </form>
  );
}
