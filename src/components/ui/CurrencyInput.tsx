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
 * Mobile-first EUR currency input (`inputMode="decimal"`, 48px touch height, `tabular-nums`)
 * that converts user strings into integer cents strictly at the UI boundary (ADR-03).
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
        className="mb-1.5 block text-xs font-semibold text-[var(--text-muted)]"
      >
        {label}
      </label>
      <div className="relative flex items-center">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-3.5 font-mono text-sm font-bold text-[var(--text-muted)]"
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
          className={`h-12 w-full rounded-xl border bg-[var(--bg-primary)] pl-8 pr-3.5 font-mono text-base tabular-nums text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/50 focus:outline-none ${
            error
              ? 'border-[var(--status-critical)] focus:border-[var(--status-critical)]'
              : 'border-[var(--border-subtle)] focus:border-[var(--brand-honey)]'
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
