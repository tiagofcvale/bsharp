import { useState, type FormEvent } from 'react';
import { addPlannedItem, upsertCatalogItem } from '@/db';
import type { ISODateString } from '@/domain/dates';
import type { Basket, CatalogItem } from '@/domain/models';
import { centsToInputString, parseCurrencyToCents, type Cents } from '@/domain/money';
import type { LookupTier, ProductLookupResult } from '@/services';
import { BottomSheet, CurrencyInput } from '@/components/ui';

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
    className: 'border-[#10B981]/35 bg-[#10B981]/10 text-[#047857] dark:text-[#34D399]',
  },
  'open-apis': {
    label: 'Found via Open Food Facts & Open Prices',
    className: 'border-[#F59E0B]/40 bg-[#F59E0B]/12 text-[#B45309] dark:text-[#FBBF24]',
  },
  'open-apis-no-price': {
    label: 'Product recognized — enter shelf price below',
    className: 'border-[#F59E0B]/40 bg-[#F59E0B]/12 text-[#B45309] dark:text-[#FBBF24]',
  },
  'manual-fallback': {
    label: 'New barcode — enter product details & shelf price',
    className: 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)]',
  },
};

export function CatalogItemModal(props: CatalogItemModalProps) {
  if (!props.isOpen) {
    return null;
  }
  return <CatalogItemForm {...props} />;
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

  // Optional 1-step "Also add to Simulator" when scanning/creating (US-05)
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
    <BottomSheet
      isOpen={true}
      onClose={onClose}
      title={
        editingItem
          ? 'Edit Catalog Item'
          : lookupSeed
            ? 'Confirm Scanned Product'
            : 'New Catalog Item'
      }
      subtitle="Saved locally with full price-change history (US-05 & US-06)."
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {lookupSeed && (
          <div
            className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
              TIER_BADGES[lookupSeed.tier].className
            }`}
          >
            {TIER_BADGES[lookupSeed.tier].label}
            {lookupSeed.suggestedStore ? ` · ${lookupSeed.suggestedStore}` : ''}
          </div>
        )}

        <div>
          <label
            htmlFor="cat-name"
            className="mb-1.5 block text-xs font-semibold text-[var(--text-muted)]"
          >
            Item Name
          </label>
          <input
            id="cat-name"
            type="text"
            autoFocus={!shouldFocusPrice}
            placeholder="e.g. Semi-Skimmed Milk 1L / Fresh Produce"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError(null);
            }}
            className="h-12 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 text-sm text-[var(--text-primary)] focus:border-[var(--brand-honey)] focus:outline-none"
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

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label
              htmlFor="cat-brand"
              className="mb-1.5 block text-xs font-semibold text-[var(--text-muted)]"
            >
              Brand (optional)
            </label>
            <input
              id="cat-brand"
              type="text"
              placeholder="e.g. Mimosa"
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 text-xs text-[var(--text-primary)] focus:border-[var(--brand-honey)] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="cat-category"
              className="mb-1.5 block text-xs font-semibold text-[var(--text-muted)]"
            >
              Category (optional)
            </label>
            <input
              id="cat-category"
              type="text"
              placeholder="e.g. Dairy / Butcher"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 text-xs text-[var(--text-primary)] focus:border-[var(--brand-honey)] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="cat-barcode"
              className="mb-1.5 block text-xs font-semibold text-[var(--text-muted)]"
            >
              Barcode (optional)
            </label>
            <input
              id="cat-barcode"
              type="text"
              inputMode="numeric"
              placeholder="EAN-13 / EAN-8"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 font-mono text-xs tabular-nums text-[var(--text-primary)] focus:border-[var(--brand-honey)] focus:outline-none"
            />
          </div>
        </div>

        {!editingItem && (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5">
            <label className="flex cursor-pointer items-center gap-2.5 text-xs font-bold text-[var(--text-primary)]">
              <input
                type="checkbox"
                checked={alsoAddToPlan}
                onChange={(e) => setAlsoAddToPlan(e.target.checked)}
                className="h-4 w-4 accent-[var(--brand-honey)]"
              />
              Also add directly to What-If Simulator
            </label>

            {alsoAddToPlan && (
              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="cat-plan-target"
                    className="mb-1 block text-[11px] font-semibold text-[var(--text-muted)]"
                  >
                    Destination
                  </label>
                  <select
                    id="cat-plan-target"
                    value={planTarget}
                    onChange={(e) => setPlanTarget(e.target.value)}
                    className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)]"
                  >
                    {plannedBaskets.map((b) => (
                      <option key={b.id} value={b.id}>
                        Basket: {b.name} ({b.targetDate})
                      </option>
                    ))}
                    <option value="standalone">Standalone Planned Expense</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="cat-plan-qty"
                    className="mb-1 block text-[11px] font-semibold text-[var(--text-muted)]"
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
                    className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 font-mono text-xs tabular-nums text-[var(--text-primary)]"
                  />
                </div>

                {planTarget === 'standalone' && (
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="cat-plan-date"
                      className="mb-1 block text-[11px] font-semibold text-[var(--text-muted)]"
                    >
                      Scheduled Date
                    </label>
                    <input
                      id="cat-plan-date"
                      type="date"
                      min={today}
                      value={planDate}
                      onChange={(e) => setPlanDate(e.target.value)}
                      className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 font-mono text-xs tabular-nums text-[var(--text-primary)]"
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
            {editingItem ? 'Update Item' : 'Confirm & Save'}
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}
