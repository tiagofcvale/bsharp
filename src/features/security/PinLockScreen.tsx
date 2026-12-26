import { useState } from 'react';
import type { PinVerifyResult } from '@/services/pinLock';
import { BSharpLogo, ConfirmDialog, HoneycombPattern } from '@/components/ui';
import { PinKeypad } from './PinKeypad';

export interface PinLockScreenProps {
  cooldownSecondsRemaining: number;
  onUnlock: (pin: string) => Promise<PinVerifyResult>;
  onResetApp: () => Promise<void>;
}

export function PinLockScreen({
  cooldownSecondsRemaining,
  onUnlock,
  onResetApp,
}: PinLockScreenProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [forgotConfirmOpen, setForgotConfirmOpen] = useState(false);

  const isInCooldown = cooldownSecondsRemaining > 0;

  const handleSubmit = async (enteredPin: string) => {
    setIsChecking(true);
    setError(null);
    try {
      const result = await onUnlock(enteredPin);
      if (result.ok) {
        setPin('');
        return;
      }

      setPin('');
      if (result.reason === 'cooldown') {
        const secs = Math.max(1, Math.ceil(result.cooldownMsRemaining / 1000));
        setError(`Too many wrong attempts. Try again in ${secs}s.`);
      } else if (result.reason === 'wrong-pin') {
        setError(
          `Incorrect PIN. ${result.remainingAttempts} ${
            result.remainingAttempts === 1 ? 'attempt' : 'attempts'
          } remaining.`,
        );
      } else {
        setError('Enter a valid 4–6 digit PIN.');
      }
    } finally {
      setIsChecking(false);
    }
  };

  const displayError = isInCooldown
    ? `Too many wrong attempts. Try again in ${cooldownSecondsRemaining}s.`
    : error;

  return (
    <div
      role="main"
      aria-label="PIN Lock Screen"
      className="relative flex min-h-svh flex-col items-center justify-center overflow-hidden bg-[var(--bg-primary)] px-5 py-8 text-[var(--text-primary)]"
    >
      <HoneycombPattern />

      <div className="relative z-10 flex w-full max-w-sm flex-col items-center">
        <BSharpLogo className="h-18 w-18" />

        <h1 className="mt-4 text-lg font-bold tracking-tight text-[var(--text-primary)]">
          PIN-Mode Active
        </h1>
        <p className="mt-1 text-center text-xs text-[var(--text-muted)]">
          Enter your PIN to access your balances and transactions.
        </p>

        <div className="mt-4 w-full">
          <PinKeypad
            value={pin}
            onChange={(next) => {
              setPin(next);
              if (error) setError(null);
            }}
            onSubmit={(entered) => void handleSubmit(entered)}
            disabled={isChecking || isInCooldown}
            error={displayError}
            submitLabel="OK"
            enableKeyboard={!forgotConfirmOpen}
          />
        </div>

        <button
          type="button"
          onClick={() => setForgotConfirmOpen(true)}
          className="mt-6 text-xs font-medium text-[var(--text-muted)] underline-offset-4 transition hover:text-[var(--text-primary)] hover:underline"
        >
          Forgot PIN?
        </button>
      </div>

      <ConfirmDialog
        isOpen={forgotConfirmOpen}
        title="Forgot Your PIN?"
        description="B# stores all financial data strictly on this device with no cloud account or email recovery. To regain access without your PIN, you must erase all local data and reset the app."
        confirmLabel="Erase Data & Reset App"
        cancelLabel="Cancel"
        tone="danger"
        onCancel={() => setForgotConfirmOpen(false)}
        onConfirm={() => {
          setForgotConfirmOpen(false);
          void onResetApp();
        }}
      />
    </div>
  );
}
