import { useState, type FormEvent } from 'react';
import { overrideCurrentBalance, updateSafetyBuffer } from '@/db';
import type { WalletSettings } from '@/domain/models';
import { centsToInputString, parseCurrencyToCents, type Cents } from '@/domain/money';
import { BottomSheet, CurrencyInput } from '@/components/ui';

export interface WalletSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  wallet: WalletSettings;
}

const INPUT_CLASS =
  'h-11 w-full rounded-xl border border-neutral-200 bg-white px-3.5 text-sm text-[var(--text-primary)] transition placeholder:text-[var(--text-muted)]/60 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/30 focus:outline-none dark:border-neutral-800 dark:bg-neutral-900';

export function WalletSettingsModal(props: WalletSettingsModalProps) {
  return (
    <BottomSheet
      isOpen={props.isOpen}
      onClose={props.onClose}
      title="Wallet & Safety Buffer"
      subtitle="Adjust your current balance and minimum safety reserve."
    >
      {props.isOpen && <WalletSettingsForm {...props} />}
    </BottomSheet>
  );
}

function WalletSettingsForm({ onClose, wallet }: WalletSettingsModalProps) {
  const [balanceRaw, setBalanceRaw] = useState(() =>
    centsToInputString(wallet.currentBalanceCents),
  );
  const [balanceCents, setBalanceCents] = useState<Cents | null>(
    wallet.currentBalanceCents,
  );

  const [bufferRaw, setBufferRaw] = useState(() =>
    centsToInputString(wallet.safetyBufferCents),
  );
  const [bufferCents, setBufferCents] = useState<Cents | null>(
    wallet.safetyBufferCents,
  );

  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const parsedBalance =
      balanceCents ?? parseCurrencyToCents(balanceRaw, { allowNegative: true });
    const parsedBuffer =
      bufferCents ?? parseCurrencyToCents(bufferRaw, { allowNegative: false });

    if (parsedBalance === null) {
      setError('Enter a valid current balance (up to 2 decimal places).');
      return;
    }
    if (parsedBuffer === null || parsedBuffer < 0) {
      setError('Enter a valid non-negative reserve (e.g., 200.00 or 0.00).');
      return;
    }

    setIsSaving(true);
    try {
      if (parsedBalance !== wallet.currentBalanceCents) {
        await overrideCurrentBalance(parsedBalance, { note });
      }
      if (parsedBuffer !== wallet.safetyBufferCents) {
        await updateSafetyBuffer(parsedBuffer);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update wallet settings.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <CurrencyInput
        label="Current balance"
        value={balanceRaw}
        allowNegative={true}
        allowZero={true}
        autoFocus={true}
        onValueChange={(raw, parsed) => {
          setBalanceRaw(raw);
          setBalanceCents(parsed);
          if (error) setError(null);
        }}
      />

      {balanceCents !== null && balanceCents !== wallet.currentBalanceCents && (
        <div>
          <label
            htmlFor="balance-adj-note"
            className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
          >
            Adjustment note (optional)
          </label>
          <input
            id="balance-adj-note"
            type="text"
            placeholder="e.g. Opening balance / Reconciliation"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className={INPUT_CLASS}
          />
        </div>
      )}

      <CurrencyInput
        label="Reserve"
        value={bufferRaw}
        allowNegative={false}
        allowZero={true}
        helperText="Minimum balance you want to protect across any horizon."
        onValueChange={(raw, parsed) => {
          setBufferRaw(raw);
          setBufferCents(parsed);
          if (error) setError(null);
        }}
      />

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
          Save Settings
        </button>
      </div>
    </form>
  );
}
