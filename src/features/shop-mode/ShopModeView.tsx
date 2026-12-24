import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Minus,
  Moon,
  Pencil,
  Plus,
  ScanBarcode,
  SlidersHorizontal,
  Sun,
  Trash2,
} from 'lucide-react';
import {
  addOrIncrementShopCartItem,
  cancelShopSession,
  updateShopCartItem,
  updateShopTripLimit,
} from '@/db';
import type { ISODateString } from '@/domain/dates';
import type {
  Basket,
  CatalogItem,
  PlannedItem,
  RecurringRule,
  RiskLevel,
  ShopCartItem,
  ShopSession,
  WalletSettings,
} from '@/domain/models';
import {
  centsToInputString,
  formatCents,
  multiplyCents,
  parseCurrencyToCents,
  type Cents,
} from '@/domain/money';
import {
  evaluateShopMode,
  shouldTriggerBuzzAlert,
  type ShopAlertReason,
} from '@/engine/shopMode';
import type { AppTheme } from '@/hooks/useTheme';
import { lookupProductByBarcode, type ProductLookupResult } from '@/services';
import { BarcodeScannerModal } from '@/components/scanner/BarcodeScannerModal';
import {
  BottomSheet,
  ConfirmDialog,
  CurrencyInput,
  HexStatusBadge,
  MoneyDisplay,
} from '@/components/ui';
import { ShopCartAddModal } from './ShopCartAddModal';
import { ShopCheckoutModal } from './ShopCheckoutModal';

export interface ShopModeViewProps {
  today: ISODateString;
  horizonEndDate: ISODateString;
  wallet: WalletSettings;
  session: ShopSession;
  recurringRules: readonly RecurringRule[];
  baskets: readonly Basket[];
  plannedItems: readonly PlannedItem[];
  catalogItems: readonly CatalogItem[];
  theme: AppTheme;
  onToggleTheme: () => void;
  onMinimize: () => void;
}

const ALERT_MESSAGES: Record<ShopAlertReason, string> = {
  'near-trip-limit': 'Approaching Trip Limit (>= 85% used).',
  'exceeded-trip-limit': 'Trip Spending Limit exceeded!',
  'wallet-below-safety-buffer':
    'Post-purchase wallet balance dips below your Safety Buffer.',
  'negative-wallet-balance': 'Cart exceeds your available wallet balance!',
  'horizon-below-safety-buffer':
    'Upcoming bills in your horizon will dip below your Safety Buffer.',
  'negative-horizon-trough':
    'This spend pushes a future horizon day below €0.00!',
};

