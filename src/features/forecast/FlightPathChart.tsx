import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCents, type Cents } from '@/domain/money';
import type { DailyForecastPoint } from '@/engine/forecast';

export interface FlightPathChartProps {
  days: readonly DailyForecastPoint[];
  safetyBufferCents: Cents;
  lowestBalanceCents: Cents;
  lowestBalanceDate?: string;
}

interface ChartDatum {
  date: string;
  shortDate: string;
  balanceEuros: number;
  closingBalanceCents: Cents;
  recurringCount: number;
  simulatedCount: number;
}

function formatShortDate(iso: string): string {
  return `${iso.slice(5, 7)}/${iso.slice(8, 10)}`;
}

function formatCompactEuros(cents: Cents): string {
  const full = formatCents(cents);
  return full.endsWith('.00') ? full.slice(0, -3) : full;
}

/**
 * Hexagonal hover/touch active dot marker in amber (or red on deficit).
 */
function HexActiveDot(props: {
  cx?: number;
  cy?: number;
  fillColor: string;
}) {
  const { cx, cy, fillColor } = props;
  if (typeof cx !== 'number' || typeof cy !== 'number') {
    return null;
  }
  const r = 5.5;
  const points = Array.from({ length: 6 }, (_, i) => {
    const angle = (Math.PI / 3) * i - Math.PI / 2;
    return `${cx + r * Math.cos(angle)},${cy + r * Math.sin(angle)}`;
  }).join(' ');

  return (
    <polygon
      points={points}
      fill={fillColor}
      stroke="var(--bg-primary)"
      strokeWidth={1.75}
      strokeLinejoin="round"
    />
  );
}

/**
 * Minimalist 14px line-art bee marker positioned at the horizon minimum point.
 */
function LowestPointBeeDot(props: {
  cx?: number;
  cy?: number;
  payload?: ChartDatum;
  targetDate?: string;
  accentColor: string;
}) {
  const { cx, cy, payload, targetDate, accentColor } = props;
  if (
    typeof cx !== 'number' ||
    typeof cy !== 'number' ||
    !payload ||
    !targetDate ||
    payload.date !== targetDate
  ) {
    return null;
  }

  return (
    <g transform={`translate(${cx}, ${cy})`} aria-label="Horizon lowest point">
      {/* Subtle anchor dot on the curve */}
      <circle r={2.75} fill={accentColor} stroke="var(--bg-primary)" strokeWidth={1.25} />
      {/* Minimalist 14px line-art bee perched just above the dip */}
      <g transform="translate(-7, -18)" color="var(--text-muted)">
        <ellipse
          cx="5.2"
          cy="3.6"
          rx="2.3"
          ry="1.4"
          transform="rotate(-22 5.2 3.6)"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.05"
        />
        <ellipse
          cx="8.6"
          cy="3.6"
          rx="2"
          ry="1.25"
          transform="rotate(22 8.6 3.6)"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.05"
        />
        <rect
          x="3"
          y="5.5"
          width="8"
          height="5"
          rx="2.5"
          fill="var(--bg-primary)"
          stroke="currentColor"
          strokeWidth="1.15"
        />
        <line x1="5.8" y1="5.8" x2="5.8" y2="10.2" stroke={accentColor} strokeWidth="1.15" />
        <line x1="8" y1="5.8" x2="8" y2="10.2" stroke={accentColor} strokeWidth="1.15" />
      </g>
    </g>
  );
}

/**
 * Custom SVG label on the right edge of the Reserve reference line with a tiny hex icon.
 */
function ReserveReferenceLabel(props: {
  viewBox?: { x?: number; y?: number; width?: number };
  labelText: string;
}) {
  const x = (props.viewBox?.x ?? 0) + (props.viewBox?.width ?? 0);
  const y = props.viewBox?.y ?? 0;

  return (
    <g transform={`translate(${x - 4}, ${y - 6})`}>
      <text
        x={0}
        y={0}
        textAnchor="end"
        fontSize={10}
        fontWeight={600}
        fill="#B45309"
        className="font-mono tabular-nums dark:fill-[#FBBF24]"
      >
        {props.labelText}
      </text>
      {/* Small minimalist hexagon icon to the left of the text */}
      <polygon
        points="4,0.5 7.2,2.3 7.2,5.9 4,7.7 0.8,5.9 0.8,2.3"
        transform={`translate(${-(props.labelText.length * 6.1 + 11)}, -7.5)`}
        fill="#F59E0B"
        fillOpacity={0.85}
      />
    </g>
  );
}

/**
 * Daily Projected Balance Chart.
 * Uses amber (#F59E0B) curve, hexagonal active marker, minimalist bee on the lowest dip,
 * and a dashed Reserve line with a hexagonal label.
 */
