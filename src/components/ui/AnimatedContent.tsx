import type { ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

export interface AnimatedContentProps {
  children: ReactNode;
  className?: string;
  delay?: number;
  y?: number;
  duration?: number;
  as?: 'div' | 'li' | 'section';
}

const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

/**
 * Subtle fade-in + vertical slide entrance (React Bits AnimatedContent style).
 * Automatically disables motion when `prefers-reduced-motion` is enabled.
 */
export function AnimatedContent({
  children,
  className,
  delay = 0,
  y = 6,
  duration = 0.22,
  as = 'div',
}: AnimatedContentProps) {
  const prefersReducedMotion = useReducedMotion();

  const initial = prefersReducedMotion ? false : { opacity: 0, y };
  const animateState = { opacity: 1, y: 0 };
  const transition = prefersReducedMotion
    ? { duration: 0 }
    : { duration, delay, ease: EASE_OUT };

  if (as === 'li') {
    return (
      <motion.li
        initial={initial}
        animate={animateState}
        transition={transition}
        className={className}
      >
        {children}
      </motion.li>
    );
  }

  if (as === 'section') {
    return (
      <motion.section
        initial={initial}
        animate={animateState}
        transition={transition}
        className={className}
      >
        {children}
      </motion.section>
    );
  }

  return (
    <motion.div
      initial={initial}
      animate={animateState}
      transition={transition}
      className={className}
    >
      {children}
    </motion.div>
  );
}
