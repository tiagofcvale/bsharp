import { useId } from 'react';

export interface HoneycombPatternProps {
  className?: string;
}

/**
 * Subtle geometric honeycomb background texture (3%–4% opacity).
 * Intended strictly for the main balance card and empty states.
 */
export function HoneycombPattern({ className = '' }: HoneycombPatternProps) {
  const patternId = useId();

  return (
    <svg
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 h-full w-full text-amber-700 opacity-[0.11] dark:text-[var(--text-primary)] dark:opacity-[0.06] ${className}`.trim()}
    >
      <defs>
        <pattern
          id={patternId}
          width="36"
          height="62.35"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M18 0 L36 10.39 L36 31.18 L18 41.57 L0 31.18 L0 10.39 Z M18 41.57 L18 62.35 M0 31.18 L-18 41.57 M36 31.18 L54 41.57"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.15"
          />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${patternId})`} />
    </svg>
  );
}