export function FlightPathChart({
  days,
  safetyBufferCents,
  lowestBalanceCents,
  lowestBalanceDate,
}: FlightPathChartProps) {
  const data: ChartDatum[] = days.map((d) => ({
    date: d.date,
    shortDate: formatShortDate(d.date),
    balanceEuros: d.closingBalanceCents / 100,
    closingBalanceCents: d.closingBalanceCents,
    recurringCount: d.recurringOccurrences.length,
    simulatedCount: d.simulatedEntries.length,
  }));

  const hasClearMinimum =
    data.length > 1 &&
    data.some((d) => d.closingBalanceCents !== data[0].closingBalanceCents);

  const resolvedLowestDate =
    hasClearMinimum
      ? lowestBalanceDate ??
        data.find((d) => d.closingBalanceCents === lowestBalanceCents)?.date
      : undefined;

  const hasDeficit = lowestBalanceCents < 0;
  const strokeColor = hasDeficit ? '#EF4444' : '#F59E0B';
  const activeHexColor = hasDeficit ? '#EF4444' : '#FFA500';
  const gradientId = hasDeficit ? 'bsharpDeficitGrad' : 'bsharpHoneyGrad';
  const bufferEuros = safetyBufferCents / 100;
  const reserveLabel = `Reserve ${formatCompactEuros(safetyBufferCents)}`;

  return (
    <div
      className="h-52 w-full"
      aria-label="Daily projected balance chart"
      data-no-swipe="true"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 20, right: 8, left: -14, bottom: 0 }}>
          <defs>
            <linearGradient id="bsharpHoneyGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#F59E0B" stopOpacity={0.22} />
              <stop offset="95%" stopColor="#F59E0B" stopOpacity={0.01} />
            </linearGradient>
            <linearGradient id="bsharpDeficitGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#EF4444" stopOpacity={0.22} />
              <stop offset="95%" stopColor="#EF4444" stopOpacity={0.01} />
            </linearGradient>
          </defs>

          <CartesianGrid
            strokeDasharray="3 3"
            stroke="var(--border-subtle)"
            vertical={false}
          />
          <XAxis
            dataKey="shortDate"
            tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
            tickLine={false}
            axisLine={{ stroke: 'var(--border-subtle)' }}
            minTickGap={20}
          />
          <YAxis
            tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
            tickLine={false}
            axisLine={false}
            tickFormatter={(val: number) => `€${Math.round(val)}`}
          />
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload || payload.length === 0) {
                return null;
              }
              const point = payload[0].payload as ChartDatum;
              return (
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs shadow-md">
                  <p className="font-mono font-medium tabular-nums text-[var(--text-muted)]">
                    {point.date}
                  </p>
                  <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[var(--text-primary)]">
                    {formatCents(point.closingBalanceCents)}
                  </p>
                  {(point.recurringCount > 0 || point.simulatedCount > 0) && (
                    <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                      {point.recurringCount > 0
                        ? `${point.recurringCount} recurring`
                        : ''}
                      {point.recurringCount > 0 && point.simulatedCount > 0 ? ' · ' : ''}
                      {point.simulatedCount > 0
                        ? `${point.simulatedCount} planned`
                        : ''}
                    </p>
                  )}
                </div>
              );
            }}
          />

          {safetyBufferCents > 0 && (
            <ReferenceLine
              y={bufferEuros}
              stroke="#F59E0B"
              strokeDasharray="4 4"
              strokeWidth={1.25}
              strokeOpacity={0.65}
              label={(labelProps) => (
                <ReserveReferenceLabel
                  viewBox={labelProps.viewBox}
                  labelText={reserveLabel}
                />
              )}
            />
          )}

          {lowestBalanceCents <= safetyBufferCents && (
            <ReferenceLine
              y={0}
              stroke="#EF4444"
              strokeDasharray="3 3"
              strokeWidth={1.25}
            />
          )}

          <Area
            type="monotone"
            dataKey="balanceEuros"
            stroke={strokeColor}
            strokeWidth={2}
            fillOpacity={1}
            fill={`url(#${gradientId})`}
            isAnimationActive={false}
            dot={(dotProps) => (
              <LowestPointBeeDot
                key={dotProps.payload?.date ?? dotProps.index}
                cx={dotProps.cx}
                cy={dotProps.cy}
                payload={dotProps.payload}
                targetDate={resolvedLowestDate}
                accentColor={strokeColor}
              />
            )}
            activeDot={(dotProps) => (
              <HexActiveDot
                cx={dotProps.cx}
                cy={dotProps.cy}
                fillColor={activeHexColor}
              />
            )}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
