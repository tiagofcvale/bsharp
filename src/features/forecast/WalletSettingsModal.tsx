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

export function WalletSettingsModal(props: WalletSettingsModalProps) {
  if (!props.isOpen) {
    return null;
  }
  return <WalletSettingsForm {...props} />;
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
      setError('Enter a valid non-negative Safety Buffer (e.g., 200.00 or 0.00).');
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
    <BottomSheet
      isOpen={true}
      onClose={onClose}
      title="Wallet & Safety Buffer"
      subtitle="Manual balance overrides log an automatic audit entry (US-01)."
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <CurrencyInput
          label="Current Wallet Balance"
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
              className="mb-1.5 block text-xs font-semibold text-[var(--text-muted)]"
            >
              Adjustment Note (optional)
            </label>
            <input
              id="balance-adj-note"
              type="text"
              placeholder="e.g. Initial balance / Bank reconciliation"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="h-12 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 text-sm text-[var(--text-primary)] focus:border-[var(--brand-honey)] focus:outline-none"
            />
          </div>
        )}

        <CurrencyInput
          label="Safety Buffer (Hive Reserve)"
          value={bufferRaw}
          allowNegative={false}
          allowZero={true}
          helperText="Minimum balance you want to protect across every horizon."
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
            Save Settings
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}
