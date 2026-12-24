import { motion, useReducedMotion } from 'framer-motion';

export interface HexCheckboxProps {
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel: string;
}

/**
 * Hexagonal checkbox styled for B# Simulator items.
 * Preserves a native sr-only checkbox input for full keyboard/screen-reader accessibility.
 */
export function HexCheckbox({
  checked,
  disabled = false,
  onChange,
  ariaLabel,
}: HexCheckboxProps) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <span className="relative inline-flex h-5 w-5 shrink-0 items-center justify-center">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <motion.span
        aria-hidden="true"
        key={checked ? 'checked' : 'unchecked'}
        initial={prefersReducedMotion ? false : { scale: 0.9 }}
        animate={{ scale: 1 }}
        transition={
          prefersReducedMotion
            ? { duration: 0 }
            : { type: 'spring', stiffness: 520, damping: 28 }
        }
        className="inline-flex h-5 w-5 items-center justify-center rounded-sm peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--brand-honey)]/50"
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none">
          <polygon
            points="12,2 21,7 21,17 12,22 3,17 3,7"
            fill={checked ? '#F59E0B' : 'transparent'}
            stroke={checked ? '#F59E0B' : 'currentColor'}
            strokeWidth="1.75"
            strokeLinejoin="round"
            className={
              checked
                ? ''
                : 'text-neutral-300 transition-colors dark:text-neutral-700'
            }
          />
          {checked && (
            <path
              d="M8.5 12.2 L10.9 14.6 L15.8 9.6"
              stroke="#111111"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
        </svg>
      </motion.span>
    </span>
  );
}
