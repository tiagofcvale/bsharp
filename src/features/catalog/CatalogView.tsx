import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  Globe,
  History,
  Package,
  Plus,
  ReceiptText,
  ScanBarcode,
  Search,
  ShoppingBasket,
  Trash2,
  X,
} from 'lucide-react';
import { deleteCatalogItem } from '@/db';
import { useBackHandler } from '@/hooks/useBackNavigation';
import type { ISODateString } from '@/domain/dates';
import type { Basket, CatalogItem } from '@/domain/models';
import { computePriceDelta } from '@/domain/money';
import {
  lookupProductByBarcode,
  OPEN_FACTS_TARGETS,
  resolveProductFromMetadata,
  searchOpenFoodFactsProducts,
  type OpenFoodFactsMetadata,
  type ProductLookupResult,
} from '@/services';
import { BarcodeScannerModal } from '@/components/scanner/BarcodeScannerModal';
import {
  AnimatedContent,
  BeeEmptyState,
  BeeLoader,
  ConfirmDialog,
  MoneyDisplay,
} from '@/components/ui';
import { ReceiptImportModal } from '@/features/imports';
import { AddCatalogToPlanModal } from './AddCatalogToPlanModal';
import { CatalogItemModal } from './CatalogItemModal';
import { PriceHistorySheet } from './PriceHistorySheet';

export interface CatalogViewProps {
  today: ISODateString;
  catalogItems: readonly CatalogItem[];
  baskets: readonly Basket[];
}

const ONLINE_RESULTS_PER_PAGE = 5;
const ONLINE_SEARCH_DEBOUNCE_MS = 400;

type SearchScope = 'local' | 'online';

interface PreviewImageState {
  url: string;
  title: string;
  subtitle?: string;
}

function toHighResProductImageUrl(url: string): string {
  // Open Food / Beauty / Products Facts thumbnails end in `.100.jpg` or `.200.jpg`;
  // `.400.jpg` loads the sharp medium-large product image.
  return url.replace(/\.(100|200)(\.[a-z]+)$/i, '.400$2');
}

function HexCountBadge({
  value,
  active,
}: {
  value: number | string;
  active: boolean;
}) {
  const display =
    typeof value === 'number' && value > 99 ? '99+' : String(value);
  const compactText = display.length >= 3 ? 'text-[8px]' : 'text-[10px]';

  return (
    <span className="relative inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center">
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="absolute inset-0 h-full w-full"
      >
        <polygon
          points="12,1.2 21.4,6.6 21.4,17.4 12,22.8 2.6,17.4 2.6,6.6"
          strokeWidth="1.25"
          className={
            active
              ? 'fill-black/14 stroke-black/20'
              : 'fill-amber-500/14 stroke-amber-500/35 dark:fill-amber-400/15 dark:stroke-amber-400/35'
          }
        />
      </svg>
      <span
        className={`relative font-mono leading-none tabular-nums ${compactText} ${
          active
            ? 'font-bold text-[#111111]'
            : 'font-semibold text-[var(--brand-honey-text)] dark:text-[var(--brand-nectar)]'
        }`}
      >
        {display}
      </span>
    </span>
  );
}

