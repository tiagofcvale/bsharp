import { useState, type FormEvent } from 'react';
import { markBasketCompleted, markPlannedItemPurchased } from '@/db';
import type { ISODateString } from '@/domain/dates';
import { centsToInputString, parseCurrencyToCents, type Cents } from '@/domain/money';
import { BottomSheet, CurrencyInput } from '@/components/ui';

export type ReconcileTarget =
  | { kind: 'basket'; id: string; name: string; estimatedCents: Cents }
  | { kind: 'item'; id: string; name: string; estimatedCents: Cents };

export interface ReconcilePurchaseModalProps {
  target: ReconcileTarget | null;
  onClose: () => void;
  today: ISODateString;
}

const INPUT_CLASS =
  'h-11 w-full rounded-xl border border-neutral-200 bg-white px-3.5 text-sm text-[var(--text-primary)] transition placeholder:text-[var(--text-muted)]/60 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/30 focus:outline-none dark:border-neutral-800 dark:bg-neutral-900';

export function ReconcilePurchaseModal(props: ReconcilePurchaseModalProps) {
  return (
    <BottomSheet
      isOpen={props.target !== null}
      onClose={props.onClose}
      title={
        props.target
          ? `Mark "${props.target.name}" as Purchased`
          : 'Confirm Purchase'
      }
      subtitle="Logs the actual expense and removes it from pending simulations."
    >
      {props.target && <ReconcilePurchaseForm {...props} target={props.target} />}
    </BottomSheet>
  );
}

function ReconcilePurchaseForm({
  target,
  onClose,
  today,
}: ReconcilePurchaseModalProps & { target: ReconcileTarget }) {
  const [amountRaw, setAmountRaw] = useState(() =>
    centsToInputString(target.estimatedCents),
  );
  const [amountCents, setAmountCents] = useState<Cents | null>(
    target.estimatedCents,
  );
  const [date, setDate] = useState<ISODateString>(today);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const parsed =
      amountCents ??
      parseCurrencyToCents(amountRaw, { allowNegative: false, allowZero: false });

    if (parsed === null || parsed <= 0) {
      setError('Enter the actual amount paid (greater than €0.00).');
      return;
    }

    setIsSaving(true);
    try {
      if (target.kind === 'basket') {
        await markBasketCompleted(target.id, {
          finalReceiptTotalCents: parsed,
          date,
        });
      } else {
        await markPlannedItemPurchased(target.id, {
          finalAmountCents: parsed,
          date,
        });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete purchase.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <CurrencyInput
        label="Final Receipt Total Paid"
        value={amountRaw}
        allowNegative={false}
        allowZero={false}
        autoFocus={true}
        helperText="Adjust if the receipt total differs from the estimate."
        onValueChange={(raw, parsed) => {
          setAmountRaw(raw);
          setAmountCents(parsed);
          if (error) setError(null);
        }}
      />

      <div>
        <label
          htmlFor="reconcile-date"
          className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
        >
          Purchase Date
        </label>
        <input
          id="reconcile-date"
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className={`${INPUT_CLASS} font-mono tabular-nums`}
        />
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
          Confirm Purchase
        </button>
      </div>
    </form>
  );
}
