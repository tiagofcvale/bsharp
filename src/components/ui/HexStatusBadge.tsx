import type { RiskLevel } from '@/domain/models';

export interface HexStatusBadgeProps {
  level: RiskLevel;
  label?: string;
  compact?: boolean;
}

const STATUS_META: Record<
  RiskLevel,
  { defaultLabel: string; badgeClass: string; hexFill: string }
> = {
  safe: {
    defaultLabel: 'Healthy Hive',
    badgeClass:
      'border-[#10B981]/30 bg-[#10B981]/10 text-[#047857] dark:text-[#34D399]',
    hexFill: '#10B981',
  },
  warning: {
    defaultLabel: 'Buzz Zone',
    badgeClass:
      'border-[#F59E0B]/40 bg-[#F59E0B]/15 text-[#B45309] dark:text-[#FBBF24]',
    hexFill: '#F59E0B',
  },
  critical: {
    defaultLabel: 'Sting Alert',
    badgeClass:
      'border-[#EF4444]/35 bg-[#EF4444]/12 text-[#B91C1C] dark:text-[#F87171]',
    hexFill: '#EF4444',
  },
};

/**
 * Subtle honeycomb status badge (DESIGN.md Section 2 & 4.1).
 */
export function HexStatusBadge({
  level,
  label,
  compact = false,
}: HexStatusBadgeProps) {
  const meta = STATUS_META[level];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${meta.badgeClass}`}
    >
      <svg
        viewBox="0 0 16 16"
        aria-hidden="true"
        className="h-3.5 w-3.5 shrink-0"
      >
        <polygon
          points="8,1 14,4.5 14,11.5 8,15 2,11.5 2,4.5"
          fill={meta.hexFill}
        />
      </svg>
      {!compact && <span>{label ?? meta.defaultLabel}</span>}
    </span>
  );
}
