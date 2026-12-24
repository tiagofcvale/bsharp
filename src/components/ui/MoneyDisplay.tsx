import { formatCents, type Cents } from '@/domain/money';

export type MoneyTone = 'default' | 'honey' | 'positive' | 'negative' | 'muted';

export interface MoneyDisplayProps {
  cents: Cents;
  showPlusSign?: boolean;
  tone?: MoneyTone;
  className?: string;
}

const TONE_CLASSES: Record<MoneyTone, string> = {
  default: 'text-[var(--text-primary)]',
  honey: 'text-[var(--brand-honey-text)]',
  positive: 'text-[var(--status-safe)]',
  negative: 'text-[var(--status-critical)]',
  muted: 'text-[var(--text-muted)]',
};

/**
 * Displays integer cents in EUR with mandatory `tabular-nums` alignment (DESIGN.md Section 3).
 */
export function MoneyDisplay({
  cents,
  showPlusSign = false,
  tone = 'default',
  className = '',
}: MoneyDisplayProps) {
  const effectiveTone =
    tone === 'default' && cents < 0 ? TONE_CLASSES.negative : TONE_CLASSES[tone];

  return (
    <span className={`font-mono tabular-nums ${effectiveTone} ${className}`.trim()}>
      {formatCents(cents, { showPlusSign })}
    </span>
  );
}
