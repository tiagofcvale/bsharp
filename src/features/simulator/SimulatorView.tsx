import { useMemo, useState } from 'react';
import {
  CheckCircle2,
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
import { ConfirmDialog, HexStatusBadge, MoneyDisplay } from '@/components/ui';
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
        .filter((it) => it.basketId === undefined && it.status === 'planned')
        .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate)),
    [plannedItems],
  );

  return (
    <div className="space-y-4">
      {/* Live What-If Impact HUD */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Live &ldquo;What-If&rdquo; Impact ({forecast.dayCount}d Horizon)
          </span>
          <HexStatusBadge level={forecast.riskLevel} />
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5">
            <span className="block text-[10px] font-semibold uppercase text-[var(--text-muted)]">
              Active Simulated
            </span>
            <MoneyDisplay
              cents={forecast.activeSimulatedTotalCents}
              tone="honey"
              className="mt-0.5 block text-sm font-extrabold"
            />
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5">
            <span className="block text-[10px] font-semibold uppercase text-[var(--text-muted)]">
              Lowest (Trough)
            </span>
            <MoneyDisplay
              cents={forecast.lowestBalanceCents}
              tone={
                forecast.riskLevel === 'critical'
                  ? 'negative'
                  : forecast.riskLevel === 'warning'
                    ? 'honey'
                    : 'default'
              }
              className="mt-0.5 block text-sm font-extrabold"
            />
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5">
            <span className="block text-[10px] font-semibold uppercase text-[var(--text-muted)]">
              Safe-to-Spend
            </span>
            <MoneyDisplay
              cents={forecast.safeToSpendCents}
              tone="positive"
              className="mt-0.5 block text-sm font-extrabold"
            />
          </div>
        </div>

        {/* Action Controls */}
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setEditingItem(null);
              setDefaultBasketId(undefined);
              setIsItemModalOpen(true);
            }}
            className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--brand-honey)] px-3.5 text-xs font-bold text-[#0F0F12] transition hover:bg-[var(--brand-nectar)]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Planned Item
          </button>

          <button
            type="button"
            onClick={() => setIsBasketModalOpen(true)}
            className="flex h-12 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 text-xs font-bold text-[var(--text-primary)] transition hover:opacity-90"
          >
            <FolderPlus className="h-4 w-4" aria-hidden="true" />
            New Basket
          </button>

          {onStartShopMode && (
            <button
              type="button"
              onClick={() => onStartShopMode()}
              className="flex h-12 items-center justify-center gap-1.5 rounded-xl border border-[var(--brand-honey)]/50 bg-[var(--bg-elevated)] px-3.5 text-xs font-bold text-[var(--brand-honey-text)] transition hover:opacity-90"
            >
              <ShoppingCart className="h-4 w-4" aria-hidden="true" />
              Shop Mode
            </button>
          )}
        </div>
      </section>

      {/* Planned Baskets (US-07) */}
      {plannedBaskets.map((basket) => {
        const itemsInBasket = plannedItems.filter(
          (it) => it.basketId === basket.id && it.status === 'planned',
        );
        const activeSubtotal = calculateBasketSubtotalCents(
          basket.id,
          plannedItems,
          { activeOnly: true },
        );

        return (
          <section
            key={basket.id}
            className={`rounded-2xl border bg-[var(--bg-surface)] p-4 shadow-xs transition ${
              basket.active
                ? 'border-[var(--border-subtle)]'
                : 'border-dashed border-[var(--border-subtle)] opacity-70'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-[var(--text-primary)]">
                    {basket.name}
                  </h2>
                  {!basket.active && (
                    <span className="rounded-md bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
                      Ignored
                    </span>
                  )}
                </div>
                <p className="mt-0.5 font-mono text-xs tabular-nums text-[var(--text-muted)]">
                  Target: {basket.targetDate} · Active subtotal:{' '}
                  <MoneyDisplay
                    cents={basket.active ? activeSubtotal : 0}
                    className="font-bold"
                  />
                </p>
              </div>

              {/* Basket What-If Switch */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  role="switch"
                  aria-checked={basket.active}
                  aria-label={`Include ${basket.name} in forecast`}
                  onClick={() => void toggleBasketActive(basket.id, !basket.active)}
                  className={`h-9 rounded-xl px-3 text-xs font-bold transition ${
                    basket.active
                      ? 'bg-[var(--brand-honey)] text-[#0F0F12]'
                      : 'border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)]'
                  }`}
                >
                  {basket.active ? 'Included' : 'Ignored'}
                </button>
                <button
                  type="button"
                  onClick={() => setDeletingBasket(basket)}
                  aria-label={`Delete basket ${basket.name}`}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--status-critical)]"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {itemsInBasket.length === 0 ? (
              <p className="mt-3 rounded-xl border border-dashed border-[var(--border-subtle)] p-3 text-center text-xs text-[var(--text-muted)]">
                Basket is empty. Tap &ldquo;+ Add Item&rdquo; below.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-[var(--border-subtle)]">
                {itemsInBasket.map((item) => {
                  const lineTotal = multiplyCents(item.unitPriceCents, item.quantity);

                  return (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-2 py-2.5"
                    >
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={item.active}
                          aria-label={`Toggle ${item.name}`}
                          onChange={(e) =>
                            void togglePlannedItemActive(item.id, e.target.checked)
                          }
                          className="h-4 w-4 shrink-0 accent-[var(--brand-honey)]"
                        />
                        <span className="min-w-0">
                          <span
                            className={`block truncate text-xs font-semibold ${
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
                          className="mr-1 text-xs font-bold"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setEditingItem(item);
                            setIsItemModalOpen(true);
                          }}
                          aria-label={`Edit ${item.name}`}
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void deletePlannedItem(item.id)}
                          aria-label={`Remove ${item.name}`}
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--status-critical)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="mt-3 flex flex-wrap gap-2 border-t border-[var(--border-subtle)] pt-3">
              <button
                type="button"
                onClick={() => {
                  setEditingItem(null);
                  setDefaultBasketId(basket.id);
                  setIsItemModalOpen(true);
                }}
                className="flex h-10 items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs font-bold text-[var(--text-primary)]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add Item
              </button>

              {onStartShopMode && (
                <button
                  type="button"
                  onClick={() => onStartShopMode({ linkedBasketId: basket.id })}
                  className="flex h-10 items-center gap-1.5 rounded-xl bg-[var(--brand-honey)] px-3 text-xs font-bold text-[#0F0F12] transition hover:bg-[var(--brand-nectar)]"
                >
                  <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
                  Shop This Basket
                </button>
              )}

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
                  className="flex h-10 items-center gap-1.5 rounded-xl border border-[#10B981]/35 bg-[#10B981]/10 px-3 text-xs font-bold text-[#047857] dark:text-[#34D399]"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Mark Purchased
                </button>
              )}
            </div>
          </section>
        );
      })}

      {/* Standalone Planned Purchases */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">
          Standalone Planned Purchases
        </h2>
        <p className="text-xs text-[var(--text-muted)]">
          Test one-off expenses (&ldquo;What if I buy this today vs. next month?&rdquo;).
        </p>

        {standaloneItems.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-[var(--border-subtle)] p-4 text-center text-xs text-[var(--text-muted)]">
            No standalone planned purchases. Create a basket or add an individual
            planned item above.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-[var(--border-subtle)]">
            {standaloneItems.map((item) => {
              const total = multiplyCents(item.unitPriceCents, item.quantity);

              return (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3"
                >
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={item.active}
                      aria-label={`Toggle ${item.name}`}
                      onChange={(e) =>
                        void togglePlannedItemActive(item.id, e.target.checked)
                      }
                      className="h-4 w-4 shrink-0 accent-[var(--brand-honey)]"
                    />
                    <span className="min-w-0">
                      <span
                        className={`block truncate text-sm font-semibold ${
                          item.active
                            ? 'text-[var(--text-primary)]'
                            : 'line-through text-[var(--text-muted)]'
                        }`}
                      >
                        {item.name}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                        {item.scheduledDate} · {item.quantity} ×{' '}
                        <MoneyDisplay cents={item.unitPriceCents} />
                      </span>
                    </span>
                  </label>

                  <div className="flex items-center gap-1.5">
                    <MoneyDisplay
                      cents={total}
                      tone={item.active ? 'default' : 'muted'}
                      className="mr-1 text-sm font-bold"
                    />
                    {total > 0 && (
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
                        className="flex h-9 items-center gap-1 rounded-lg border border-[#10B981]/35 bg-[#10B981]/10 px-2.5 text-xs font-bold text-[#047857] dark:text-[#34D399]"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Bought
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setEditingItem(item);
                        setIsItemModalOpen(true);
                      }}
                      aria-label={`Edit ${item.name}`}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void deletePlannedItem(item.id)}
                      aria-label={`Delete ${item.name}`}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--status-critical)]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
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
