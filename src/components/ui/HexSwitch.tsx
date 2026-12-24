import { motion, useReducedMotion } from 'framer-motion';

export interface HexSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel: string;
  disabled?: boolean;
}

/**
 * Clean, minimalist B# toggle switch with a hexagonal thumb containing
 * a line-art bee SVG and a simple smooth slide animation.
 */
export function HexSwitch({
  checked,
  onChange,
  ariaLabel,
  disabled = false,
}: HexSwitchProps) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/40 disabled:cursor-not-allowed disabled:opacity-50 ${
        checked ? 'bg-[#F59E0B]' : 'bg-neutral-200 dark:bg-neutral-800'
      }`}
    >
      <motion.span
        aria-hidden="true"
        initial={false}
        animate={{ x: checked ? 20 : 0 }}
        transition={
          prefersReducedMotion
            ? { duration: 0 }
            : { type: 'spring', stiffness: 450, damping: 32 }
        }
        className={`relative inline-flex h-5 w-5 items-center justify-center transition-opacity ${
          checked
            ? 'opacity-100 drop-shadow-[0_1px_1.5px_rgba(0,0,0,0.16)]'
            : 'opacity-75'
        }`}
      >
        {/* Hexagonal thumb + minimalist line-art bee inside */}
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none">
          <polygon
            points="12,1.2 21.4,6.6 21.4,17.4 12,22.8 2.6,17.4 2.6,6.6"
            fill="#FFFFFF"
          />
          <g transform="translate(3, 4.2)">
            <ellipse
              cx="7.2"
              cy="4.7"
              rx="2.3"
              ry="1.4"
              transform="rotate(-22 7.2 4.7)"
              stroke={checked ? '#1A1A1A' : '#71717A'}
              strokeWidth="1.2"
            />
            <ellipse
              cx="11"
              cy="4.7"
              rx="2"
              ry="1.25"
              transform="rotate(22 11 4.7)"
              stroke={checked ? '#1A1A1A' : '#71717A'}
              strokeWidth="1.2"
            />
            <rect
              x="4.2"
              y="6.8"
              width="9.6"
              height="5.8"
              rx="2.9"
              fill="#FFFFFF"
              stroke={checked ? '#1A1A1A' : '#71717A'}
              strokeWidth="1.3"
            />
            <line
              x1="7.6"
              y1="7.2"
              x2="7.6"
              y2="12.2"
              stroke={checked ? '#F59E0B' : '#A1A1AA'}
              strokeWidth="1.4"
            />
            <line
              x1="10.4"
              y1="7.2"
              x2="10.4"
              y2="12.2"
              stroke={checked ? '#F59E0B' : '#A1A1AA'}
              strokeWidth="1.4"
            />
          </g>
        </svg>
      </motion.span>
    </button>
  );
}
