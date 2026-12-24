export interface BSharpLogoProps {
  className?: string;
}

/**
 * Hexagonal B# brand mark (custom SVG).
 */
export function BSharpLogo({ className = 'h-9 w-9' }: BSharpLogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 200 200"
      role="img"
      aria-label="B# Logo"
      className={className}
    >
      <polygon
        points="100,14 176,58 176,142 100,186 24,142 24,58"
        fill="#FFA500"
        stroke="#111111"
        strokeWidth="6"
        strokeLinejoin="round"
      />
      <g stroke="#111111" strokeWidth="5" strokeLinecap="round">
        <line x1="100" y1="14" x2="100" y2="34" />
        <line x1="176" y1="58" x2="158" y2="68" />
        <line x1="176" y1="142" x2="158" y2="132" />
        <line x1="100" y1="186" x2="100" y2="166" />
        <line x1="24" y1="142" x2="42" y2="132" />
        <line x1="24" y1="58" x2="42" y2="68" />
      </g>
      <polygon
        points="100,34 158,68 158,132 100,166 42,132 42,68"
        fill="none"
        stroke="#111111"
        strokeWidth="5"
        strokeLinejoin="round"
      />
      <text
        x="100"
        y="104"
        textAnchor="middle"
        dominantBaseline="central"
        fontFamily="system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
        fontSize="68"
        fontWeight="800"
        fill="#111111"
        letterSpacing="-2"
      >
        B#
      </text>
    </svg>
  );
}
