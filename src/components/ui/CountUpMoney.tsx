import { useEffect, useRef, useState } from 'react';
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

function isReducedMotionActive(): boolean {
  if (typeof document !== 'undefined' && document.documentElement.dataset.reducedMotion === 'true') {
    return true;
  }
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  return false;
}

/**
 * Lightweight numeric money display with optional short count-up transition,
 * EUR formatting, and mandatory `tabular-nums`. Respects reduced motion.
 */
export function CountUpMoney({
  cents,
  showPlusSign = false,
  tone = 'default',
  mono = true,
  className = '',
  duration = 0.22,
}: CountUpMoneyProps) {
  const [displayCents, setDisplayCents] = useState<Cents>(cents);
  const currentRef = useRef<Cents>(cents);

  useEffect(() => {
    const from = currentRef.current;
    if (from === cents) {
      return;
    }

    if (isReducedMotionActive() || typeof requestAnimationFrame !== 'function') {
      currentRef.current = cents;
      const timer = setTimeout(() => setDisplayCents(cents), 0);
      return () => clearTimeout(timer);
    }

    const durationMs = Math.min(260, Math.max(80, duration * 1000));
    const startTime = performance.now();
    let frameId = 0;

    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      const nextValue = Math.round(from + (cents - from) * eased);

      if (nextValue !== currentRef.current) {
        currentRef.current = nextValue;
        setDisplayCents(nextValue);
      }

      if (progress < 1) {
        frameId = requestAnimationFrame(step);
      } else if (currentRef.current !== cents) {
        currentRef.current = cents;
        setDisplayCents(cents);
      }
    };

    frameId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frameId);
  }, [cents, duration]);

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
