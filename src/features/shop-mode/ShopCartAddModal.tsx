import { useState, type FormEvent } from 'react';
import { addOrIncrementShopCartItem, updateShopCartItem } from '@/db';
import type { CatalogItem, ShopCartItem } from '@/domain/models';
import { centsToInputString, parseCurrencyToCents, type Cents } from '@/domain/money';
import type { ProductLookupResult } from '@/services';
import { BottomSheet, CurrencyInput } from '@/components/ui';

export interface ShopCartAddModalProps {
  isOpen: boolean;
  onClose: () => void;
  catalogItems: readonly CatalogItem[];
  lookupSeed?: ProductLookupResult | null;
  editingCartItem?: ShopCartItem | null;
}

export function ShopCartAddModal(props: ShopCartAddModalProps) {
  if (!props.isOpen) {
    return null;
  }
  return <ShopCartAddForm {...props} />;
}

function ShopCartAddForm({
  onClose,
  catalogItems,
  lookupSeed,
  editingCartItem,
}: ShopCartAddModalProps) {
  const isEditing = Boolean(editingCartItem);
  const initialCents =
    editingCartItem?.unitPriceCents ?? lookupSeed?.suggestedPriceCents ?? null;

  const [selectedCatalogId, setSelectedCatalogId] = useState(
    editingCartItem?.catalogItemId ?? lookupSeed?.catalogItem?.id ?? '',
  );
  const [name, setName] = useState(
    editingCartItem?.name ?? lookupSeed?.name ?? '',
  );
  const [brand, setBrand] = useState(
    editingCartItem?.brand ?? lookupSeed?.brand ?? '',
  );
  const [barcode, setBarcode] = useState(
    editingCartItem?.barcode ?? lookupSeed?.barcode ?? '',
  );
  const [quantity, setQuantity] = useState(
    editingCartItem ? String(editingCartItem.quantity) : '1',
  );
  const [priceRaw, setPriceRaw] = useState(() =>
    initialCents !== null ? centsToInputString(initialCents) : '',
  );
  const [priceCents, setPriceCents] = useState<Cents | null>(initialCents);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const shouldFocusPrice = Boolean(editingCartItem || lookupSeed?.name);

  const handleCatalogPick = (catalogId: string) => {
    setSelectedCatalogId(catalogId);
    const found = catalogItems.find((c) => c.id === catalogId);
    if (found) {
      setName(found.name);
      setBrand(found.brand ?? '');
      setBarcode(found.barcode ?? '');
      setPriceRaw(centsToInputString(found.currentPriceCents));
      setPriceCents(found.currentPriceCents);
      if (error) setError(null);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Enter the product name.');
      return;
    }

    const qty = Number(quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      setError('Quantity / weight must be greater than 0.');
      return;
    }

    const parsedPrice =
      priceCents ?? parseCurrencyToCents(priceRaw, { allowNegative: false });
    if (parsedPrice === null || parsedPrice < 0) {
      setError('Enter a valid shelf price.');
      return;
    }

    setIsSaving(true);
    try {
      if (editingCartItem) {
        await updateShopCartItem(editingCartItem.id, {
          name: cleanName,
          quantity: qty,
          unitPriceCents: parsedPrice,
        });
      } else {
        await addOrIncrementShopCartItem({
          catalogItemId: selectedCatalogId || undefined,
          barcode: barcode.trim() || undefined,
          name: cleanName,
          brand: brand.trim() || undefined,
          quantity: qty,
          unitPriceCents: parsedPrice,
        });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update cart.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <BottomSheet
      isOpen={true}
      onClose={onClose}
      title={
        isEditing
          ? 'Edit Cart Item'
          : lookupSeed
            ? 'Confirm Shelf Price'
            : 'Add Manual / Weighted Item'
      }
      subtitle="Updates your live cart total and wallet projection immediately (US-08)."
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {!isEditing && !lookupSeed && catalogItems.length > 0 && (
          <div>
            <label
              htmlFor="shop-cat-pick"
              className="mb-1.5 block text-xs font-semibold text-[var(--text-muted)]"
            >
              Pick from Local Catalog (optional)
            </label>
            <select
              id="shop-cat-pick"
              value={selectedCatalogId}
              onChange={(e) => handleCatalogPick(e.target.value)}
              className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs text-[var(--text-primary)]"
            >
              <option value="">— Fresh Produce / Bakery / Ad-hoc —</option>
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
            htmlFor="shop-item-name"
            className="mb-1.5 block text-xs font-semibold text-[var(--text-muted)]"
          >
            Item Name
          </label>
          <input
            id="shop-item-name"
            type="text"
            autoFocus={!shouldFocusPrice}
            placeholder="e.g. Bananas (kg) / Fresh Bread / Yogurt"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError(null);
            }}
            className="h-12 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 text-sm text-[var(--text-primary)] focus:border-[var(--brand-honey)] focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <CurrencyInput
            label="Shelf Unit Price"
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

          <div>
            <label
              htmlFor="shop-item-qty"
              className="mb-1.5 block text-xs font-semibold text-[var(--text-muted)]"
            >
              Qty / Weight
            </label>
            <input
              id="shop-item-qty"
              type="number"
              step="any"
              min="0.01"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="h-12 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 font-mono text-base tabular-nums text-[var(--text-primary)]"
            />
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
            {isEditing ? 'Update Item' : 'Add to Cart'}
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}
