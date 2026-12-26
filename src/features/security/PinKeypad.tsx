import { useEffect } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Delete } from 'lucide-react';
import { PIN_MAX_LENGTH, PIN_MIN_LENGTH } from '@/services/pinLock';

export interface PinKeypadProps {
  value: string;
  onChange: (next: string) => void;
  onSubmit: (pin: string) => void;
  disabled?: boolean;
  error?: string | null;
  helperText?: string;
  submitLabel?: string;
  enableKeyboard?: boolean;
}

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

export function PinKeypad({
  value,
  onChange,
  onSubmit,
  disabled = false,
  error,
  helperText,
  submitLabel = 'OK',
  enableKeyboard = true,
}: PinKeypadProps) {
  const prefersReducedMotion = useReducedMotion();
  const canSubmit =
    !disabled &&
    value.length >= PIN_MIN_LENGTH &&
    value.length <= PIN_MAX_LENGTH;

  const appendDigit = (digit: string) => {
    if (disabled || value.length >= PIN_MAX_LENGTH) return;
    onChange(`${value}${digit}`);
  };

  const handleBackspace = () => {
    if (disabled || value.length === 0) return;
    onChange(value.slice(0, -1));
  };

  const handleConfirm = () => {
    if (!canSubmit) return;
    onSubmit(value);
  };

  useEffect(() => {
    if (!enableKeyboard || disabled) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key >= '0' && event.key <= '9') {
        if (value.length < PIN_MAX_LENGTH) {
          event.preventDefault();
          onChange(`${value}${event.key}`);
        }
      } else if (event.key === 'Backspace') {
        if (value.length > 0) {
          event.preventDefault();
          onChange(value.slice(0, -1));
        }
      } else if (event.key === 'Enter') {
        if (value.length >= PIN_MIN_LENGTH && value.length <= PIN_MAX_LENGTH) {
          event.preventDefault();
          onSubmit(value);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enableKeyboard, disabled, value, onChange, onSubmit]);

  return (
    <div className="mx-auto w-full max-w-xs select-none">
      {/* Dynamic Masked PIN Dots (fixed height prevents keypad jump) */}
      <div
        role="status"
        aria-label={`${value.length} of ${PIN_MAX_LENGTH} PIN digits entered`}
        className="flex h-8 items-center justify-center gap-3"
      >
        <AnimatePresence initial={false}>
          {Array.from({ length: value.length }, (_, idx) => (
            <motion.span
              key={idx}
              aria-hidden="true"
              initial={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : { scale: 0, opacity: 0 }
              }
              animate={
                prefersReducedMotion
                  ? { opacity: 1 }
                  : { scale: 1, opacity: 1 }
              }
              exit={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : { scale: 0, opacity: 0 }
              }
              transition={
                prefersReducedMotion
                  ? { duration: 0.08 }
                  : { type: 'spring', stiffness: 520, damping: 28 }
              }
              className="h-3.5 w-3.5 rounded-full bg-[#F59E0B] ring-2 ring-[#FFA500]/25"
            />
          ))}
        </AnimatePresence>
      </div>

      {/* Feedback Line (error or explicit helper only) */}
      <div className="mt-1 min-h-5 text-center">
        {error ? (
          <p role="alert" className="text-xs font-medium text-[var(--status-critical)]">
            {error}
          </p>
        ) : helperText ? (
          <p className="text-xs text-[var(--text-muted)]">{helperText}</p>
        ) : null}
      </div>

      {/* 3x4 Mobile-First Numeric Keypad (>= 48x48px touch targets) */}
      <div className="mt-4 grid grid-cols-3 gap-2.5">
        {DIGITS.map((digit) => (
          <button
            key={digit}
            type="button"
            disabled={disabled || value.length >= PIN_MAX_LENGTH}
            onClick={() => appendDigit(digit)}
            className="flex h-14 items-center justify-center rounded-2xl border border-neutral-200/80 bg-white font-mono text-xl font-semibold tabular-nums text-[var(--text-primary)] transition active:scale-95 hover:bg-amber-50/70 disabled:opacity-45 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:bg-neutral-800"
          >
            {digit}
          </button>
        ))}

        <button
          type="button"
          disabled={disabled || value.length === 0}
          onClick={handleBackspace}
          aria-label="Backspace"
          className="flex h-14 items-center justify-center rounded-2xl border border-neutral-200/80 bg-neutral-50 text-[var(--text-muted)] transition active:scale-95 hover:bg-neutral-100 hover:text-[var(--text-primary)] disabled:opacity-40 dark:border-neutral-800 dark:bg-neutral-900/70 dark:hover:bg-neutral-800"
        >
          <Delete className="h-5 w-5" aria-hidden="true" />
        </button>

        <button
          type="button"
          disabled={disabled || value.length >= PIN_MAX_LENGTH}
          onClick={() => appendDigit('0')}
          className="flex h-14 items-center justify-center rounded-2xl border border-neutral-200/80 bg-white font-mono text-xl font-semibold tabular-nums text-[var(--text-primary)] transition active:scale-95 hover:bg-amber-50/70 disabled:opacity-45 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:bg-neutral-800"
        >
          0
        </button>

        <button
          type="button"
          disabled={!canSubmit}
          onClick={handleConfirm}
          className="flex h-14 items-center justify-center rounded-2xl bg-[var(--brand-honey)] text-sm font-bold text-[#111111] transition active:scale-95 hover:bg-[var(--brand-nectar)] disabled:opacity-40"
        >
          {submitLabel}
        </button>
      </div>
    </div>
  );
}
