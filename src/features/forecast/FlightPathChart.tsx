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
  // 'YYYY-MM-DD' -> 'MM/DD'
  return `${iso.slice(5, 7)}/${iso.slice(8, 10)}`;
}

/**
 * Daily Projected Balance Chart ("The Flight Path" — DESIGN.md Section 4.2 & US-04).
 * Uses Honey Gold (#F59E0B) curve, dashed Safety Buffer line, and Hornet Red (#EF4444) deficit cue.
 */
export function FlightPathChart({
  days,
  safetyBufferCents,
  lowestBalanceCents,
}: FlightPathChartProps) {
  const data: ChartDatum[] = days.map((d) => ({
    date: d.date,
    shortDate: formatShortDate(d.date),
    balanceEuros: d.closingBalanceCents / 100,
    closingBalanceCents: d.closingBalanceCents,
    recurringCount: d.recurringOccurrences.length,
    simulatedCount: d.simulatedEntries.length,
  }));

  const hasDeficit = lowestBalanceCents < 0;
  const strokeColor = hasDeficit ? '#EF4444' : '#F59E0B';
  const gradientId = hasDeficit ? 'bsharpDeficitGrad' : 'bsharpHoneyGrad';
  const bufferEuros = safetyBufferCents / 100;

  return (
    <div className="h-56 w-full" aria-label="Daily projected balance chart">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 10, left: -12, bottom: 0 }}>
          <defs>
            <linearGradient id="bsharpHoneyGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#F59E0B" stopOpacity={0.32} />
              <stop offset="95%" stopColor="#F59E0B" stopOpacity={0.02} />
            </linearGradient>
            <linearGradient id="bsharpDeficitGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#EF4444" stopOpacity={0.3} />
              <stop offset="95%" stopColor="#EF4444" stopOpacity={0.03} />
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
            minTickGap={18}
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
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs shadow-lg">
                  <p className="font-mono font-semibold tabular-nums text-[var(--text-muted)]">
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
              strokeDasharray="5 4"
              strokeWidth={1.5}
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
            strokeWidth={2.5}
            fillOpacity={1}
            fill={`url(#${gradientId})`}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
