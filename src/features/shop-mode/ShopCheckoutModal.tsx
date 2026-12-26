import { useState, type FormEvent } from 'react';
import {
  checkoutShopSession,
  saveShopSessionAsPlannedBasket,
} from '@/db';
import type { ISODateString } from '@/domain/dates';
import { centsToInputString, parseCurrencyToCents, type Cents } from '@/domain/money';
import { BottomSheet, CurrencyInput, HexCheckbox } from '@/components/ui';

export interface ShopCheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCompleted: () => void;
  today: ISODateString;
  cartTotalCents: Cents;
  defaultTitle: string;
}

const INPUT_CLASS =
  'h-11 w-full rounded-xl border border-neutral-200 bg-white px-3.5 text-sm text-[var(--text-primary)] transition placeholder:text-[var(--text-muted)]/60 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/30 focus:outline-none dark:border-neutral-800 dark:bg-neutral-900';

export function ShopCheckoutModal(props: ShopCheckoutModalProps) {
  return (
    <BottomSheet
      isOpen={props.isOpen}
      onClose={props.onClose}
      title="Finish Shopping Session"
      subtitle="Complete checkout or save the cart as a planned basket."
    >
      {props.isOpen && <ShopCheckoutForm {...props} />}
    </BottomSheet>
  );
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
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-neutral-100 p-1 dark:bg-neutral-900">
        <button
          type="button"
          onClick={() => setMode('checkout')}
          className={`h-9 rounded-lg text-xs font-semibold transition ${
            mode === 'checkout'
              ? 'bg-white text-[var(--text-primary)] shadow-2xs dark:bg-neutral-800'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          Pay & Checkout
        </button>
        <button
          type="button"
          onClick={() => setMode('save-basket')}
          className={`h-9 rounded-lg text-xs font-semibold transition ${
            mode === 'save-basket'
              ? 'bg-white text-[var(--text-primary)] shadow-2xs dark:bg-neutral-800'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          Save as Plan Only
        </button>
      </div>

      <div>
        <label
          htmlFor="checkout-title"
          className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
        >
          {mode === 'checkout' ? 'Transaction Description' : 'Planned Basket Name'}
        </label>
        <input
          id="checkout-title"
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className={INPUT_CLASS}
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
            helperText="Adjust for store discounts or weighed items at checkout."
            onValueChange={(raw, parsed) => {
              setReceiptRaw(raw);
              setReceiptCents(parsed);
              if (error) setError(null);
            }}
          />

          <div className="border-t border-neutral-100 pt-3 dark:border-neutral-800/70">
            <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-[var(--text-primary)]">
              <HexCheckbox
                checked={saveAllToCatalog}
                ariaLabel="Sync all cart item prices & history to Local Catalog"
                onChange={setSaveAllToCatalog}
              />
              Sync all cart item prices & history to Local Catalog
            </label>
          </div>
        </>
      ) : (
        <div>
          <label
            htmlFor="save-basket-date"
            className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
          >
            Target Shopping Date
          </label>
          <input
            id="save-basket-date"
            type="date"
            min={today}
            value={targetDate}
            onChange={(e) => setTargetDate(e.target.value)}
            className={`${INPUT_CLASS} font-mono tabular-nums`}
          />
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
          Back to Cart
        </button>
        <button
          type="submit"
          disabled={isSubmitting}
          className="h-10 rounded-xl bg-[var(--brand-honey)] px-5 text-sm font-bold text-[#111111] transition hover:bg-[var(--brand-nectar)] disabled:opacity-50"
        >
          {mode === 'checkout' ? 'Confirm Checkout' : 'Save Planned Basket'}
        </button>
      </div>
    </form>
  );
}
