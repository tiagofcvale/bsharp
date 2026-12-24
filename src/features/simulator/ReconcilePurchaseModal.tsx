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

export function ReconcilePurchaseModal(props: ReconcilePurchaseModalProps) {
  if (!props.target) {
    return null;
  }
  return <ReconcilePurchaseForm {...props} target={props.target} />;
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
    <BottomSheet
      isOpen={true}
      onClose={onClose}
      title={`Mark "${target.name}" as Purchased`}
      subtitle="Logs an actual expense and removes it from pending simulations without double-counting (US-07)."
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <CurrencyInput
          label="Final Receipt Total Paid"
          value={amountRaw}
          allowNegative={false}
          allowZero={false}
          autoFocus={true}
          helperText="Adjust if the store checkout total differed from your estimate."
          onValueChange={(raw, parsed) => {
            setAmountRaw(raw);
            setAmountCents(parsed);
            if (error) setError(null);
          }}
        />

        <div>
          <label
            htmlFor="reconcile-date"
            className="mb-1.5 block text-xs font-semibold text-[var(--text-muted)]"
          >
            Purchase Date
          </label>
          <input
            id="reconcile-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="h-12 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 font-mono text-sm tabular-nums text-[var(--text-primary)]"
          />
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
            Confirm Purchase
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}
