import type { ReactNode } from 'react';

export interface AnimatedContentProps {
  children: ReactNode;
  className?: string;
  delay?: number;
  y?: number;
  duration?: number;
  as?: 'div' | 'li' | 'section';
}

/**
 * Lightweight structural wrapper for list items and sections.
 * Kept animation-free at the per-item level so tab switches and mobile
 * scrolling stay at 60fps without mounting dozens of JS animation instances.
 */
export function AnimatedContent({
  children,
  className,
  as = 'div',
}: AnimatedContentProps) {
  if (as === 'li') {
    return <li className={className}>{children}</li>;
  }

  if (as === 'section') {
    return <section className={className}>{children}</section>;
  }

  return <div className={className}>{children}</div>;
}
