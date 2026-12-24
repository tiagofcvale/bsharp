import type { CSSProperties } from 'react';

export interface BorderBeamProps {
  className?: string;
  borderWidth?: number;
  duration?: number;
  active?: boolean;
}

/**
 * Subtle animated amber conic-gradient border beam (Magic UI style).
 * Masks strictly to the element's border and pauses under `prefers-reduced-motion`.
 */
export function BorderBeam({
  className = '',
  borderWidth = 1.5,
  duration = 4.5,
  active = true,
}: BorderBeamProps) {
  if (!active) {
    return null;
  }

  const style = {
    padding: `${borderWidth}px`,
    '--beam-duration': `${duration}s`,
  } as CSSProperties;

  return (
    <span
      aria-hidden="true"
      style={style}
      className={`bsharp-border-beam pointer-events-none absolute inset-0 rounded-[inherit] ${className}`.trim()}
    />
  );
}
