import type { RiskLevel } from '@/domain/models';

export interface HexStatusBadgeProps {
  level: RiskLevel;
  label?: string;
  compact?: boolean;
  /** Discreet minimal dot indicator without pill border/background */
  dotOnly?: boolean;
}

const STATUS_META: Record<
  RiskLevel,
  { defaultLabel: string; badgeClass: string; textClass: string; hexFill: string }
> = {
  safe: {
    defaultLabel: 'Healthy Hive',
    badgeClass:
      'border-[#10B981]/25 bg-[#10B981]/8 text-[#047857] dark:text-[#34D399]',
    textClass: 'text-[#047857] dark:text-[#34D399]',
    hexFill: '#10B981',
  },
  warning: {
    defaultLabel: 'Buzz Zone',
    badgeClass:
      'border-[#F59E0B]/35 bg-[#F59E0B]/10 text-[#B45309] dark:text-[#FBBF24]',
    textClass: 'text-[#B45309] dark:text-[#FBBF24]',
    hexFill: '#F59E0B',
  },
  critical: {
    defaultLabel: 'Sting Alert',
    badgeClass:
      'border-[#EF4444]/30 bg-[#EF4444]/10 text-[#B91C1C] dark:text-[#F87171]',
    textClass: 'text-[#B91C1C] dark:text-[#F87171]',
    hexFill: '#EF4444',
  },
};

/**
 * Subtle honeycomb status indicator.
 */
export function HexStatusBadge({
  level,
  label,
  compact = false,
  dotOnly = false,
}: HexStatusBadgeProps) {
  const meta = STATUS_META[level];
  const resolvedLabel = label ?? meta.defaultLabel;

  if (dotOnly) {
    return (
      <span
        title={resolvedLabel}
        aria-label={resolvedLabel}
        className={`inline-flex items-center gap-1.5 text-xs font-medium ${meta.textClass}`}
      >
        <span
          aria-hidden="true"
          className="h-2 w-2 rounded-full"
          style={{ backgroundColor: meta.hexFill }}
        />
        {!compact && <span>{resolvedLabel}</span>}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
    >
      <svg
        viewBox="0 0 16 16"
        aria-hidden="true"
        className="h-3 w-3 shrink-0"
      >
        <polygon
          points="8,1 14,4.5 14,11.5 8,15 2,11.5 2,4.5"
          fill={meta.hexFill}
        />
      </svg>
      {!compact && <span>{resolvedLabel}</span>}
    </span>
  );
}