export function CatalogView({ today, catalogItems, baskets }: CatalogViewProps) {
  const [query, setQuery] = useState('');
  const [searchScope, setSearchScope] = useState<SearchScope>('local');
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false);
  const [isLookingUp, setIsLookingUp] = useState(false);

  const [isItemModalOpen, setIsItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<CatalogItem | null>(null);
  const [lookupSeed, setLookupSeed] = useState<ProductLookupResult | null>(null);

  const [historyItem, setHistoryItem] = useState<CatalogItem | null>(null);
  const [planItem, setPlanItem] = useState<CatalogItem | null>(null);
  const [deletingItem, setDeletingItem] = useState<CatalogItem | null>(null);
  const [previewImage, setPreviewImage] = useState<PreviewImageState | null>(
    null,
  );
  useBackHandler(previewImage !== null, () => setPreviewImage(null));
  const [shareNotice, setShareNotice] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!shareNotice) return;
    const timer = setTimeout(() => setShareNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [shareNotice]);

  useEffect(() => {
    if (!previewImage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPreviewImage(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewImage]);

  // Online Open Food Facts (Portugal) search state
  const [onlineResults, setOnlineResults] = useState<OpenFoodFactsMetadata[]>([]);
  const [onlineSearchedQuery, setOnlineSearchedQuery] = useState<string | null>(
    null,
  );
  const [onlinePage, setOnlinePage] = useState(1);
  const [isSearchingOnline, setIsSearchingOnline] = useState(false);
  const [resolvingOnlineBarcode, setResolvingOnlineBarcode] = useState<
    string | null
  >(null);
  const searchRequestIdRef = useRef(0);

  const plannedBaskets = useMemo(
    () => baskets.filter((b) => b.status === 'planned'),
    [baskets],
  );

  const localByBarcode = useMemo(() => {
    const map = new Map<string, CatalogItem>();
    for (const item of catalogItems) {
      if (item.barcode) {
        map.set(item.barcode, item);
      }
    }
    return map;
  }, [catalogItems]);

  const trimmedQuery = query.trim();
  const canSearchOnline = trimmedQuery.length >= 2;
  const hasSearchedCurrentQuery =
    canSearchOnline && onlineSearchedQuery === trimmedQuery;
  const isOnline =
    typeof navigator === 'undefined' ? true : navigator.onLine !== false;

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

  const onlineTotalPages = Math.max(
    1,
    Math.ceil(onlineResults.length / ONLINE_RESULTS_PER_PAGE),
  );
  const safeOnlinePage = Math.min(onlinePage, onlineTotalPages);
  const paginatedOnlineResults = useMemo(() => {
    const start = (safeOnlinePage - 1) * ONLINE_RESULTS_PER_PAGE;
    return onlineResults.slice(start, start + ONLINE_RESULTS_PER_PAGE);
  }, [onlineResults, safeOnlinePage]);

  const shouldAutoSearchOnline =
    searchScope === 'online' && canSearchOnline && isOnline;

  const runOnlineSearch = useCallback(async (targetQuery: string) => {
    const requestId = ++searchRequestIdRef.current;
    setIsSearchingOnline(true);
    try {
      const results = await searchOpenFoodFactsProducts(targetQuery);
      if (searchRequestIdRef.current !== requestId) {
        return;
      }
      setOnlineResults(results);
      setOnlinePage(1);
      setOnlineSearchedQuery(targetQuery);
    } finally {
      if (searchRequestIdRef.current === requestId) {
        setIsSearchingOnline(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!shouldAutoSearchOnline) {
      return;
    }
    if (onlineSearchedQuery === trimmedQuery) {
      return;
    }

    const timer = setTimeout(() => {
      void runOnlineSearch(trimmedQuery);
    }, ONLINE_SEARCH_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [
    shouldAutoSearchOnline,
    onlineSearchedQuery,
    trimmedQuery,
    runOnlineSearch,
  ]);

  const handleSelectOnlineProduct = async (product: OpenFoodFactsMetadata) => {
    setResolvingOnlineBarcode(product.barcode);
    try {
      const resolved = await resolveProductFromMetadata(product);
      setEditingItem(null);
      setLookupSeed(resolved);
      setIsItemModalOpen(true);
    } finally {
      setResolvingOnlineBarcode(null);
    }
  };

  return (
    <div className="space-y-8">
      {/* Clean Borderless Top Search Bar + Action Row */}
      <div className="space-y-2.5">
        <div className="relative w-full">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Search local catalog"
            placeholder={
              searchScope === 'online'
                ? 'Search online by product or brand…'
                : 'Search product, brand, or EAN barcode…'
            }
            value={query}
            onChange={(e) => {
              const nextQuery = e.target.value;
              setQuery(nextQuery);
              if (onlineSearchedQuery !== nextQuery.trim()) {
                searchRequestIdRef.current += 1;
                setOnlineSearchedQuery(null);
                setOnlineResults([]);
                setOnlinePage(1);
                setIsSearchingOnline(false);
              }
            }}
            onKeyDown={(e) => {
              if (
                e.key === 'Enter' &&
                shouldAutoSearchOnline &&
                onlineSearchedQuery !== trimmedQuery
              ) {
                e.preventDefault();
                void runOnlineSearch(trimmedQuery);
              }
            }}
            className="h-11 w-full rounded-xl border border-amber-200/70 bg-white pr-3.5 pl-10 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/70 focus:border-[var(--brand-honey)] focus:ring-2 focus:ring-amber-500/25 focus:outline-none dark:border-neutral-800 dark:bg-neutral-900/60 dark:focus:bg-neutral-900"
          />
        </div>

        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            disabled={isLookingUp}
            onClick={() => setIsScannerOpen(true)}
            aria-label="Scan Barcode"
            title="Scan Barcode"
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[var(--brand-honey)] px-3 text-xs font-bold text-[#111111] transition hover:bg-[var(--brand-nectar)] disabled:opacity-60"
          >
            {isLookingUp ? (
              <BeeLoader size="sm" />
            ) : (
              <>
                <ScanBarcode className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Scan</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setIsReceiptModalOpen(true)}
            aria-label="Import Receipt"
            title="Import Digital Receipt"
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:bg-neutral-800"
          >
            <ReceiptText className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Receipt</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingItem(null);
              setLookupSeed(null);
              setIsItemModalOpen(true);
            }}
            aria-label="Add Manual Item"
            title="Add Manual Item"
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:bg-neutral-800"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Add</span>
          </button>
        </div>

        {/* Thematic Honey Source Switcher: My Catalog | Online */}
        <div className="flex items-center justify-end gap-2">
          {!isOnline && searchScope === 'online' && (
            <span className="text-[11px] text-[var(--text-muted)]">Offline</span>
          )}
          <div
            role="tablist"
            aria-label="Catalog search source"
            className="inline-flex items-center gap-0.5 rounded-full border border-amber-300/70 bg-[#FEF8E2] p-0.5 shadow-2xs dark:border-amber-500/25 dark:bg-amber-950/25"
          >
            <button
              type="button"
              role="tab"
              aria-selected={searchScope === 'local'}
              onClick={() => setSearchScope('local')}
              className={`inline-flex h-8 items-center gap-1.5 rounded-full pr-2 pl-3 text-xs font-semibold transition-all ${
                searchScope === 'local'
                  ? 'bg-[var(--brand-honey)] font-bold text-[#111111] shadow-xs shadow-amber-500/25'
                  : 'text-[var(--brand-honey-text)]/80 hover:text-[var(--text-primary)] dark:text-amber-200/70 dark:hover:text-amber-100'
              }`}
            >
              <span>My Catalog</span>
              <HexCountBadge
                value={filteredItems.length}
                active={searchScope === 'local'}
              />
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={searchScope === 'online'}
              onClick={() => setSearchScope('online')}
              className={`inline-flex h-8 items-center gap-1.5 rounded-full pr-2 pl-3 text-xs font-semibold transition-all ${
                searchScope === 'online'
                  ? 'bg-[var(--brand-honey)] font-bold text-[#111111] shadow-xs shadow-amber-500/25'
                  : 'text-[var(--brand-honey-text)]/80 hover:text-[var(--text-primary)] dark:text-amber-200/70 dark:hover:text-amber-100'
              }`}
            >
              <Globe
                className={`h-3.5 w-3.5 ${
                  searchScope === 'online'
                    ? 'text-[#111111]'
                    : 'text-[var(--brand-honey-text)] dark:text-[var(--brand-nectar)]'
                }`}
                aria-hidden="true"
              />
              <span>Online</span>
              <HexCountBadge
                value={hasSearchedCurrentQuery ? onlineResults.length : '–'}
                active={searchScope === 'online'}
              />
            </button>
          </div>
        </div>
      </div>

      {shareNotice && (
        <div
          role="status"
          className={`flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-xs font-medium ${
            shareNotice.tone === 'success'
              ? 'bg-[#10B981]/12 text-[#047857] dark:text-[#34D399]'
              : 'bg-[#F59E0B]/15 text-[#B45309] dark:text-[#FBBF24]'
          }`}
        >
          <span>{shareNotice.text}</span>
          <button
            type="button"
            onClick={() => setShareNotice(null)}
            aria-label="Dismiss notification"
            className="shrink-0 opacity-70 transition hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Open Borderless Personal Price Catalog */}
      {searchScope === 'local' && (
        <section>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Personal Price Catalog
            </h2>
            <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
              {filteredItems.length} / {catalogItems.length}
            </span>
          </div>

          {filteredItems.length === 0 ? (
            <div className="mt-2">
              <BeeEmptyState
                compact
                title={
                  catalogItems.length === 0
                    ? 'Empty catalog'
                    : 'No products found'
                }
                message={
                  catalogItems.length === 0
                    ? 'Scan an EAN barcode or add a product manually to track prices.'
                    : 'Try searching by another name, brand, or EAN barcode.'
                }
              />
            </div>
          ) : (
          <ul className="mt-3 divide-y divide-neutral-100 dark:divide-neutral-800/60">
            {filteredItems.map((item, idx) => {
              const historyLen = item.priceHistory.length;
              const delta =
                historyLen >= 2
                  ? computePriceDelta(
                      item.priceHistory[historyLen - 2].priceCents,
                      item.currentPriceCents,
                    )
                  : null;
              const openEditItem = () => {
                setLookupSeed(null);
                setEditingItem(item);
                setIsItemModalOpen(true);
              };
              return (
                <AnimatedContent
                  key={item.id}
                  as="li"
                  delay={Math.min(idx, 8) * 0.025}
                  className="-mx-2 flex cursor-pointer items-center justify-between gap-3 rounded-xl px-2 py-3 transition hover:bg-neutral-50/70 dark:hover:bg-neutral-900/40"
                >
                  {/* Left: Optional Thumbnail + Product Name + Subtle Meta */}
                  <div
                    role="button"
                    tabIndex={0}
                    aria-label={`Edit ${item.name}`}
                    onClick={openEditItem}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openEditItem();
                      }
                    }}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left focus:outline-none"
                  >
                    {item.imageUrl && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPreviewImage({
                            url: toHighResProductImageUrl(item.imageUrl!),
                            title: item.name,
                            subtitle: [item.brand, item.category]
                              .filter(Boolean)
                              .join(' · '),
                          });
                        }}
                        aria-label={`Enlarge image of ${item.name}`}
                        title="Tap to enlarge"
                        className="group relative h-9 w-9 shrink-0 cursor-zoom-in overflow-hidden rounded-lg border border-neutral-200/70 bg-white transition hover:ring-2 hover:ring-[var(--brand-honey)]/60 focus:ring-2 focus:ring-[var(--brand-honey)] focus:outline-none dark:border-neutral-800 dark:bg-neutral-900"
                      >
                        <img
                          src={item.imageUrl}
                          alt=""
                          loading="lazy"
                          className="h-full w-full object-cover transition duration-200 group-hover:scale-105"
                        />
                      </button>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                        {item.name}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--text-muted)]">
                        <span>
                          {[item.brand, item.category].filter(Boolean).join(' · ') ||
                            'Custom'}
                        </span>
                        {item.barcode && (
                          <span className="font-mono text-[10px] tabular-nums opacity-70">
                            {item.barcode}
                          </span>
                        )}
                        {historyLen > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setHistoryItem(item);
                            }}
                            aria-label={`Price history for ${item.name}`}
                            className="inline-flex items-center gap-0.5 font-mono text-[10px] tabular-nums text-[var(--text-muted)] opacity-75 transition hover:text-[var(--text-primary)] hover:opacity-100"
                          >
                            <History className="h-3 w-3" aria-hidden="true" />
                            {historyLen}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right: Price + Small Variation Badge + Compact Add-to-Plan + Delete */}
                  <div className="flex shrink-0 items-center gap-2">
                    <div
                      onClick={openEditItem}
                      className="flex items-center gap-1.5"
                    >
                      {delta &&
                        delta.direction !== 'same' &&
                        delta.percentChange !== null && (
                          <span
                            className={`inline-block rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                              delta.direction === 'up'
                                ? 'bg-[#EF4444]/10 text-[#B91C1C] dark:text-[#F87171]'
                                : 'bg-[#10B981]/10 text-[#047857] dark:text-[#34D399]'
                            }`}
                          >
                            {delta.percentChange > 0 ? '+' : ''}
                            {delta.percentChange}%
                          </span>
                        )}
                      <MoneyDisplay
                        cents={item.currentPriceCents}
                        className="text-sm font-bold"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPlanItem(item);
                      }}
                      aria-label={`Add ${item.name} to plan`}
                      title="Add to Plan"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-200 bg-white text-[var(--text-muted)] transition hover:border-[var(--brand-honey)]/50 hover:text-[var(--brand-honey-text)] dark:border-neutral-800 dark:bg-neutral-900"
                    >
                      <ShoppingBasket className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeletingItem(item);
                      }}
                      aria-label={`Delete ${item.name}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)]/75 transition hover:bg-neutral-200/60 hover:text-[var(--status-critical)] dark:hover:bg-neutral-800"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </AnimatedContent>
              );
            })}
          </ul>
        )}
        </section>
      )}

      {/* Online Open Food Facts Discovery */}
      {searchScope === 'online' && (
        <section aria-label="Discover Online">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Globe
                className="h-3.5 w-3.5 text-[var(--brand-honey-text)] dark:text-[var(--brand-nectar)]"
                aria-hidden="true"
              />
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Discover Online
              </h2>
              {isSearchingOnline && <BeeLoader size="sm" />}
            </div>
            {hasSearchedCurrentQuery && (
              <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
                {onlineResults.length} found
              </span>
            )}
          </div>

          {!isOnline ? (
            <div className="mt-2">
              <BeeEmptyState
                compact
                title="You're offline"
                message="Reconnect to search products online."
              />
            </div>
          ) : !canSearchOnline ? (
            <div className="mt-2">
              <BeeEmptyState
                compact
                title="Start typing to search"
                message="Search by product name or brand to discover items online."
              />
            </div>
          ) : isSearchingOnline || !hasSearchedCurrentQuery ? (
            <div className="mt-2 flex items-center gap-2.5 rounded-xl border border-neutral-200/70 bg-neutral-50/50 px-3.5 py-3 text-xs text-[var(--text-muted)] dark:border-neutral-800 dark:bg-neutral-900/40">
              <BeeLoader size="sm" />
              <span>Searching online…</span>
            </div>
          ) : onlineResults.length === 0 ? (
            <div className="mt-2">
              <BeeEmptyState
                compact
                title="No products found"
                message="Try searching by another name or brand, or add it manually above."
              />
            </div>
          ) : (
            <>
              <ul className="mt-2 divide-y divide-neutral-100 dark:divide-neutral-800/60">
                {paginatedOnlineResults.map((product, idx) => {
                  const existingLocal = localByBarcode.get(product.barcode);
                  const isResolving = resolvingOnlineBarcode === product.barcode;
                  const isDisabled = resolvingOnlineBarcode !== null;
                  const handleRowAction = () => {
                    if (existingLocal) {
                      setLookupSeed(null);
                      setEditingItem(existingLocal);
                      setIsItemModalOpen(true);
                    } else if (!isDisabled) {
                      void handleSelectOnlineProduct(product);
                    }
                  };
                  return (
                    <AnimatedContent
                      key={product.barcode}
                      as="li"
                      delay={Math.min(idx, 8) * 0.02}
                      className="-mx-2 rounded-xl transition hover:bg-neutral-50/70 dark:hover:bg-neutral-900/40"
                    >
                      <div
                        role="button"
                        tabIndex={0}
                        aria-disabled={!existingLocal && isDisabled}
                        aria-label={
                          existingLocal
                            ? `Edit ${existingLocal.name}`
                            : `Add ${product.name} from Open Food Facts`
                        }
                        onClick={handleRowAction}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleRowAction();
                          }
                        }}
                        className={`flex cursor-pointer items-center justify-between gap-3 px-2 py-2.5 focus:outline-none ${
                          !existingLocal && isDisabled ? 'opacity-60' : ''
                        }`}
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          {product.imageUrl ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPreviewImage({
                                  url: toHighResProductImageUrl(product.imageUrl!),
                                  title: product.name,
                                  subtitle: [product.brand, product.category]
                                    .filter(Boolean)
                                    .join(' · '),
                                });
                              }}
                              aria-label={`Enlarge image of ${product.name}`}
                              title="Tap to enlarge"
                              className="group relative h-9 w-9 shrink-0 cursor-zoom-in overflow-hidden rounded-lg border border-neutral-200/70 bg-white transition hover:ring-2 hover:ring-[var(--brand-honey)]/60 focus:ring-2 focus:ring-[var(--brand-honey)] focus:outline-none dark:border-neutral-800 dark:bg-neutral-900"
                            >
                              <img
                                src={product.imageUrl}
                                alt=""
                                loading="lazy"
                                className="h-full w-full object-cover transition duration-200 group-hover:scale-105"
                              />
                            </button>
                          ) : (
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-amber-200/60 bg-[#FEF7E6]/70 text-[var(--brand-honey-text)] dark:border-neutral-800 dark:bg-neutral-900 dark:text-[var(--brand-nectar)]">
                              <Package className="h-4 w-4" aria-hidden="true" />
                            </div>
                          )}

                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                              {product.name}
                            </p>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--text-muted)]">
                              <span>
                                {[product.brand, product.category]
                                  .filter(Boolean)
                                  .join(' · ') || 'Open Food Facts'}
                              </span>
                              <span className="font-mono text-[10px] tabular-nums opacity-70">
                                {product.barcode}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          {existingLocal ? (
                            <>
                              <span className="rounded-md bg-[#10B981]/10 px-2 py-1 text-[10px] font-semibold text-[#047857] dark:text-[#34D399]">
                                Saved
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setPlanItem(existingLocal);
                                }}
                                aria-label={`Add ${existingLocal.name} to plan`}
                                title="Add to Plan"
                                className="flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-200 bg-white text-[var(--text-muted)] transition hover:border-[var(--brand-honey)]/50 hover:text-[var(--brand-honey-text)] dark:border-neutral-800 dark:bg-neutral-900"
                              >
                                <ShoppingBasket className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </>
                          ) : (
                            <span className="inline-flex h-8 items-center gap-1 px-2 text-xs font-semibold text-[var(--brand-honey-text)] dark:text-[var(--brand-nectar)]">
                              {isResolving ? (
                                <BeeLoader size="sm" />
                              ) : (
                                <>
                                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                  Add
                                </>
                              )}
                            </span>
                          )}
                        </div>
                      </div>
                    </AnimatedContent>
                  );
                })}
              </ul>

              {onlineTotalPages > 1 && (
                <div className="mt-2 flex items-center justify-between border-t border-neutral-100 pt-2.5 dark:border-neutral-800/60">
                  <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
                    {(safeOnlinePage - 1) * ONLINE_RESULTS_PER_PAGE + 1}–
                    {Math.min(
                      safeOnlinePage * ONLINE_RESULTS_PER_PAGE,
                      onlineResults.length,
                    )}{' '}
                    / {onlineResults.length}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safeOnlinePage <= 1}
                      onClick={() =>
                        setOnlinePage((prev) => Math.max(1, prev - 1))
                      }
                      aria-label="Previous online search page"
                      title="Previous page"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-200 bg-white text-[var(--text-primary)] transition hover:border-[var(--brand-honey)]/60 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:bg-neutral-800"
                    >
                      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <span className="min-w-[3.25rem] text-center font-mono text-xs tabular-nums text-[var(--text-muted)]">
                      {safeOnlinePage} / {onlineTotalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safeOnlinePage >= onlineTotalPages}
                      onClick={() =>
                        setOnlinePage((prev) =>
                          Math.min(onlineTotalPages, prev + 1),
                        )
                      }
                      aria-label="Next online search page"
                      title="Next page"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-200 bg-white text-[var(--text-primary)] transition hover:border-[var(--brand-honey)]/60 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:bg-neutral-800"
                    >
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      )}

      <BarcodeScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        onDetected={(code) => void handleBarcodeDetected(code)}
      />

      <ReceiptImportModal
        isOpen={isReceiptModalOpen}
        onClose={() => setIsReceiptModalOpen(false)}
        today={today}
        catalogItems={catalogItems}
        plannedBaskets={plannedBaskets}
      />

      <CatalogItemModal
        isOpen={isItemModalOpen}
        onClose={() => {
          setIsItemModalOpen(false);
          setEditingItem(null);
          setLookupSeed(null);
        }}
        onSaved={(saved, shareResults) => {
          if (shareResults && shareResults.length > 0) {
            const labelOf = (t?: string) =>
              OPEN_FACTS_TARGETS.find((m) => m.id === t)?.label ??
              'Open Facts';
            const succeeded = shareResults.filter((r) => r.ok);
            const failed = shareResults.filter((r) => !r.ok);

            if (failed.length === 0) {
              const names = succeeded.map((r) => labelOf(r.target)).join(', ');
              const envSuffix = succeeded.some(
                (r) => r.environment === 'staging',
              )
                ? ' (staging)'
                : '';
              setShareNotice({
                tone: 'success',
                text: `Saved & shared “${saved.name}” with ${names}${envSuffix}.`,
              });
            } else {
              const errMsg = failed
                .map(
                  (r) => `${labelOf(r.target)}: ${r.error ?? 'Unknown error'}`,
                )
                .join('; ');
              setShareNotice({
                tone: 'error',
                text: `Saved locally, but sharing failed (${errMsg}).`,
              });
            }
          }
          if (searchScope === 'online') {
            setSearchScope('local');
            setQuery('');
            searchRequestIdRef.current += 1;
            setOnlineSearchedQuery(null);
            setOnlineResults([]);
            setOnlinePage(1);
            setIsSearchingOnline(false);
          }
        }}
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

      {previewImage &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Product image: ${previewImage.title}`}
            onClick={() => setPreviewImage(null)}
            className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative flex max-w-md flex-col items-center gap-3"
            >
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                aria-label="Close image preview"
                className="absolute -top-3 -right-3 flex h-9 w-9 items-center justify-center rounded-full bg-neutral-900/90 text-white shadow-lg ring-1 ring-white/20 transition hover:bg-neutral-800"
              >
                <X className="h-4.5 w-4.5" aria-hidden="true" />
              </button>
              <img
                src={previewImage.url}
                alt={previewImage.title}
                className="max-h-[75vh] max-w-[88vw] rounded-2xl bg-white object-contain shadow-2xl"
              />
              <div className="text-center">
                <p className="text-sm font-semibold text-white">
                  {previewImage.title}
                </p>
                {previewImage.subtitle && (
                  <p className="mt-0.5 text-xs text-neutral-300">
                    {previewImage.subtitle}
                  </p>
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
