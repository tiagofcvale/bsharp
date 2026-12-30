import { useState, type FormEvent } from 'react';
import { addPlannedItem, upsertCatalogItem } from '@/db';
import type { ISODateString } from '@/domain/dates';
import type { Basket, CatalogItem } from '@/domain/models';
import { centsToInputString, parseCurrencyToCents, type Cents } from '@/domain/money';
import type { LookupTier, ProductLookupResult } from '@/services';
import { BottomSheet, CurrencyInput, HexCheckbox } from '@/components/ui';

export interface CatalogItemModalProps {
  isOpen: boolean;
  onClose: () => void;
  today: ISODateString;
  plannedBaskets: readonly Basket[];
  editingItem?: CatalogItem | null;
  lookupSeed?: ProductLookupResult | null;
}

const TIER_BADGES: Record<LookupTier, { label: string; className: string }> = {
  'local-catalog': {
    label: 'Matched in Local Catalog (Offline)',
    className: 'bg-[#10B981]/10 text-[#047857] dark:text-[#34D399]',
  },
  'open-apis': {
    label: 'Found via Open Food Facts & Open Prices',
    className: 'bg-[#F59E0B]/12 text-[#B45309] dark:text-[#FBBF24]',
  },
  'open-apis-no-price': {
    label: 'Product recognized — enter shelf price below',
    className: 'bg-[#F59E0B]/12 text-[#B45309] dark:text-[#FBBF24]',
  },
  'manual-fallback': {
    label: 'New barcode — enter product details & shelf price',
    className: 'bg-neutral-100 text-[var(--text-muted)] dark:bg-neutral-800',
  },
};

const INPUT_CLASS =
  'h-11 w-full rounded-xl border border-neutral-200 bg-white px-3.5 text-sm text-[var(--text-primary)] transition placeholder:text-[var(--text-muted)]/60 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/30 focus:outline-none dark:border-neutral-800 dark:bg-neutral-900';

export function CatalogItemModal(props: CatalogItemModalProps) {
  const title = props.editingItem
    ? 'Edit Catalog Item'
    : props.lookupSeed
      ? 'Confirm Scanned Product'
      : 'New Catalog Item';

  return (
    <BottomSheet
      isOpen={props.isOpen}
      onClose={props.onClose}
      title={title}
      subtitle="Saved locally with price history."
    >
      {props.isOpen && <CatalogItemForm {...props} />}
    </BottomSheet>
  );
}

