import { useMemo, useState } from 'react';
import {
  History,
  Loader2,
  Pencil,
  Plus,
  ScanBarcode,
  Search,
  ShoppingBasket,
  Trash2,
} from 'lucide-react';
import { deleteCatalogItem } from '@/db';
import type { ISODateString } from '@/domain/dates';
import type { Basket, CatalogItem } from '@/domain/models';
import { computePriceDelta } from '@/domain/money';
import { lookupProductByBarcode, type ProductLookupResult } from '@/services';
import { BarcodeScannerModal } from '@/components/scanner/BarcodeScannerModal';
import { ConfirmDialog, MoneyDisplay } from '@/components/ui';
import { AddCatalogToPlanModal } from './AddCatalogToPlanModal';
import { CatalogItemModal } from './CatalogItemModal';
import { PriceHistorySheet } from './PriceHistorySheet';

export interface CatalogViewProps {
  today: ISODateString;
  catalogItems: readonly CatalogItem[];
  baskets: readonly Basket[];
}

export function CatalogView({ today, catalogItems, baskets }: CatalogViewProps) {
  const [query, setQuery] = useState('');
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [isLookingUp, setIsLookingUp] = useState(false);

  const [isItemModalOpen, setIsItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<CatalogItem | null>(null);
  const [lookupSeed, setLookupSeed] = useState<ProductLookupResult | null>(null);

  const [historyItem, setHistoryItem] = useState<CatalogItem | null>(null);
  const [planItem, setPlanItem] = useState<CatalogItem | null>(null);
  const [deletingItem, setDeletingItem] = useState<CatalogItem | null>(null);

  const plannedBaskets = useMemo(
    () => baskets.filter((b) => b.status === 'planned'),
    [baskets],
  );

  const filteredItems = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) {
      return catalogItems;
    }
    return catalogItems.filter(
      (item) =>
        item.name.toLowerCase().includes(normalized) ||
        (item.brand && item.brand.toLowerCase().includes(normalized)) ||
        (item.category && item.category.toLowerCase().includes(normalized)) ||
        (item.barcode && item.barcode.includes(normalized)),
    );
  }, [catalogItems, query]);

  const handleBarcodeDetected = async (barcode: string) => {
    setIsScannerOpen(false);
    setIsLookingUp(true);
    try {
      const result = await lookupProductByBarcode(barcode);
      setEditingItem(null);
      setLookupSeed(result);
      setIsItemModalOpen(true);
    } finally {
      setIsLookingUp(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Primary Scanner & Manual Creation Controls */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs">
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={isLookingUp}
            onClick={() => setIsScannerOpen(true)}
            className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--brand-honey)] px-4 text-sm font-bold text-[#0F0F12] transition hover:bg-[var(--brand-nectar)] disabled:opacity-60"
          >
            {isLookingUp ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Looking up barcode…
              </>
            ) : (
              <>
                <ScanBarcode className="h-5 w-5" aria-hidden="true" />
                Scan Barcode
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingItem(null);
              setLookupSeed(null);
              setIsItemModalOpen(true);
            }}
            className="flex h-12 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 text-xs font-bold text-[var(--text-primary)] transition hover:opacity-90"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Manual Item
          </button>
        </div>

        {/* Instant Local Search (US-06) */}
        <div className="relative mt-3">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Search local catalog"
            placeholder="Search by product name, brand, category, or EAN…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="h-12 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] pr-3.5 pl-10 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/60 focus:border-[var(--brand-honey)] focus:outline-none"
          />
        </div>
      </section>

      {/* Personal Catalog List */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-[var(--text-primary)]">
            Personal Price Catalog
          </h2>
          <span className="text-xs text-[var(--text-muted)]">
            {filteredItems.length} of {catalogItems.length} items
          </span>
        </div>

        {filteredItems.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-[var(--border-subtle)] p-5 text-center text-xs text-[var(--text-muted)]">
            {catalogItems.length === 0
              ? 'Your local catalog is empty. Scan a product barcode or create a manual item (like Butcher, Produce, or Fuel) to start tracking prices.'
              : 'No catalog items match your search.'}
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-[var(--border-subtle)]">
            {filteredItems.map((item) => {
              const historyLen = item.priceHistory.length;
              const delta =
                historyLen >= 2
                  ? computePriceDelta(
                      item.priceHistory[historyLen - 2].priceCents,
                      item.currentPriceCents,
                    )
                  : null;

              return (
                <li key={item.id} className="py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-[var(--text-primary)]">
                        {item.name}
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                        {[item.brand, item.category].filter(Boolean).join(' · ') ||
                          'Custom item'}
                        {item.barcode ? (
                          <span className="ml-2 font-mono text-[11px] tabular-nums">
                            EAN {item.barcode}
                          </span>
                        ) : null}
                      </p>
                    </div>

                    <div className="text-right">
                      <MoneyDisplay
                        cents={item.currentPriceCents}
                        className="text-base font-extrabold"
                      />
                      {delta && delta.direction !== 'same' && (
                        <div className="mt-0.5">
                          <span
                            className={`inline-block rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                              delta.direction === 'up'
                                ? 'bg-[#EF4444]/12 text-[#B91C1C] dark:text-[#F87171]'
                                : 'bg-[#10B981]/12 text-[#047857] dark:text-[#34D399]'
                            }`}
                          >
                            <MoneyDisplay
                              cents={delta.diffCents}
                              showPlusSign={true}
                              tone={delta.direction === 'up' ? 'negative' : 'positive'}
                            />
                            {delta.percentChange !== null
                              ? ` (${delta.percentChange > 0 ? '+' : ''}${delta.percentChange}%)`
                              : ''}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setPlanItem(item)}
                      className="flex h-10 items-center gap-1.5 rounded-xl bg-[var(--brand-honey)] px-3 text-xs font-bold text-[#0F0F12] transition hover:bg-[var(--brand-nectar)]"
                    >
                      <ShoppingBasket className="h-3.5 w-3.5" aria-hidden="true" />
                      Add to Plan
                    </button>

                    <div className="flex items-center gap-1">
                      {item.priceHistory.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setHistoryItem(item)}
                          aria-label={`Price history for ${item.name}`}
                          className="flex h-10 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        >
                          <History className="h-3.5 w-3.5" aria-hidden="true" />
                          {item.priceHistory.length}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setLookupSeed(null);
                          setEditingItem(item);
                          setIsItemModalOpen(true);
                        }}
                        aria-label={`Edit ${item.name}`}
                        className="flex h-10 w-10 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingItem(item)}
                        aria-label={`Delete ${item.name}`}
                        className="flex h-10 w-10 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--status-critical)]"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <BarcodeScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        onDetected={(code) => void handleBarcodeDetected(code)}
      />

      <CatalogItemModal
        isOpen={isItemModalOpen}
        onClose={() => {
          setIsItemModalOpen(false);
          setEditingItem(null);
          setLookupSeed(null);
        }}
        today={today}
        plannedBaskets={plannedBaskets}
        editingItem={editingItem}
        lookupSeed={lookupSeed}
      />

      <PriceHistorySheet
        item={historyItem}
        onClose={() => setHistoryItem(null)}
      />

      <AddCatalogToPlanModal
        item={planItem}
        onClose={() => setPlanItem(null)}
        today={today}
        plannedBaskets={plannedBaskets}
      />

      <ConfirmDialog
        isOpen={deletingItem !== null}
        title="Delete Catalog Item?"
        description={
          deletingItem
            ? `Remove "${deletingItem.name}" and its price history from your local catalog?`
            : ''
        }
        confirmLabel="Delete Item"
        tone="danger"
        onCancel={() => setDeletingItem(null)}
        onConfirm={() => {
          if (deletingItem) {
            void deleteCatalogItem(deletingItem.id);
          }
          setDeletingItem(null);
        }}
      />
    </div>
  );
}
