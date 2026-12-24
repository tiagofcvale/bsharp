import type { ReactNode } from 'react';
import { HoneycombPattern } from './HoneycombPattern';

export interface BeeEmptyStateProps {
  title?: string;
  message: string;
  action?: ReactNode;
  compact?: boolean;
}

/**
 * Floating borderless empty state with minimalist line-art bee SVG
 * and radial-masked honeycomb background texture.
 */
export function BeeEmptyState({
  title,
  message,
  action,
  compact = false,
}: BeeEmptyStateProps) {
  return (
    <div
      className={`relative overflow-hidden text-center ${
        compact ? 'px-4 py-8' : 'px-6 py-11'
      }`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_center,black_20%,transparent_72%)]"
      >
        <HoneycombPattern />
      </div>

      <div className="relative flex flex-col items-center">
        {/* Minimalist line-art bee SVG */}
        <svg
          viewBox="0 0 64 56"
          fill="none"
          aria-hidden="true"
          className={`text-[var(--text-muted)] ${compact ? 'h-10 w-10' : 'h-12 w-12'}`}
        >
          {/* Dotted flight trail */}
          <path
            d="M6 38 C10 34, 14 35, 16 32"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeDasharray="2 3.5"
            opacity="0.55"
          />
          {/* Wings */}
          <ellipse
            cx="29"
            cy="19"
            rx="7"
            ry="4.5"
            transform="rotate(-24 29 19)"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <ellipse
            cx="37"
            cy="19"
            rx="6"
            ry="4"
            transform="rotate(24 37 19)"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          {/* Body */}
          <rect
            x="22"
            y="24"
            width="22"
            height="14"
            rx="7"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          {/* Subtle amber stripes */}
          <line
            x1="29"
            y1="24.5"
            x2="29"
            y2="37.5"
            stroke="#F59E0B"
            strokeWidth="1.6"
          />
          <line
            x1="35"
            y1="24.5"
            x2="35"
            y2="37.5"
            stroke="#F59E0B"
            strokeWidth="1.6"
          />
          {/* Stinger */}
          <path
            d="M22 31 L18.5 31"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          {/* Antennae */}
          <path
            d="M42 26 C44.5 22, 47 21.5, 48.5 22.5"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          <path
            d="M43.5 28 C46.5 26, 48.5 26.5, 49.5 27.5"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          {/* Eye */}
          <circle cx="40.5" cy="29.5" r="1.1" fill="currentColor" />
        </svg>

        {title && (
          <p className="mt-2.5 text-sm font-semibold text-[var(--text-primary)]">
            {title}
          </p>
        )}
        <p className="mt-1 max-w-xs text-xs leading-relaxed text-[var(--text-muted)]">
          {message}
        </p>
        {action && <div className="mt-4">{action}</div>}
      </div>
    </div>
  );
}
