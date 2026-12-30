import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, ExternalLink, X } from 'lucide-react';
import { upsertCatalogItem } from '@/db';
import type { CatalogItem } from '@/domain/models';
import { centsToInputString, parseCurrencyToCents, type Cents } from '@/domain/money';
import {
  compressProductPhoto,
  contributeImageToOpenFacts,
  contributeProductToOpenFoodFacts,
  getConnectedOpenFactsTargets,
  hasValidGs1CheckDigit,
  isPriceWorkerConfigured,
  isValidRetailBarcode,
  loadOpenFactsAccounts,
  normalizeBarcode,
  OPEN_FACTS_ACCOUNTS_EVENT,
  type ContributeProductResult,
  type LookupTier,
  type OpenFactsTarget,
  type ProductLookupResult,
} from '@/services';
import { BottomSheet, CurrencyInput, HexCheckbox } from '@/components/ui';
import { NutritionDisclosure } from './NutritionDisclosure';

export interface CatalogItemModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved?: (
    saved: CatalogItem,
    shareResults?: ContributeProductResult[],
  ) => void;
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
  onSaved,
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
  const [imageUrl, setImageUrl] = useState<string | undefined>(
    seedItem?.imageUrl ?? lookupSeed?.imageUrl,
  );
  const nutrition = editingItem?.nutrition ?? lookupSeed?.nutrition ?? seedItem?.nutrition;
  const [uploadPhotoBlob, setUploadPhotoBlob] = useState<Blob | null>(null);
  const [isCompressingPhoto, setIsCompressingPhoto] = useState(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [accounts, setAccounts] = useState(() => loadOpenFactsAccounts());
  const [selectedShareTargets, setSelectedShareTargets] = useState<
    OpenFactsTarget[]
  >([]);

  useEffect(() => {
    const sync = () => setAccounts(loadOpenFactsAccounts());
    window.addEventListener(OPEN_FACTS_ACCOUNTS_EVENT, sync);
    return () => window.removeEventListener(OPEN_FACTS_ACCOUNTS_EVENT, sync);
  }, []);

  const shouldFocusPrice =
    Boolean(lookupSeed) && Boolean(editingItem?.name || lookupSeed?.name);
  const normalizedBarcode = normalizeBarcode(barcode);
  const canShareExternally =
    isValidRetailBarcode(normalizedBarcode) &&
    hasValidGs1CheckDigit(normalizedBarcode);
  const workerConfigured = isPriceWorkerConfigured();
  const connectedTargets = getConnectedOpenFactsTargets(accounts);

  const toggleShareTarget = (target: OpenFactsTarget, checked: boolean) => {
    setSelectedShareTargets((prev) =>
      checked
        ? prev.includes(target)
          ? prev
          : [...prev, target]
        : prev.filter((t) => t !== target),
    );
  };

  const handlePhotoChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setIsCompressingPhoto(true);
    setError(null);
    try {
      const compressed = await compressProductPhoto(file);
      setImageUrl(compressed.thumbnailDataUrl);
      setUploadPhotoBlob(compressed.uploadBlob);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not process selected photo.',
      );
    } finally {
      setIsCompressingPhoto(false);
    }
  };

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

    setIsSaving(true);
    try {
      const saved = await upsertCatalogItem({
        id: seedItem?.id,
        barcode: barcode.trim() || undefined,
        name: cleanName,
        brand: brand.trim() || undefined,
        category: category.trim() || undefined,
        imageUrl: imageUrl ?? null,
        nutrition,
        priceCents: parsedPrice,
        store: lookupSeed?.suggestedStore,
      });

      let shareResults: ContributeProductResult[] | undefined;
      if (
        workerConfigured &&
        canShareExternally &&
        selectedShareTargets.length > 0
      ) {
        const targetsToSend = selectedShareTargets.filter(
          (t) => Boolean(accounts[t]),
        );
        if (targetsToSend.length > 0) {
          shareResults = await Promise.all(
            targetsToSend.map(async (target) => {
              const creds = accounts[target]!;
              const prodRes = await contributeProductToOpenFoodFacts({
                target,
                userId: creds.userId,
                password: creds.password,
                barcode: normalizedBarcode,
                name: cleanName,
                brand: brand.trim() || undefined,
                category: category.trim() || undefined,
              });
              if (prodRes.ok && uploadPhotoBlob) {
                const imgRes = await contributeImageToOpenFacts({
                  target,
                  userId: creds.userId,
                  password: creds.password,
                  barcode: normalizedBarcode,
                  image: uploadPhotoBlob,
                });
                if (!imgRes.ok) {
                  return {
                    ok: false,
                    target,
                    error: `Product saved, but photo upload failed (${imgRes.error ?? 'Unknown error'})`,
                  };
                }
              }
              return prodRes;
            }),
          );
        }
      }

      onSaved?.(saved, shareResults);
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

      {nutrition && <NutritionDisclosure nutrition={nutrition} />}

      {/* Optional Product Photo (saved locally as compact thumbnail & uploaded if sharing) */}
      <div>
        <span className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]">
          Product Photo (Optional)
        </span>
        <input
          ref={photoInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => void handlePhotoChange(e)}
          className="hidden"
          aria-label="Upload product photo"
        />
        <div className="flex items-center gap-3">
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={name || 'Product preview'}
              className="h-12 w-12 shrink-0 rounded-xl border border-neutral-200/80 bg-white object-cover dark:border-neutral-800 dark:bg-neutral-900"
            />
          ) : (
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-dashed border-neutral-300 bg-neutral-50 text-[var(--text-muted)] dark:border-neutral-700 dark:bg-neutral-900/50">
              <Camera className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isCompressingPhoto}
              onClick={() => photoInputRef.current?.click()}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--brand-honey)]/60 hover:bg-neutral-50 disabled:opacity-50 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:bg-neutral-800"
            >
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              {isCompressingPhoto
                ? 'Compressing…'
                : imageUrl
                  ? 'Change Photo'
                  : 'Add Photo'}
            </button>

            {imageUrl && (
              <button
                type="button"
                onClick={() => {
                  setImageUrl(undefined);
                  setUploadPhotoBlob(null);
                }}
                aria-label="Remove photo"
                className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-[var(--text-muted)] transition hover:bg-neutral-100 hover:text-[var(--status-critical)] dark:hover:bg-neutral-800"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Remove
              </button>
            )}
          </div>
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
        {canShareExternally && (
          <div className="mt-2 space-y-2">
            {workerConfigured && connectedTargets.length > 0 && (
              <div className="space-y-1.5 rounded-xl border border-neutral-200/70 bg-neutral-50/60 p-2.5 dark:border-neutral-800 dark:bg-neutral-900/40">
                <p className="text-[11px] font-medium text-[var(--text-muted)]">
                  Share this product with:
                </p>
                <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                  {connectedTargets.map((meta) => (
                    <label
                      key={meta.id}
                      className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text-primary)]"
                    >
                      <HexCheckbox
                        checked={selectedShareTargets.includes(meta.id)}
                        ariaLabel={`Share with ${meta.label}`}
                        onChange={(checked) =>
                          toggleShareTarget(meta.id, checked)
                        }
                      />
                      <span>{meta.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--text-muted)]">
              <span>Help the open database:</span>
              <a
                href={`https://world.openfoodfacts.org/product/${encodeURIComponent(normalizedBarcode)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-[var(--brand-honey-text)] transition hover:underline dark:text-[var(--brand-nectar)]"
              >
                Open Food Facts
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
              <a
                href={`https://world.openbeautyfacts.org/product/${encodeURIComponent(normalizedBarcode)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-[var(--brand-honey-text)] transition hover:underline dark:text-[var(--brand-nectar)]"
              >
                Open Beauty Facts
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
              <a
                href={`https://world.openproductsfacts.org/product/${encodeURIComponent(normalizedBarcode)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-[var(--brand-honey-text)] transition hover:underline dark:text-[var(--brand-nectar)]"
              >
                Open Products Facts
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
              <a
                href={`https://prices.openfoodfacts.org/products/${encodeURIComponent(normalizedBarcode)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-[var(--brand-honey-text)] transition hover:underline dark:text-[var(--brand-nectar)]"
              >
                Open Prices
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </div>
          </div>
        )}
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
          {editingItem ? 'Update Item' : 'Confirm & Save'}
        </button>
      </div>
    </form>
  );
}
