import { useState, type FormEvent } from 'react';
import { addPlannedItem, updatePlannedItem } from '@/db';
import type { ISODateString } from '@/domain/dates';
import type { Basket, CatalogItem, PlannedItem } from '@/domain/models';
import { centsToInputString, parseCurrencyToCents, type Cents } from '@/domain/money';
import { BottomSheet, CurrencyInput } from '@/components/ui';

export interface PlannedItemModalProps {
  isOpen: boolean;
  onClose: () => void;
  today: ISODateString;
  plannedBaskets: readonly Basket[];
  catalogItems: readonly CatalogItem[];
  defaultBasketId?: string;
  editingItem?: PlannedItem | null;
}

const INPUT_CLASS =
  'h-11 w-full rounded-xl border border-neutral-200 bg-white px-3.5 text-sm text-[var(--text-primary)] transition placeholder:text-[var(--text-muted)]/60 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/30 focus:outline-none dark:border-neutral-800 dark:bg-neutral-900';

export function PlannedItemModal(props: PlannedItemModalProps) {
  const isEditing = Boolean(props.editingItem);

  return (
    <BottomSheet
      isOpen={props.isOpen}
      onClose={props.onClose}
      title={isEditing ? 'Edit Planned Item' : 'Add Planned Item'}
      subtitle="Ativa ou desativa a qualquer momento para simular o impacto."
    >
      {props.isOpen && <PlannedItemForm {...props} />}
    </BottomSheet>
  );
}

function PlannedItemForm({
  onClose,
  today,
  plannedBaskets,
  catalogItems,
  defaultBasketId,
  editingItem,
}: PlannedItemModalProps) {
  const isEditing = Boolean(editingItem);

  const [selectedCatalogId, setSelectedCatalogId] = useState<string>(
    editingItem?.catalogItemId ?? '',
  );
  const [destination, setDestination] = useState<string>(
    editingItem?.basketId ?? defaultBasketId ?? 'standalone',
  );
  const [name, setName] = useState(editingItem?.name ?? '');
  const [quantity, setQuantity] = useState(
    editingItem ? String(editingItem.quantity) : '1',
  );
  const [priceRaw, setPriceRaw] = useState(() =>
    editingItem ? centsToInputString(editingItem.unitPriceCents) : '',
  );
  const [priceCents, setPriceCents] = useState<Cents | null>(
    editingItem ? editingItem.unitPriceCents : null,
  );
  const [scheduledDate, setScheduledDate] = useState<ISODateString>(
    editingItem?.scheduledDate ?? today,
  );
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const handleCatalogPick = (catalogId: string) => {
    setSelectedCatalogId(catalogId);
    const found = catalogItems.find((c) => c.id === catalogId);
    if (found) {
      setName(found.name);
      setPriceRaw(centsToInputString(found.currentPriceCents));
      setPriceCents(found.currentPriceCents);
      if (error) setError(null);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Enter an item or planned expense name.');
      return;
    }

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

    const chosenBasket =
      destination !== 'standalone'
        ? plannedBaskets.find((b) => b.id === destination)
        : undefined;
    const effectiveDate = chosenBasket ? chosenBasket.targetDate : scheduledDate;

    setIsSaving(true);
    try {
      if (editingItem) {
        await updatePlannedItem(editingItem.id, {
          basketId: chosenBasket?.id,
          name: cleanName,
          quantity: qty,
          unitPriceCents: parsedPrice,
          scheduledDate: effectiveDate,
        });
      } else {
        const pickedCatalog = catalogItems.find((c) => c.id === selectedCatalogId);
        await addPlannedItem({
          basketId: chosenBasket?.id,
          catalogItemId: pickedCatalog?.id,
          barcode: pickedCatalog?.barcode,
          name: cleanName,
          quantity: qty,
          unitPriceCents: parsedPrice,
          scheduledDate: effectiveDate,
        });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save planned item.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      {!isEditing && catalogItems.length > 0 && (
        <div>
          <label
            htmlFor="sim-catalog-pick"
            className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
          >
            Preencher do catálogo (opcional)
          </label>
          <select
            id="sim-catalog-pick"
            value={selectedCatalogId}
            onChange={(e) => handleCatalogPick(e.target.value)}
            className={INPUT_CLASS}
          >
            <option value="">— Entrada manual —</option>
            {catalogItems.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} (€{centsToInputString(c.currentPriceCents)})
              </option>
            ))}
          </select>
        </div>
      )}

      <div>
        <label
          htmlFor="sim-item-name"
          className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
        >
          Item or Expense Name
        </label>
        <input
          id="sim-item-name"
          type="text"
          autoFocus={true}
          placeholder="e.g. Olive Oil / New Headphones"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (error) setError(null);
          }}
          className={INPUT_CLASS}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label
            htmlFor="sim-item-qty"
            className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
          >
            Quantity
          </label>
          <input
            id="sim-item-qty"
            type="number"
            step="any"
            min="0.01"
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
            if (error) setError(null);
          }}
        />
      </div>

      <div>
        <label
          htmlFor="sim-item-dest"
          className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
        >
          Grouping
        </label>
        <select
          id="sim-item-dest"
          value={destination}
          onChange={(e) => setDestination(e.target.value)}
          className={INPUT_CLASS}
        >
          <option value="standalone">Standalone Planned Purchase</option>
          {plannedBaskets.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name} ({b.targetDate})
            </option>
          ))}
        </select>
      </div>

      {destination === 'standalone' && (
        <div>
          <label
            htmlFor="sim-item-date"
            className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
          >
            Scheduled Date
          </label>
          <input
            id="sim-item-date"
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
          {isEditing ? 'Update' : 'Add to Plan'}
        </button>
      </div>
    </form>
  );
}
