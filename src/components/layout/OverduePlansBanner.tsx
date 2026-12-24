import { useState } from 'react';
import { CalendarClock, Trash2 } from 'lucide-react';
import {
  discardBasket,
  discardPlannedItem,
  rescheduleBasket,
  reschedulePlannedItem,
} from '@/db';
import type { ISODateString } from '@/domain/dates';
import type { Basket, PlannedItem } from '@/domain/models';
import { multiplyCents } from '@/domain/money';
import type { OverduePlanNotice } from '@/engine/forecast';
import { MoneyDisplay } from '@/components/ui';

export interface OverduePlansBannerProps {
  today: ISODateString;
  overdue: OverduePlanNotice;
  allPlannedItems: readonly PlannedItem[];
}

export function OverduePlansBanner({
  today,
  overdue,
  allPlannedItems,
}: OverduePlansBannerProps) {
  const [datesById, setDatesById] = useState<Record<string, ISODateString>>({});

  if (!overdue.hasOverduePlans) {
    return null;
  }

  const getSelectedDate = (id: string) => datesById[id] ?? today;

  const handleRescheduleBasket = async (basket: Basket) => {
    await rescheduleBasket(basket.id, getSelectedDate(basket.id));
  };

  const handleRescheduleItem = async (item: PlannedItem) => {
    await reschedulePlannedItem(item.id, getSelectedDate(item.id));
  };

  return (
    <section
      aria-label="Overdue planned purchases"
      className="mb-5 rounded-2xl border border-[#F59E0B]/35 bg-[#F59E0B]/[0.06] p-4"
    >
      <div className="flex items-start gap-2.5">
        <CalendarClock
          className="mt-0.5 h-4.5 w-4.5 shrink-0 text-[var(--brand-honey-text)]"
          aria-hidden="true"
        />
        <div className="flex-1">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Past-due planned purchases
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Projected onto today. Pick a new date or discard them.
          </p>
        </div>
      </div>

      <div className="mt-3 divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
        {overdue.overdueBaskets.map((basket) => {
          const subtotal = allPlannedItems
            .filter((it) => it.basketId === basket.id && it.status === 'planned' && it.active)
            .reduce((sum, it) => sum + multiplyCents(it.unitPriceCents, it.quantity), 0);

          return (
            <div key={basket.id} className="py-3 first:pt-3 last:pb-0">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className="font-semibold text-[var(--text-primary)]">
                    {basket.name}
                  </span>
                  <span className="ml-2 font-mono tabular-nums text-[var(--text-muted)]">
                    {basket.targetDate}
                  </span>
                </div>
                <MoneyDisplay cents={subtotal} className="font-semibold" />
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  aria-label={`New date for ${basket.name}`}
                  min={today}
                  value={getSelectedDate(basket.id)}
                  onChange={(e) =>
                    setDatesById((prev) => ({ ...prev, [basket.id]: e.target.value }))
                  }
                  className="h-9 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 font-mono text-xs tabular-nums text-[var(--text-primary)]"
                />
                <button
                  type="button"
                  onClick={() => void handleRescheduleBasket(basket)}
                  className="h-9 rounded-lg bg-[var(--brand-honey)] px-3 text-xs font-semibold text-[#111111] transition hover:bg-[var(--brand-nectar)]"
                >
                  Reschedule
                </button>
                <button
                  type="button"
                  onClick={() => void discardBasket(basket.id)}
                  aria-label={`Discard ${basket.name}`}
                  className="flex h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-[var(--text-muted)] transition hover:bg-[var(--bg-surface)] hover:text-[var(--status-critical)]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Discard
                </button>
              </div>
            </div>
          );
        })}

        {overdue.overdueStandaloneItems.map((item) => (
          <div key={item.id} className="py-3 first:pt-3 last:pb-0">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <span className="font-semibold text-[var(--text-primary)]">{item.name}</span>
                <span className="ml-2 font-mono tabular-nums text-[var(--text-muted)]">
                  {item.scheduledDate}
                </span>
              </div>
              <MoneyDisplay
                cents={multiplyCents(item.unitPriceCents, item.quantity)}
                className="font-semibold"
              />
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-2">
              <input
                type="date"
                aria-label={`New date for ${item.name}`}
                min={today}
                value={getSelectedDate(item.id)}
                onChange={(e) =>
                  setDatesById((prev) => ({ ...prev, [item.id]: e.target.value }))
                }
                className="h-9 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 font-mono text-xs tabular-nums text-[var(--text-primary)]"
              />
              <button
                type="button"
                onClick={() => void handleRescheduleItem(item)}
                className="h-9 rounded-lg bg-[var(--brand-honey)] px-3 text-xs font-semibold text-[#111111] transition hover:bg-[var(--brand-nectar)]"
              >
                Reschedule
              </button>
              <button
                type="button"
                onClick={() => void discardPlannedItem(item.id)}
                aria-label={`Discard ${item.name}`}
                className="flex h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-[var(--text-muted)] transition hover:bg-[var(--bg-surface)] hover:text-[var(--status-critical)]"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Discard
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