export function ShopModeView({
  today,
  horizonEndDate,
  wallet,
  session,
  recurringRules,
  baskets,
  plannedItems,
  catalogItems,
  theme,
  onToggleTheme,
  onMinimize,
}: ShopModeViewProps) {
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [isLookingUp, setIsLookingUp] = useState(false);

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [lookupSeed, setLookupSeed] = useState<ProductLookupResult | null>(null);
  const [editingCartItem, setEditingCartItem] = useState<ShopCartItem | null>(
    null,
  );

  const [isLimitSheetOpen, setIsLimitSheetOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  const linkedBasket = useMemo(
    () =>
      session.linkedBasketId
        ? baskets.find((b) => b.id === session.linkedBasketId)
        : undefined,
    [baskets, session.linkedBasketId],
  );

  const evaluation = useMemo(
    () =>
      evaluateShopMode({
        wallet,
        session,
        startDate: today,
        endDate: horizonEndDate,
        recurringRules,
        baskets,
        plannedItems,
      }),
    [
      wallet,
      session,
      today,
      horizonEndDate,
      recurringRules,
      baskets,
      plannedItems,
    ],
  );

  // Tactile "Buzz" haptic alert on severity escalation (DESIGN.md Section 4.3 & US-08)
  const prevAlertRef = useRef<RiskLevel>(evaluation.alertLevel);
  useEffect(() => {
    if (shouldTriggerBuzzAlert(prevAlertRef.current, evaluation.alertLevel)) {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate([60, 40, 60]);
      }
    }
    prevAlertRef.current = evaluation.alertLevel;
  }, [evaluation.alertLevel]);

  const handleBarcodeDetected = async (barcode: string) => {
    setIsScannerOpen(false);
    setIsLookingUp(true);
    try {
      const result = await lookupProductByBarcode(barcode);
      if (
        result.tier === 'local-catalog' &&
        result.name &&
        result.suggestedPriceCents !== undefined
      ) {
        // Instant 0ms in-aisle cart addition for known local catalog items!
        await addOrIncrementShopCartItem({
          catalogItemId: result.catalogItem?.id,
          barcode: result.barcode,
          name: result.name,
          brand: result.brand,
          quantity: 1,
          unitPriceCents: result.suggestedPriceCents,
        });
      } else {
        setEditingCartItem(null);
        setLookupSeed(result);
        setIsAddModalOpen(true);
      }
    } finally {
      setIsLookingUp(false);
    }
  };

  // Reserve / Limit Depletion Progress Bar
  const spendCapCents =
    evaluation.tripLimitCents ??
    Math.max(0, wallet.currentBalanceCents - wallet.safetyBufferCents);
  const progressPercent =
    spendCapCents > 0
      ? Math.min(100, Math.round((evaluation.cartTotalCents / spendCapCents) * 100))
      : evaluation.cartTotalCents > 0
        ? 100
        : 0;

  const hudBorderClass =
    evaluation.alertLevel === 'critical'
      ? 'border-b-2 border-[#EF4444]'
      : evaluation.alertLevel === 'warning'
        ? 'border-b-2 border-[#F59E0B]'
        : 'border-b border-[var(--border-subtle)]';

  return (
    <div className="min-h-svh bg-[var(--bg-primary)] pb-28 text-[var(--text-primary)]">
      {/* Sticky In-Store Financial HUD (US-08 & DESIGN.md Section 5) */}
      <header
        className={`sticky top-0 z-30 bg-[var(--bg-surface)]/95 shadow-sm backdrop-blur-md transition ${hudBorderClass}`}
      >
        <div className="mx-auto max-w-2xl px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onMinimize}
              className="flex h-11 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs font-bold text-[var(--text-primary)]"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Tabs
            </button>

            <div className="flex items-center gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[var(--brand-honey-text)]">
                Live Shop Mode
              </span>
              <HexStatusBadge level={evaluation.alertLevel} />
            </div>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={
                theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'
              }
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
            >
              {theme === 'light' ? (
                <Moon className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Sun
                  className="h-4 w-4 text-[var(--brand-honey)]"
                  aria-hidden="true"
                />
              )}
            </button>
          </div>

          {linkedBasket && (
            <p className="mt-1.5 text-center text-[11px] font-medium text-[var(--text-muted)]">
              Linked to planned basket: <strong>{linkedBasket.name}</strong>
            </p>
          )}

          {/* 3 Live HUD Metrics */}
          <div className="mt-3 grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5">
              <span className="block text-[10px] font-bold uppercase text-[var(--text-muted)]">
                Cart Total
              </span>
              <MoneyDisplay
                cents={evaluation.cartTotalCents}
                tone="honey"
                className="mt-0.5 block text-base font-extrabold"
              />
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5">
              <span className="block text-[10px] font-bold uppercase text-[var(--text-muted)]">
                Wallet Left
              </span>
              <MoneyDisplay
                cents={evaluation.postPurchaseBalanceCents}
                tone={
                  evaluation.postPurchaseBalanceCents < 0
                    ? 'negative'
                    : evaluation.postPurchaseBalanceCents < wallet.safetyBufferCents
                      ? 'honey'
                      : 'default'
                }
                className="mt-0.5 block text-base font-extrabold"
              />
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5">
              <span className="block text-[10px] font-bold uppercase text-[var(--text-muted)]">
                Horizon Low
              </span>
              <MoneyDisplay
                cents={evaluation.forecast.lowestBalanceCents}
                tone={
                  evaluation.forecast.lowestBalanceCents < 0
                    ? 'negative'
                    : evaluation.forecast.lowestBalanceCents <
                        wallet.safetyBufferCents
                      ? 'honey'
                      : 'positive'
                }
                className="mt-0.5 block text-base font-extrabold"
              />
            </div>
          </div>

          {/* Reserve / Trip Limit Depletion Bar */}
          <div className="mt-2.5">
            <div className="mb-1 flex items-center justify-between text-[11px] text-[var(--text-muted)]">
              <span>
                {evaluation.tripLimitCents !== undefined
                  ? `Trip Limit: ${formatCents(evaluation.tripLimitCents)} (${
                      evaluation.tripLimitPercent ?? 0
                    }%)`
                  : `Safe Reserve Allowance: ${formatCents(spendCapCents)}`}
              </span>
              <button
                type="button"
                onClick={() => setIsLimitSheetOpen(true)}
                className="inline-flex items-center gap-1 font-bold text-[var(--brand-honey-text)]"
              >
                <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
                {evaluation.tripLimitCents !== undefined ? 'Edit Limit' : 'Set Trip Limit'}
              </button>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
              <div
                className={`h-full transition-all ${
                  evaluation.alertLevel === 'critical'
                    ? 'bg-[var(--status-critical)]'
                    : evaluation.alertLevel === 'warning'
                      ? 'bg-[var(--brand-honey)]'
                      : 'bg-[var(--status-safe)]'
                }`}
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          {/* Real-Time Buzz / Sting Alert Banner */}
          {evaluation.alertReasons.length > 0 && (
            <div
              role="alert"
              className={`mt-2.5 flex items-start gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
                evaluation.alertLevel === 'critical'
                  ? 'border-[#EF4444]/45 bg-[#EF4444]/12 text-[#B91C1C] dark:text-[#F87171]'
                  : 'border-[#F59E0B]/45 bg-[#F59E0B]/15 text-[#B45309] dark:text-[#FBBF24]'
              }`}
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <ul className="space-y-0.5">
                {evaluation.alertReasons.map((reason) => (
                  <li key={reason}>{ALERT_MESSAGES[reason]}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </header>

      {/* Active In-Store Cart Items */}
      <main className="mx-auto max-w-2xl px-4 pt-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold">
            In-Store Cart ({session.items.length} products)
          </h2>
          <button
            type="button"
            onClick={() => setConfirmDiscardOpen(true)}
            className="text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--status-critical)]"
          >
            Cancel Trip
          </button>
        </div>

        {session.items.length === 0 ? (
          <div className="mt-3 rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center">
            <ScanBarcode
              className="mx-auto h-9 w-9 text-[var(--brand-honey-text)]"
              aria-hidden="true"
            />
            <p className="mt-2 text-sm font-bold text-[var(--text-primary)]">
              Cart is ready
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Tap &ldquo;Scan Item&rdquo; below as you pick products off the shelf, or add
              fresh produce manually.
            </p>
          </div>
        ) : (
          <ul className="mt-3 space-y-2.5">
            {session.items.map((item) => {
              const lineTotal = multiplyCents(item.unitPriceCents, item.quantity);
              const nextDown =
                Number.isInteger(item.quantity)
                  ? item.quantity - 1
                  : Math.max(0, Math.round((item.quantity - 0.5) * 100) / 100);
              const nextUp =
                Number.isInteger(item.quantity)
                  ? item.quantity + 1
                  : Math.round((item.quantity + 0.5) * 100) / 100;

              return (
                <li
                  key={item.id}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-[var(--text-primary)]">
                        {item.name}
                      </p>
                      <p className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
                        <MoneyDisplay cents={item.unitPriceCents} /> each
                        {item.barcode ? ` · EAN ${item.barcode}` : ''}
                      </p>
                    </div>
                    <MoneyDisplay
                      cents={lineTotal}
                      className="text-base font-extrabold"
                    />
                  </div>

                  {/* One-Handed >=44px Quantity Steppers & Edit Controls */}
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label={`Decrease quantity of ${item.name}`}
                        onClick={() =>
                          void updateShopCartItem(item.id, { quantity: nextDown })
                        }
                        className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                      >
                        <Minus className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <span className="min-w-12 text-center font-mono text-sm font-bold tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        aria-label={`Increase quantity of ${item.name}`}
                        onClick={() =>
                          void updateShopCartItem(item.id, { quantity: nextUp })
                        }
                        className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setLookupSeed(null);
                          setEditingCartItem(item);
                          setIsAddModalOpen(true);
                        }}
                        aria-label={`Edit price of ${item.name}`}
                        className="flex h-11 items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        Price
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void updateShopCartItem(item.id, { quantity: 0 })
                        }
                        aria-label={`Remove ${item.name} from cart`}
                        className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--status-critical)]"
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
      </main>

      {/* Thumb-Zone Bottom In-Aisle Action Bar (DESIGN.md Section 5) */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 p-3 backdrop-blur-md">
        <div className="mx-auto flex max-w-2xl items-center gap-2">
          <button
            type="button"
            disabled={isLookingUp}
            onClick={() => setIsScannerOpen(true)}
            className="flex h-13 flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--brand-honey)] px-4 text-sm font-extrabold text-[#0F0F12] transition hover:bg-[var(--brand-nectar)] disabled:opacity-60"
          >
            {isLookingUp ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Looking up…
              </>
            ) : (
              <>
                <ScanBarcode className="h-5 w-5" aria-hidden="true" />
                Scan Item
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingCartItem(null);
              setLookupSeed(null);
              setIsAddModalOpen(true);
            }}
            className="flex h-13 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 text-xs font-bold text-[var(--text-primary)]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Manual
          </button>

          <button
            type="button"
            disabled={session.items.length === 0}
            onClick={() => setIsCheckoutOpen(true)}
            className="flex h-13 items-center justify-center gap-1.5 rounded-xl bg-[#10B981] px-4 text-xs font-extrabold text-white transition hover:opacity-95 disabled:opacity-40"
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            Checkout
          </button>
        </div>
      </div>

      <BarcodeScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        title="Shop Mode Scanner"
        onDetected={(code) => void handleBarcodeDetected(code)}
      />

      <ShopCartAddModal
        isOpen={isAddModalOpen}
        onClose={() => {
          setIsAddModalOpen(false);
          setLookupSeed(null);
          setEditingCartItem(null);
        }}
        catalogItems={catalogItems}
        lookupSeed={lookupSeed}
        editingCartItem={editingCartItem}
      />

      <TripLimitModal
        isOpen={isLimitSheetOpen}
        onClose={() => setIsLimitSheetOpen(false)}
        currentLimitCents={session.tripLimitCents}
      />

      <ShopCheckoutModal
        isOpen={isCheckoutOpen}
        onClose={() => setIsCheckoutOpen(false)}
        onCompleted={() => {
          setIsCheckoutOpen(false);
          onMinimize();
        }}
        today={today}
        cartTotalCents={evaluation.cartTotalCents}
        defaultTitle={linkedBasket?.name ?? 'In-Store Shopping Trip'}
      />

      <ConfirmDialog
        isOpen={confirmDiscardOpen}
        title="Discard Active Shopping Trip?"
        description="This clears your active cart without modifying your wallet balance or planned baskets."
        confirmLabel="Discard Cart"
        tone="danger"
        onCancel={() => setConfirmDiscardOpen(false)}
        onConfirm={() => {
          setConfirmDiscardOpen(false);
          void cancelShopSession().then(() => onMinimize());
        }}
      />
    </div>
  );
}

function TripLimitModal({
  isOpen,
  onClose,
  currentLimitCents,
}: {
  isOpen: boolean;
  onClose: () => void;
  currentLimitCents?: Cents;
}) {
  if (!isOpen) {
    return null;
  }
  return (
    <TripLimitForm
      onClose={onClose}
      currentLimitCents={currentLimitCents}
    />
  );
}

function TripLimitForm({
  onClose,
  currentLimitCents,
}: {
  onClose: () => void;
  currentLimitCents?: Cents;
}) {
  const [raw, setRaw] = useState(() =>
    currentLimitCents !== undefined ? centsToInputString(currentLimitCents) : '',
  );
  const [cents, setCents] = useState<Cents | null>(currentLimitCents ?? null);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    if (raw.trim().length === 0) {
      await updateShopTripLimit(undefined);
      onClose();
      return;
    }

    const parsed =
      cents ?? parseCurrencyToCents(raw, { allowNegative: false, allowZero: false });
    if (parsed === null || parsed <= 0) {
      setError('Enter a limit greater than €0.00, or clear the field to remove the limit.');
      return;
    }
    await updateShopTripLimit(parsed);
    onClose();
  };

  return (
    <BottomSheet
      isOpen={true}
      onClose={onClose}
      title="Trip Spending Limit"
      subtitle="Leave empty to clear the trip limit."
    >
      <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
        <CurrencyInput
          label="Maximum Trip Budget"
          value={raw}
          allowNegative={false}
          allowZero={false}
          autoFocus={true}
          onValueChange={(nextRaw, parsed) => {
            setRaw(nextRaw);
            setCents(parsed);
            if (error) setError(null);
          }}
          error={error}
        />
        <div className="flex gap-2.5">
          {currentLimitCents !== undefined && (
            <button
              type="button"
              onClick={() => {
                void updateShopTripLimit(undefined).then(onClose);
              }}
              className="h-12 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 text-xs font-bold text-[var(--status-critical)]"
            >
              Remove Limit
            </button>
          )}
          <button
            type="submit"
            className="h-12 flex-1 rounded-xl bg-[var(--brand-honey)] px-4 text-sm font-bold text-[#0F0F12]"
          >
            Save Limit
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}
