import { useState, type FormEvent } from 'react';
import {
  checkoutShopSession,
  saveShopSessionAsPlannedBasket,
} from '@/db';
import type { ISODateString } from '@/domain/dates';
import { centsToInputString, parseCurrencyToCents, type Cents } from '@/domain/money';
import { BottomSheet, CurrencyInput } from '@/components/ui';

export interface ShopCheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCompleted: () => void;
  today: ISODateString;
  cartTotalCents: Cents;
  defaultTitle: string;
}

export function ShopCheckoutModal(props: ShopCheckoutModalProps) {
  if (!props.isOpen) {
    return null;
  }
  return <ShopCheckoutForm {...props} />;
}

function ShopCheckoutForm({
  onClose,
  onCompleted,
  today,
  cartTotalCents,
  defaultTitle,
}: ShopCheckoutModalProps) {
  const [mode, setMode] = useState<'checkout' | 'save-basket'>('checkout');
  const [receiptRaw, setReceiptRaw] = useState(() =>
    centsToInputString(cartTotalCents),
  );
  const [receiptCents, setReceiptCents] = useState<Cents | null>(
    cartTotalCents,
  );
  const [title, setTitle] = useState(defaultTitle);
  const [targetDate, setTargetDate] = useState<ISODateString>(today);
  const [saveAllToCatalog, setSaveAllToCatalog] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setIsSubmitting(true);

    try {
      if (mode === 'checkout') {
        const parsed =
          receiptCents ??
          parseCurrencyToCents(receiptRaw, { allowNegative: false, allowZero: false });
        if (parsed === null || parsed <= 0) {
          setError('Enter the final receipt total paid (greater than €0.00).');
          setIsSubmitting(false);
          return;
        }

        await checkoutShopSession({
          finalReceiptTotalCents: parsed,
          description: title.trim() || defaultTitle,
          date: today,
          saveAllItemsToCatalog: saveAllToCatalog,
        });
      } else {
        const cleanBasketName = title.trim();
        if (!cleanBasketName) {
          setError('Enter a name for the planned basket.');
          setIsSubmitting(false);
          return;
        }
        await saveShopSessionAsPlannedBasket({
          name: cleanBasketName,
          targetDate,
        });
      }

      onCompleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete action.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <BottomSheet
      isOpen={true}
      onClose={onClose}
      title="Finish Shopping Session"
      subtitle="Complete checkout at the register or save this cart as a planned basket (US-08)."
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="grid grid-cols-2 gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-1">
          <button
            type="button"
            onClick={() => setMode('checkout')}
            className={`h-11 rounded-lg text-xs font-bold transition ${
              mode === 'checkout'
                ? 'bg-[var(--brand-honey)] text-[#0F0F12]'
                : 'text-[var(--text-muted)]'
            }`}
          >
            Pay & Checkout
          </button>
          <button
            type="button"
            onClick={() => setMode('save-basket')}
            className={`h-11 rounded-lg text-xs font-bold transition ${
              mode === 'save-basket'
                ? 'bg-[var(--brand-honey)] text-[#0F0F12]'
                : 'text-[var(--text-muted)]'
            }`}
          >
            Save as Plan Only
          </button>
        </div>

        <div>
          <label
            htmlFor="checkout-title"
            className="mb-1.5 block text-xs font-semibold text-[var(--text-muted)]"
          >
            {mode === 'checkout' ? 'Transaction Description' : 'Planned Basket Name'}
          </label>
          <input
            id="checkout-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="h-12 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 text-sm text-[var(--text-primary)]"
          />
        </div>

        {mode === 'checkout' ? (
          <>
            <CurrencyInput
              label="Final Receipt Total Paid"
              value={receiptRaw}
              allowNegative={false}
              allowZero={false}
              autoFocus={true}
              helperText="Adjust for loyalty discounts or weigh-scale differences at checkout."
              onValueChange={(raw, parsed) => {
                setReceiptRaw(raw);
                setReceiptCents(parsed);
                if (error) setError(null);
              }}
            />

            <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs font-semibold text-[var(--text-primary)]">
              <input
                type="checkbox"
                checked={saveAllToCatalog}
                onChange={(e) => setSaveAllToCatalog(e.target.checked)}
                className="h-4 w-4 accent-[var(--brand-honey)]"
              />
              Sync all cart item prices & history to Local Catalog
            </label>
          </>
        ) : (
          <div>
            <label
              htmlFor="save-basket-date"
              className="mb-1.5 block text-xs font-semibold text-[var(--text-muted)]"
            >
              Target Shopping Date
            </label>
            <input
              id="save-basket-date"
              type="date"
              min={today}
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              className="h-12 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 font-mono text-sm tabular-nums text-[var(--text-primary)]"
            />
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
            Back to Cart
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="h-12 flex-1 rounded-xl bg-[var(--brand-honey)] px-4 text-sm font-bold text-[#0F0F12] transition hover:bg-[var(--brand-nectar)] disabled:opacity-50"
          >
            {mode === 'checkout' ? 'Confirm Checkout' : 'Save Planned Basket'}
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}
