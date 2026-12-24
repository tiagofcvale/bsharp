import { useEffect, useRef, useState } from 'react';
import { animate, useReducedMotion } from 'framer-motion';
import { formatCents, type Cents } from '@/domain/money';
import type { MoneyTone } from './MoneyDisplay';

export interface CountUpMoneyProps {
  cents: Cents;
  showPlusSign?: boolean;
  tone?: MoneyTone | 'none';
  mono?: boolean;
  className?: string;
  duration?: number;
}

const TONE_CLASSES: Record<MoneyTone | 'none', string> = {
  default: 'text-[var(--text-primary)]',
  honey: 'text-[var(--brand-honey-text)]',
  positive: 'text-[var(--status-safe)]',
  negative: 'text-[var(--status-critical)]',
  muted: 'text-[var(--text-muted)]',
  none: '',
};

/**
 * Smooth numeric CountUp money display (React Bits style) with EUR formatting
 * and mandatory `tabular-nums`. Respects `prefers-reduced-motion`.
 */
export function CountUpMoney({
  cents,
  showPlusSign = false,
  tone = 'default',
  mono = true,
  className = '',
  duration = 0.42,
}: CountUpMoneyProps) {
  const prefersReducedMotion = useReducedMotion();
  const [displayCents, setDisplayCents] = useState<Cents>(cents);
  const currentRef = useRef<Cents>(cents);

  useEffect(() => {
    const from = currentRef.current;
    if (from === cents) {
      return;
    }

    if (prefersReducedMotion) {
      currentRef.current = cents;
      const frame = requestAnimationFrame(() => setDisplayCents(cents));
      return () => cancelAnimationFrame(frame);
    }

    const controls = animate(from, cents, {
      duration,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => {
        const rounded = Math.round(latest);
        currentRef.current = rounded;
        setDisplayCents(rounded);
      },
      onComplete: () => {
        currentRef.current = cents;
        setDisplayCents(cents);
      },
    });

    return () => controls.stop();
  }, [cents, duration, prefersReducedMotion]);

  const effectiveTone =
    tone === 'default' && displayCents < 0
      ? TONE_CLASSES.negative
      : TONE_CLASSES[tone];

  return (
    <span
      className={`${mono ? 'font-mono ' : ''}tabular-nums ${effectiveTone} ${className}`.trim()}
    >
      {formatCents(displayCents, { showPlusSign })}
    </span>
  );
}
