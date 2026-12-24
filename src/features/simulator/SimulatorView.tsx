import { useMemo, useState } from 'react';
import {
  Check,
  FolderPlus,
  Pencil,
  Plus,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import {
  deleteBasket,
  deletePlannedItem,
  toggleBasketActive,
  togglePlannedItemActive,
} from '@/db';
import type { ISODateString } from '@/domain/dates';
import type { Basket, CatalogItem, PlannedItem } from '@/domain/models';
import { multiplyCents } from '@/domain/money';
import {
  calculateBasketSubtotalCents,
  type ForecastResult,
} from '@/engine/forecast';
import {
  AnimatedContent,
  BeeEmptyState,
  ConfirmDialog,
  CountUpMoney,
  HexCheckbox,
  HoneycombPattern,
  MoneyDisplay,
} from '@/components/ui';
import { BasketModal } from './BasketModal';
import { PlannedItemModal } from './PlannedItemModal';
import {
  ReconcilePurchaseModal,
  type ReconcileTarget,
} from './ReconcilePurchaseModal';

export interface SimulatorViewProps {
  today: ISODateString;
  baskets: readonly Basket[];
  plannedItems: readonly PlannedItem[];
  catalogItems: readonly CatalogItem[];
  forecast: ForecastResult;
  onStartShopMode?: (options?: { linkedBasketId?: string }) => void;
}

export function SimulatorView({
  today,
  baskets,
  plannedItems,
  catalogItems,
  forecast,
  onStartShopMode,
}: SimulatorViewProps) {
  const [isBasketModalOpen, setIsBasketModalOpen] = useState(false);
  const [isItemModalOpen, setIsItemModalOpen] = useState(false);
  const [defaultBasketId, setDefaultBasketId] = useState<string | undefined>(
    undefined,
  );
  const [editingItem, setEditingItem] = useState<PlannedItem | null>(null);
  const [reconcileTarget, setReconcileTarget] = useState<ReconcileTarget | null>(
    null,
  );
  const [deletingBasket, setDeletingBasket] = useState<Basket | null>(null);

  const plannedBaskets = useMemo(
    () => baskets.filter((b) => b.status === 'planned'),
    [baskets],
  );

  const standaloneItems = useMemo(
    () =>
      plannedItems
        .filter(
          (it) =>
            it.basketId === undefined &&
            (it.status === 'planned' || it.status === 'purchased'),
        )
        .sort((a, b) => {
          if (a.status !== b.status) {
            return a.status === 'planned' ? -1 : 1;
          }
          return a.scheduledDate.localeCompare(b.scheduledDate);
        }),
    [plannedItems],
  );

  return (
    <div className="space-y-8">
      {/* Single Focal Block: Compact Live What-If Impact Bar */}
      <section className="relative overflow-hidden rounded-2xl border border-amber-200/70 bg-[#FEF8E2]/80 px-4 py-4 dark:border-neutral-800 dark:bg-neutral-900/60">
        <HoneycombPattern />
        <div
          className={`relative grid gap-2 border-b border-neutral-200/70 pb-3.5 dark:border-neutral-800/70 ${
            onStartShopMode ? 'grid-cols-3' : 'grid-cols-2'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              setEditingItem(null);
              setDefaultBasketId(undefined);
              setIsItemModalOpen(true);
            }}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[var(--brand-honey)] px-2.5 text-xs font-semibold whitespace-nowrap text-[#111111] transition hover:bg-[var(--brand-nectar)]"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Planned Item</span>
            <span className="sm:hidden">Item</span>
          </button>
          <button
            type="button"
            onClick={() => setIsBasketModalOpen(true)}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-2.5 text-xs font-medium whitespace-nowrap text-[var(--text-primary)] transition hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:bg-neutral-800"
          >
            <FolderPlus
              className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <span className="hidden sm:inline">New Basket</span>
            <span className="sm:hidden">Basket</span>
          </button>
          {onStartShopMode && (
            <button
              type="button"
              onClick={() => onStartShopMode()}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-2.5 text-xs font-medium whitespace-nowrap text-[var(--text-primary)] transition hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:bg-neutral-800"
            >
              <ShoppingCart
                className="h-3.5 w-3.5 shrink-0 text-[var(--brand-honey-text)]"
                aria-hidden="true"
              />
              <span className="hidden sm:inline">Shop Mode</span>
              <span className="sm:hidden">Shop</span>
            </button>
          )}
        </div>

        {/* 3 Essential Numbers in a clean horizontal bar */}
        <div className="relative mt-3.5 grid grid-cols-3 divide-x divide-neutral-200/70 dark:divide-neutral-800/70">
          <div className="pr-3">
            <span className="block text-[11px] font-medium text-[var(--text-muted)]">
              Simulado
            </span>
            <CountUpMoney
              cents={forecast.activeSimulatedTotalCents}
              tone="honey"
              className="mt-0.5 block text-sm font-bold sm:text-base"
            />
          </div>

          <div className="px-3">
            <span className="block text-[11px] font-medium text-[var(--text-muted)]">
              Mínimo
            </span>
            <CountUpMoney
              cents={forecast.lowestBalanceCents}
              tone={
                forecast.riskLevel === 'critical'
                  ? 'negative'
                  : forecast.riskLevel === 'warning'
                    ? 'honey'
                    : 'default'
              }
              className="mt-0.5 block text-sm font-bold sm:text-base"
            />
          </div>

          <div className="pl-3">
            <span className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-muted)]">
              Safe-to-Spend
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                  forecast.riskLevel === 'critical'
                    ? 'bg-red-500 dark:bg-red-400'
                    : forecast.riskLevel === 'warning'
                      ? 'bg-orange-500 dark:bg-orange-400'
                      : 'bg-[var(--brand-honey)]'
                }`}
              />
            </span>
            <CountUpMoney
              cents={forecast.safeToSpendCents}
              tone={
                forecast.riskLevel === 'critical'
                  ? 'negative'
                  : forecast.riskLevel === 'warning'
                    ? 'honey'
                    : 'default'
              }
              className="mt-0.5 block text-sm font-bold sm:text-base"
            />
          </div>
        </div>
      </section>

      {/* Open Borderless Planned Baskets */}
      {plannedBaskets.map((basket, basketIdx) => {
        const itemsInBasket = plannedItems.filter(
          (it) => it.basketId === basket.id && it.status === 'planned',
        );
        const activeSubtotal = calculateBasketSubtotalCents(
          basket.id,
          plannedItems,
          { activeOnly: true },
        );

        return (
          <AnimatedContent
            key={basket.id}
            as="section"
            delay={Math.min(basketIdx, 4) * 0.03}
            className={`transition ${basket.active ? '' : 'opacity-60'}`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="truncate text-sm font-semibold text-[var(--text-primary)]">
                  {basket.name}
                </h2>
                <p className="mt-0.5 font-mono text-xs tabular-nums text-[var(--text-muted)]">
                  {basket.targetDate} ·{' '}
                  <MoneyDisplay
                    cents={basket.active ? activeSubtotal : 0}
                    className="font-semibold text-[var(--text-primary)]"
                  />
                </p>
              </div>

              {/* Modern Toggle Switch + Subtle Delete */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  role="switch"
                  aria-checked={basket.active}
                  aria-label={`Include ${basket.name} in forecast`}
                  onClick={() => void toggleBasketActive(basket.id, !basket.active)}
                  className={`relative inline-flex h-6 w-10 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                    basket.active
                      ? 'bg-[var(--brand-honey)]'
                      : 'bg-neutral-200 dark:bg-neutral-800'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-xs transition-transform ${
                      basket.active ? 'translate-x-4.5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => setDeletingBasket(basket)}
                  aria-label={`Delete basket ${basket.name}`}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)]/75 transition hover:bg-neutral-100 hover:text-[var(--status-critical)] dark:hover:bg-neutral-900"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {itemsInBasket.length === 0 ? (
              <div className="mt-2">
                <BeeEmptyState
                  compact
                  message="Cesto vazio. Adiciona um item abaixo para simular o custo."
                />
              </div>
            ) : (
              <ul className="mt-3 divide-y divide-neutral-100 dark:divide-neutral-800/60">
                {itemsInBasket.map((item, idx) => {
                  const lineTotal = multiplyCents(item.unitPriceCents, item.quantity);

                  return (
                    <AnimatedContent
                      key={item.id}
                      as="li"
                      delay={Math.min(idx, 8) * 0.02}
                      className={`-mx-2 flex items-center justify-between gap-2 rounded-xl px-2 py-2.5 transition hover:bg-neutral-50/70 dark:hover:bg-neutral-900/40 ${
                        item.active ? '' : 'opacity-55'
                      }`}
                    >
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                        <HexCheckbox
                          checked={item.active}
                          ariaLabel={`Toggle ${item.name}`}
                          onChange={(checked) =>
                            void togglePlannedItemActive(item.id, checked)
                          }
                        />
                        <span className="min-w-0">
                          <span
                            className={`block truncate text-sm font-medium ${
                              item.active
                                ? 'text-[var(--text-primary)]'
                                : 'line-through text-[var(--text-muted)]'
                            }`}
                          >
                            {item.name}
                          </span>
                          <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                            {item.quantity} × <MoneyDisplay cents={item.unitPriceCents} />
                          </span>
                        </span>
                      </label>

                      <div className="flex shrink-0 items-center gap-1">
                        <MoneyDisplay
                          cents={lineTotal}
                          tone={item.active ? 'default' : 'muted'}
                          className="text-xs font-semibold"
                        />
                        <div className="ml-1 flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingItem(item);
                              setIsItemModalOpen(true);
                            }}
                            aria-label={`Edit ${item.name}`}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)]/75 transition hover:bg-neutral-200/60 hover:text-[var(--text-primary)] dark:hover:bg-neutral-800"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void deletePlannedItem(item.id)}
                            aria-label={`Remove ${item.name}`}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)]/75 transition hover:bg-neutral-200/60 hover:text-[var(--status-critical)] dark:hover:bg-neutral-800"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </AnimatedContent>
                  );
                })}
              </ul>
            )}

            {/* Clean Footer: Primary "Shop This Basket" + subtle secondary actions */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 pt-3 dark:border-neutral-800/60">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setEditingItem(null);
                    setDefaultBasketId(basket.id);
                    setIsItemModalOpen(true);
                  }}
                  className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-[var(--text-muted)] transition hover:bg-neutral-100 hover:text-[var(--text-primary)] dark:hover:bg-neutral-900"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add Item
                </button>

                {activeSubtotal > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setReconcileTarget({
                        kind: 'basket',
                        id: basket.id,
                        name: basket.name,
                        estimatedCents: activeSubtotal,
                      })
                    }
                    className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-[var(--text-muted)] transition hover:bg-neutral-100 hover:text-[var(--status-safe)] dark:hover:bg-neutral-900"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Mark Purchased
                  </button>
                )}
              </div>

              {onStartShopMode && (
                <button
                  type="button"
                  onClick={() => onStartShopMode({ linkedBasketId: basket.id })}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--brand-honey)] px-3.5 text-xs font-bold text-[#111111] transition hover:bg-[var(--brand-nectar)]"
                >
                  <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
                  Shop This Basket
                </button>
              )}
            </div>
          </AnimatedContent>
        );
      })}

      {/* Open Borderless Standalone Planned Purchases */}
      <section>
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Standalone Planned Purchases
          </h2>
          <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
            {standaloneItems.length}
          </span>
        </div>

        {standaloneItems.length === 0 ? (
          <div className="mt-2">
            <BeeEmptyState
              compact
              title="Sem compras planeadas"
              message="Cria um cesto ou adiciona um item para testar o impacto antes de comprar."
            />
          </div>
        ) : (
          <ul className="mt-3 divide-y divide-neutral-100 dark:divide-neutral-800/60">
            {standaloneItems.map((item, idx) => {
              const total = multiplyCents(item.unitPriceCents, item.quantity);
              const isPurchased = item.status === 'purchased';
              const isMuted = isPurchased || !item.active;

              return (
                <AnimatedContent
                  key={item.id}
                  as="li"
                  delay={Math.min(idx, 8) * 0.025}
                  className={`-mx-2 flex items-center justify-between gap-2 rounded-xl px-2 py-3 transition hover:bg-neutral-50/70 dark:hover:bg-neutral-900/40 ${
                    isMuted ? 'opacity-50' : ''
                  }`}
                >
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                    <HexCheckbox
                      checked={item.active && !isPurchased}
                      disabled={isPurchased}
                      ariaLabel={`Toggle ${item.name}`}
                      onChange={(checked) =>
                        void togglePlannedItemActive(item.id, checked)
                      }
                    />
                    <span className="min-w-0">
                      <span
                        className={`block truncate text-sm font-medium ${
                          isMuted
                            ? 'line-through text-[var(--text-muted)]'
                            : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {item.name}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                        {item.scheduledDate} · {item.quantity} ×{' '}
                        <MoneyDisplay cents={item.unitPriceCents} />
                        {isPurchased ? ' · Comprado' : ''}
                      </span>
                    </span>
                  </label>

                  <div className="flex shrink-0 items-center gap-1">
                    <MoneyDisplay
                      cents={total}
                      tone={isMuted ? 'muted' : 'default'}
                      className={`text-sm font-semibold ${isMuted ? 'line-through' : ''}`}
                    />
                    <div className="ml-1 flex items-center gap-0.5">
                      {!isPurchased && total > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setReconcileTarget({
                              kind: 'item',
                              id: item.id,
                              name: item.name,
                              estimatedCents: total,
                            })
                          }
                          aria-label={`Mark ${item.name} purchased`}
                          title="Mark Purchased"
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)]/75 transition hover:bg-neutral-200/60 hover:text-[var(--status-safe)] dark:hover:bg-neutral-800"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                      {!isPurchased && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingItem(item);
                            setIsItemModalOpen(true);
                          }}
                          aria-label={`Edit ${item.name}`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)]/75 transition hover:bg-neutral-200/60 hover:text-[var(--text-primary)] dark:hover:bg-neutral-800"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void deletePlannedItem(item.id)}
                        aria-label={`Delete ${item.name}`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)]/75 transition hover:bg-neutral-200/60 hover:text-[var(--status-critical)] dark:hover:bg-neutral-800"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </AnimatedContent>
              );
            })}
          </ul>
        )}
      </section>

      <BasketModal
        isOpen={isBasketModalOpen}
        onClose={() => setIsBasketModalOpen(false)}
        today={today}
      />

      <PlannedItemModal
        isOpen={isItemModalOpen}
        onClose={() => {
          setIsItemModalOpen(false);
          setEditingItem(null);
          setDefaultBasketId(undefined);
        }}
        today={today}
        plannedBaskets={plannedBaskets}
        catalogItems={catalogItems}
        defaultBasketId={defaultBasketId}
        editingItem={editingItem}
      />

      <ReconcilePurchaseModal
        target={reconcileTarget}
        onClose={() => setReconcileTarget(null)}
        today={today}
      />

      <ConfirmDialog
        isOpen={deletingBasket !== null}
        title="Delete Planned Basket?"
        description={
          deletingBasket
            ? `Delete "${deletingBasket.name}" and all planned items inside it?`
            : ''
        }
        confirmLabel="Delete Basket"
        tone="danger"
        onCancel={() => setDeletingBasket(null)}
        onConfirm={() => {
          if (deletingBasket) {
            void deleteBasket(deletingBasket.id);
          }
          setDeletingBasket(null);
        }}
      />
    </div>
  );
}
