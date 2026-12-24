import { useId } from 'react';
import {
  parseCurrencyToCents,
  type Cents,
  type ParseCurrencyOptions,
} from '@/domain/money';

export interface CurrencyInputProps extends ParseCurrencyOptions {
  label: string;
  value: string;
  onValueChange: (raw: string, parsedCents: Cents | null) => void;
  placeholder?: string;
  autoFocus?: boolean;
  error?: string | null;
  helperText?: string;
  id?: string;
  required?: boolean;
}

/**
 * EUR currency input (`inputMode="decimal"`, `tabular-nums`) with soft amber focus ring.
 * Converts user strings into integer cents strictly at the UI boundary.
 */
export function CurrencyInput({
  label,
  value,
  onValueChange,
  allowNegative = false,
  allowZero = true,
  placeholder = '0.00',
  autoFocus = false,
  error,
  helperText,
  id,
  required = false,
}: CurrencyInputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;

  return (
    <div className="w-full">
      <label
        htmlFor={inputId}
        className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
      >
        {label}
      </label>
      <div className="relative flex items-center">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-3.5 font-mono text-sm font-semibold text-[var(--text-muted)]"
        >
          €
        </span>
        <input
          id={inputId}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          autoFocus={autoFocus}
          required={required}
          placeholder={placeholder}
          value={value}
          onChange={(event) => {
            const raw = event.target.value;
            const parsed = parseCurrencyToCents(raw, { allowNegative, allowZero });
            onValueChange(raw, parsed);
          }}
          className={`h-11 w-full rounded-xl border bg-white pl-8 pr-3.5 font-mono text-base tabular-nums text-[var(--text-primary)] transition placeholder:text-[var(--text-muted)]/50 focus:outline-none dark:bg-neutral-900 ${
            error
              ? 'border-[var(--status-critical)] focus:border-[var(--status-critical)] focus:ring-2 focus:ring-red-500/25'
              : 'border-neutral-200 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/30 dark:border-neutral-800'
          }`}
        />
      </div>
      {error ? (
        <p role="alert" className="mt-1 text-xs font-medium text-[var(--status-critical)]">
          {error}
        </p>
      ) : helperText ? (
        <p className="mt-1 text-xs text-[var(--text-muted)]">{helperText}</p>
      ) : null}
    </div>
  );
}
