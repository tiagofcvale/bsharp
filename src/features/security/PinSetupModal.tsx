import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { PinVerifyResult } from '@/services/pinLock';
import { BottomSheet } from '@/components/ui';
import { PinKeypad } from './PinKeypad';

/**
 * Minimalist B# hexagonal lock emblem in amber.
 */
function HexLockIcon({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <polygon
        points="12,2 20.5,6.9 20.5,17.1 12,22 3.5,17.1 3.5,6.9"
        stroke="#F59E0B"
        strokeWidth="1.75"
        strokeLinejoin="round"
        fill="#FFA500"
        fillOpacity="0.1"
      />
      <rect
        x="8.75"
        y="11.25"
        width="6.5"
        height="5"
        rx="1.25"
        stroke="#F59E0B"
        strokeWidth="1.6"
      />
      <path
        d="M10 11.25V9.5a2 2 0 1 1 4 0v1.75"
        stroke="#F59E0B"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export type PinSetupMode = 'enable' | 'change' | 'disable';

export interface PinSetupModalProps {
  isOpen: boolean;
  mode: PinSetupMode;
  onClose: () => void;
  onEnablePin: (pin: string) => Promise<void>;
  onChangePin: (currentPin: string, nextPin: string) => Promise<PinVerifyResult>;
  onDisablePin: (currentPin: string) => Promise<PinVerifyResult>;
  onCompleted?: (message: string) => void;
}

type ModalStep = 'info' | 'verify-current' | 'enter-new' | 'confirm-new';

export function PinSetupModal(props: PinSetupModalProps) {
  const title =
    props.mode === 'enable'
      ? 'Use PIN-Mode'
      : props.mode === 'change'
        ? 'Change PIN'
        : 'Disable PIN-Mode';

  return (
    <BottomSheet
      isOpen={props.isOpen}
      onClose={props.onClose}
      title={title}
      subtitle="Protect your local balances and transactions with a 4–6 digit PIN."
    >
      {props.isOpen && <PinSetupFlow {...props} />}
    </BottomSheet>
  );
}

function PinSetupFlow({
  mode,
  onClose,
  onEnablePin,
  onChangePin,
  onDisablePin,
  onCompleted,
}: PinSetupModalProps) {
  const [step, setStep] = useState<ModalStep>(
    mode === 'enable' ? 'info' : 'verify-current',
  );
  const [currentPin, setCurrentPin] = useState('');
  const [draftPin, setDraftPin] = useState('');
  const [inputValue, setInputValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const handleSubmitStep = async (entered: string) => {
    setError(null);

    if (step === 'verify-current') {
      if (mode === 'disable') {
        setIsBusy(true);
        try {
          const result = await onDisablePin(entered);
          if (!result.ok) {
            setInputValue('');
            setError(
              result.reason === 'cooldown'
                ? `Too many wrong attempts. Try again in ${Math.max(1, Math.ceil(result.cooldownMsRemaining / 1000))}s.`
                : 'Incorrect current PIN.',
            );
            return;
          }
          onCompleted?.('PIN-Mode disabled.');
          onClose();
        } finally {
          setIsBusy(false);
        }
        return;
      }

      // Change mode: keep currentPin to verify atomically on final commit (or verify now via changePin? Better: store currentPin and move to enter-new, or verify now!)
      setCurrentPin(entered);
      setInputValue('');
      setStep('enter-new');
      return;
    }

    if (step === 'enter-new') {
      setDraftPin(entered);
      setInputValue('');
      setStep('confirm-new');
      return;
    }

    if (step === 'confirm-new') {
      if (entered !== draftPin) {
        setInputValue('');
        setError('PINs do not match. Try confirming again.');
        return;
      }

      setIsBusy(true);
      try {
        if (mode === 'enable') {
          await onEnablePin(entered);
          onCompleted?.('PIN-Mode enabled. Your app will lock every time you leave.');
          onClose();
        } else if (mode === 'change') {
          const res = await onChangePin(currentPin, entered);
          if (!res.ok) {
            setInputValue('');
            setCurrentPin('');
            setDraftPin('');
            setStep('verify-current');
            setError(
              res.reason === 'cooldown'
                ? `Too many wrong attempts. Try again in ${Math.max(1, Math.ceil(res.cooldownMsRemaining / 1000))}s.`
                : 'Current PIN was incorrect. Please try again.',
            );
            return;
          }
          onCompleted?.('PIN updated successfully.');
          onClose();
        }
      } finally {
        setIsBusy(false);
      }
    }
  };

  if (step === 'info') {
    return (
      <div className="space-y-5">
        <div className="space-y-3.5 border-b border-neutral-200/70 pb-5 dark:border-neutral-800/70">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
            <HexLockIcon className="h-5 w-5 shrink-0" />
            <span>How PIN-Mode works</span>
          </div>

          <ul className="space-y-2.5 pl-4 text-xs leading-relaxed text-[var(--text-muted)] marker:text-[#F59E0B] list-disc">
            <li>
              Every time you leave and re-enter B#, you will need to enter your
              4–6 digit PIN to view balances, transactions, or Shop Mode.
            </li>
            <li>
              Your PIN is hashed locally on this device and never included in
              exported{' '}
              <span className="font-mono text-[11px] font-medium text-[var(--text-primary)]">
                .json
              </span>{' '}
              backups.
            </li>
          </ul>
        </div>

        <p className="flex items-start gap-2.5 text-xs leading-relaxed text-[var(--text-muted)]">
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]"
            aria-hidden="true"
          />
          <span>
            Because B# has no cloud account, forgetting your PIN requires
            erasing local data to reset the app.
          </span>
        </p>

        <div className="flex items-center justify-center gap-4 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-xl px-5 text-sm font-medium text-[var(--text-muted)] transition hover:bg-neutral-100 hover:text-[var(--text-primary)] dark:hover:bg-neutral-800"
          >
            Return
          </button>
          <button
            type="button"
            onClick={() => {
              setInputValue('');
              setError(null);
              setStep('enter-new');
            }}
            className="h-10 rounded-xl bg-[#F59E0B] px-6 text-sm font-bold text-[#111111] transition hover:bg-[#FFA500]"
          >
            Proceed
          </button>
        </div>
      </div>
    );
  }

  const stepPrompt =
    step === 'verify-current'
      ? mode === 'disable'
        ? 'Enter your current PIN to disable PIN-Mode'
        : 'Enter your current PIN'
      : step === 'enter-new'
        ? 'Choose a 4–6 digit PIN'
        : 'Confirm your PIN';

  return (
    <div className="space-y-3">
      <p className="text-center text-xs font-medium text-[var(--text-primary)]">
        {stepPrompt}
      </p>

      <PinKeypad
        value={inputValue}
        onChange={(next) => {
          setInputValue(next);
          if (error) setError(null);
        }}
        onSubmit={(entered) => void handleSubmitStep(entered)}
        disabled={isBusy}
        error={error}
        submitLabel="OK"
      />

      <div className="flex justify-center pt-1">
        <button
          type="button"
          onClick={onClose}
          className="text-xs font-medium text-[var(--text-muted)] transition hover:text-[var(--text-primary)]"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
