import type { CSSProperties } from 'react';

export interface BorderBeamProps {
  className?: string;
  borderWidth?: number;
  duration?: number;
  active?: boolean;
}

/**
 * Lightweight static amber border highlight.
 * Avoids continuous 60fps CPU repaints from animated conic-gradients on mobile.
 */
export function BorderBeam({
  className = '',
  borderWidth = 1.5,
  active = true,
}: BorderBeamProps) {
  if (!active) {
    return null;
  }

  const style = {
    '--beam-width': `${borderWidth}px`,
  } as CSSProperties;

  return (
    <span
      aria-hidden="true"
      style={style}
      className={`bsharp-border-beam pointer-events-none absolute inset-0 rounded-[inherit] ${className}`.trim()}
    />
  );
}