function CatalogItemForm({
  onClose,
  today,
  plannedBaskets,
  editingItem,
  lookupSeed,
}: CatalogItemModalProps) {
  const seedItem = editingItem ?? lookupSeed?.catalogItem;
  const initialCents =
    editingItem?.currentPriceCents ?? lookupSeed?.suggestedPriceCents ?? null;

  const [name, setName] = useState(
    editingItem?.name ?? lookupSeed?.name ?? '',
  );
  const [brand, setBrand] = useState(
    editingItem?.brand ?? lookupSeed?.brand ?? '',
  );
  const [category, setCategory] = useState(
    editingItem?.category ?? lookupSeed?.category ?? '',
  );
  const [barcode, setBarcode] = useState(
    editingItem?.barcode ?? lookupSeed?.barcode ?? '',
  );
  const [priceRaw, setPriceRaw] = useState(() =>
    initialCents !== null ? centsToInputString(initialCents) : '',
  );
  const [priceCents, setPriceCents] = useState<Cents | null>(initialCents);

  const [alsoAddToPlan, setAlsoAddToPlan] = useState(Boolean(lookupSeed));
  const [planTarget, setPlanTarget] = useState<string>(
    plannedBaskets[0]?.id ?? 'standalone',
  );
  const [planQuantity, setPlanQuantity] = useState('1');
  const [planDate, setPlanDate] = useState<ISODateString>(today);

  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const shouldFocusPrice =
    Boolean(lookupSeed) && Boolean(editingItem?.name || lookupSeed?.name);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Product or item name is required.');
      return;
    }

    const parsedPrice =
      priceCents ?? parseCurrencyToCents(priceRaw, { allowNegative: false });
    if (parsedPrice === null || parsedPrice < 0) {
      setError('Enter a valid unit price (e.g., 1.99).');
      return;
    }

    const qty = Number(planQuantity);
    if (!editingItem && alsoAddToPlan && (!Number.isFinite(qty) || qty <= 0)) {
      setError('Enter a quantity greater than 0 for the planned item.');
      return;
    }

    setIsSaving(true);
    try {
      const saved = await upsertCatalogItem({
        id: seedItem?.id,
        barcode: barcode.trim() || undefined,
        name: cleanName,
        brand: brand.trim() || undefined,
        category: category.trim() || undefined,
        imageUrl: seedItem?.imageUrl ?? lookupSeed?.imageUrl,
        priceCents: parsedPrice,
        store: lookupSeed?.suggestedStore,
      });

      if (!editingItem && alsoAddToPlan) {
        const selectedBasket =
          planTarget !== 'standalone'
            ? plannedBaskets.find((b) => b.id === planTarget)
            : undefined;

        await addPlannedItem({
          basketId: selectedBasket?.id,
          catalogItemId: saved.id,
          barcode: saved.barcode,
          name: saved.name,
          quantity: qty,
          unitPriceCents: saved.currentPriceCents,
          scheduledDate: selectedBasket ? selectedBasket.targetDate : planDate,
        });
      }

      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save catalog item.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      {lookupSeed && (
        <div
          className={`rounded-xl px-3 py-2 text-xs font-medium ${
            TIER_BADGES[lookupSeed.tier].className
          }`}
        >
          {[
            TIER_BADGES[lookupSeed.tier].label,
            lookupSeed.suggestedStore,
            lookupSeed.suggestedCountryCode,
            lookupSeed.suggestedPriceDate,
          ]
            .filter(Boolean)
            .join(' · ')}
        </div>
      )}

      <div>
        <label
          htmlFor="cat-name"
          className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
        >
          Item Name
        </label>
        <input
          id="cat-name"
          type="text"
          autoFocus={!shouldFocusPrice}
          placeholder="e.g. Semi-Skimmed Milk 1L"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (error) setError(null);
          }}
          className={INPUT_CLASS}
        />
      </div>

      <CurrencyInput
        label="Unit Price"
        value={priceRaw}
        allowNegative={false}
        allowZero={true}
        autoFocus={shouldFocusPrice}
        onValueChange={(raw, parsed) => {
          setPriceRaw(raw);
          setPriceCents(parsed);
          if (error) setError(null);
        }}
      />

      {/* 2-column Brand | Category */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label
            htmlFor="cat-brand"
            className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
          >
            Brand
          </label>
          <input
            id="cat-brand"
            type="text"
            placeholder="e.g. Mimosa"
            value={brand}
            onChange={(e) => setBrand(e.target.value)}
            className={INPUT_CLASS}
          />
        </div>

        <div>
          <label
            htmlFor="cat-category"
            className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
          >
            Category
          </label>
          <input
            id="cat-category"
            type="text"
            placeholder="e.g. Dairy"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className={INPUT_CLASS}
          />
        </div>
      </div>

      {/* Dedicated Barcode row */}
      <div>
        <label
          htmlFor="cat-barcode"
          className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
        >
          EAN Barcode
        </label>
        <input
          id="cat-barcode"
          type="text"
          inputMode="numeric"
          placeholder="5601234567890"
          value={barcode}
          onChange={(e) => setBarcode(e.target.value)}
          className={`${INPUT_CLASS} font-mono tabular-nums`}
        />
      </div>

      {!editingItem && (
        <div className="border-t border-neutral-100 pt-3.5 dark:border-neutral-800/70">
          <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-[var(--text-primary)]">
            <HexCheckbox
              checked={alsoAddToPlan}
              ariaLabel="Also add directly to What-If Simulator"
              onChange={setAlsoAddToPlan}
            />
            Also add directly to What-If Simulator
          </label>

          {alsoAddToPlan && (
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="cat-plan-target"
                  className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
                >
                  Destination
                </label>
                <select
                  id="cat-plan-target"
                  value={planTarget}
                  onChange={(e) => setPlanTarget(e.target.value)}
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

              <div>
                <label
                  htmlFor="cat-plan-qty"
                  className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
                >
                  Quantity
                </label>
                <input
                  id="cat-plan-qty"
                  type="number"
                  step="any"
                  min="0.01"
                  value={planQuantity}
                  onChange={(e) => setPlanQuantity(e.target.value)}
                  className={`${INPUT_CLASS} font-mono tabular-nums`}
                />
              </div>

              {planTarget === 'standalone' && (
                <div className="sm:col-span-2">
                  <label
                    htmlFor="cat-plan-date"
                    className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
                  >
                    Scheduled Date
                  </label>
                  <input
                    id="cat-plan-date"
                    type="date"
                    min={today}
                    value={planDate}
                    onChange={(e) => setPlanDate(e.target.value)}
                    className={`${INPUT_CLASS} font-mono tabular-nums`}
                  />
                </div>
              )}
            </div>
          )}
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
          {editingItem ? 'Update Item' : 'Confirm & Save'}
        </button>
      </div>
    </form>
  );
}
