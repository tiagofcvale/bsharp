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
      className="mb-4 rounded-2xl border border-[#F59E0B]/45 bg-[#F59E0B]/10 p-4"
    >
      <div className="flex items-start gap-2.5">
        <CalendarClock
          className="mt-0.5 h-5 w-5 shrink-0 text-[var(--brand-honey-text)]"
          aria-hidden="true"
        />
        <div className="flex-1">
          <h2 className="text-sm font-bold text-[var(--text-primary)]">
            Past-due planned purchases
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Active items past their scheduled date are currently projected onto today. Keep
            them by picking a new date or discard them.
          </p>
        </div>
      </div>

      <div className="mt-3 space-y-2.5">
        {overdue.overdueBaskets.map((basket) => {
          const subtotal = allPlannedItems
            .filter((it) => it.basketId === basket.id && it.status === 'planned' && it.active)
            .reduce((sum, it) => sum + multiplyCents(it.unitPriceCents, it.quantity), 0);

          return (
            <div
              key={basket.id}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-bold text-[var(--text-primary)]">
                    Basket: {basket.name}
                  </span>
                  <span className="ml-2 font-mono tabular-nums text-[var(--text-muted)]">
                    (was {basket.targetDate})
                  </span>
                </div>
                <MoneyDisplay cents={subtotal} className="font-semibold" />
              </div>

              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  aria-label={`New date for ${basket.name}`}
                  min={today}
                  value={getSelectedDate(basket.id)}
                  onChange={(e) =>
                    setDatesById((prev) => ({ ...prev, [basket.id]: e.target.value }))
                  }
                  className="h-11 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 font-mono text-xs tabular-nums text-[var(--text-primary)]"
                />
                <button
                  type="button"
                  onClick={() => void handleRescheduleBasket(basket)}
                  className="h-11 rounded-xl bg-[var(--brand-honey)] px-3.5 text-xs font-bold text-[#0F0F12] transition hover:bg-[var(--brand-nectar)]"
                >
                  Reschedule
                </button>
                <button
                  type="button"
                  onClick={() => void discardBasket(basket.id)}
                  aria-label={`Discard ${basket.name}`}
                  className="flex h-11 items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs font-semibold text-[var(--text-muted)] transition hover:text-[var(--status-critical)]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Discard
                </button>
              </div>
            </div>
          );
        })}

        {overdue.overdueStandaloneItems.map((item) => (
          <div
            key={item.id}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <div>
                <span className="font-bold text-[var(--text-primary)]">{item.name}</span>
                <span className="ml-2 font-mono tabular-nums text-[var(--text-muted)]">
                  (was {item.scheduledDate})
                </span>
              </div>
              <MoneyDisplay
                cents={multiplyCents(item.unitPriceCents, item.quantity)}
                className="font-semibold"
              />
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <input
                type="date"
                aria-label={`New date for ${item.name}`}
                min={today}
                value={getSelectedDate(item.id)}
                onChange={(e) =>
                  setDatesById((prev) => ({ ...prev, [item.id]: e.target.value }))
                }
                className="h-11 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 font-mono text-xs tabular-nums text-[var(--text-primary)]"
              />
              <button
                type="button"
                onClick={() => void handleRescheduleItem(item)}
                className="h-11 rounded-xl bg-[var(--brand-honey)] px-3.5 text-xs font-bold text-[#0F0F12] transition hover:bg-[var(--brand-nectar)]"
              >
                Reschedule
              </button>
              <button
                type="button"
                onClick={() => void discardPlannedItem(item.id)}
                aria-label={`Discard ${item.name}`}
                className="flex h-11 items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs font-semibold text-[var(--text-muted)] transition hover:text-[var(--status-critical)]"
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
