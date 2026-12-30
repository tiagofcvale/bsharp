import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { NutrientLevel, ProductNutrition } from '@/domain/models';

export interface NutritionDisclosureProps {
  nutrition: ProductNutrition;
}

const NUTRI_SCORE_COLORS: Record<'a' | 'b' | 'c' | 'd' | 'e', string> = {
  a: 'bg-[#038141] text-white',
  b: 'bg-[#85BB2F] text-[#111111]',
  c: 'bg-[#FECB02] text-[#111111]',
  d: 'bg-[#EE8100] text-white',
  e: 'bg-[#E63E11] text-white',
};

const LEVEL_DOT: Record<NutrientLevel, string> = {
  low: 'bg-[#10B981]',
  moderate: 'bg-[#F59E0B]',
  high: 'bg-[#EF4444]',
};

interface NutritionRow {
  label: string;
  value: string;
  level?: NutrientLevel;
}

export function NutritionDisclosure({ nutrition }: NutritionDisclosureProps) {
  const [isExpanded, setIsExpanded] = useState(false);

  const rows: NutritionRow[] = [];
  if (nutrition.energyKcal100g !== undefined) {
    rows.push({
      label: 'Energy',
      value: `${nutrition.energyKcal100g} kcal`,
    });
  }
  if (nutrition.proteins100g !== undefined) {
    rows.push({
      label: 'Protein',
      value: `${nutrition.proteins100g} g`,
    });
  }
  if (nutrition.carbohydrates100g !== undefined) {
    rows.push({
      label: 'Carbs',
      value: `${nutrition.carbohydrates100g} g`,
    });
  }
  if (nutrition.sugars100g !== undefined) {
    rows.push({
      label: 'Sugars',
      value: `${nutrition.sugars100g} g`,
      level: nutrition.nutrientLevels?.sugars,
    });
  }
  if (nutrition.fat100g !== undefined) {
    rows.push({
      label: 'Fat',
      value: `${nutrition.fat100g} g`,
      level: nutrition.nutrientLevels?.fat,
    });
  }
  if (nutrition.saturatedFat100g !== undefined) {
    rows.push({
      label: 'Saturated fat',
      value: `${nutrition.saturatedFat100g} g`,
      level: nutrition.nutrientLevels?.saturatedFat,
    });
  }
  if (nutrition.fiber100g !== undefined) {
    rows.push({
      label: 'Fiber',
      value: `${nutrition.fiber100g} g`,
    });
  }
  if (nutrition.salt100g !== undefined) {
    rows.push({
      label: 'Salt',
      value: `${nutrition.salt100g} g`,
      level: nutrition.nutrientLevels?.salt,
    });
  }

  return (
    <div className="rounded-xl border border-neutral-200/80 bg-neutral-50/60 dark:border-neutral-800 dark:bg-neutral-900/40">
      <button
        type="button"
        aria-expanded={isExpanded}
        onClick={() => setIsExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-xs font-medium text-[var(--text-primary)] transition hover:bg-neutral-100/70 dark:hover:bg-neutral-800/40"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span>Nutrition (per 100g)</span>
          {nutrition.nutriScoreGrade && (
            <span
              className={`inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                NUTRI_SCORE_COLORS[nutrition.nutriScoreGrade]
              }`}
            >
              Nutri-Score {nutrition.nutriScoreGrade.toUpperCase()}
            </span>
          )}
          {nutrition.novaGroup && (
            <span className="inline-flex items-center rounded bg-neutral-200/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-primary)] dark:bg-neutral-800">
              NOVA {nutrition.novaGroup}
            </span>
          )}
        </div>
        {isExpanded ? (
          <ChevronUp
            className="h-4 w-4 shrink-0 text-[var(--text-muted)]"
            aria-hidden="true"
          />
        ) : (
          <ChevronDown
            className="h-4 w-4 shrink-0 text-[var(--text-muted)]"
            aria-hidden="true"
          />
        )}
      </button>

      {isExpanded && (
        <div className="border-t border-neutral-200/70 px-3 py-2.5 dark:border-neutral-800">
          {rows.length === 0 ? (
            <p className="text-[11px] text-[var(--text-muted)]">
              Detailed per-100g values are not available for this product.
            </p>
          ) : (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
              {rows.map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between gap-2"
                >
                  <dt className="flex items-center gap-1.5 text-[var(--text-muted)]">
                    {row.level && (
                      <span
                        title={`${row.label}: ${row.level}`}
                        className={`h-2 w-2 shrink-0 rounded-full ${LEVEL_DOT[row.level]}`}
                      />
                    )}
                    <span>{row.label}</span>
                  </dt>
                  <dd className="font-mono font-medium tabular-nums text-[var(--text-primary)]">
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      )}
    </div>
  );
}
