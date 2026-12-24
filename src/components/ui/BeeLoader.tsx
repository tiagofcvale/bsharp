export interface BeeLoaderProps {
  label?: string;
  size?: 'sm' | 'md';
  className?: string;
}

/**
 * Minimalist animated bee loader with gently fluttering wings.
 * Used while loading data, looking up barcodes, or initializing the camera.
 */
export function BeeLoader({
  label,
  size = 'md',
  className = '',
}: BeeLoaderProps) {
  const iconClass = size === 'sm' ? 'h-5 w-5' : 'h-8 w-8';

  return (
    <span
      role="status"
      aria-live="polite"
      className={`inline-flex items-center gap-2 ${className}`.trim()}
    >
      <svg
        viewBox="0 0 48 42"
        fill="none"
        aria-hidden="true"
        className={`animate-bee-float shrink-0 ${iconClass}`}
      >
        {/* Fluttering wings */}
        <ellipse
          cx="19"
          cy="14"
          rx="6.5"
          ry="4"
          transform="rotate(-20 19 14)"
          stroke="currentColor"
          strokeWidth="1.7"
          className="animate-bee-wing-left"
        />
        <ellipse
          cx="29"
          cy="14"
          rx="6.5"
          ry="4"
          transform="rotate(20 29 14)"
          stroke="currentColor"
          strokeWidth="1.7"
          className="animate-bee-wing-right"
        />
        {/* Body */}
        <rect
          x="13"
          y="19"
          width="22"
          height="13"
          rx="6.5"
          stroke="currentColor"
          strokeWidth="1.8"
        />
        {/* Amber stripes */}
        <line x1="20" y1="19.5" x2="20" y2="31.5" stroke="#F59E0B" strokeWidth="1.8" />
        <line x1="26" y1="19.5" x2="26" y2="31.5" stroke="#F59E0B" strokeWidth="1.8" />
        {/* Eye */}
        <circle cx="31" cy="24.5" r="1.15" fill="currentColor" />
      </svg>
      {label && <span className="text-xs font-medium">{label}</span>}
    </span>
  );
}
