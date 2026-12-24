import type { CatalogItem } from '@/domain/models';
import { computePriceDelta } from '@/domain/money';
import { BottomSheet, MoneyDisplay } from '@/components/ui';

export interface PriceHistorySheetProps {
  item: CatalogItem | null;
  onClose: () => void;
}

export function PriceHistorySheet({ item, onClose }: PriceHistorySheetProps) {
  if (!item) {
    return null;
  }

  const history = [...item.priceHistory];

  return (
    <BottomSheet
      isOpen={true}
      onClose={onClose}
      title={`Price History · ${item.name}`}
      subtitle={
        item.barcode
          ? `EAN ${item.barcode} · ${history.length} recorded price points`
          : `${history.length} recorded price points`
      }
    >
      <ul className="divide-y divide-[var(--border-subtle)]">
        {history.map((point, idx) => {
          const prev = idx > 0 ? history[idx - 1] : null;
          const delta = prev
            ? computePriceDelta(prev.priceCents, point.priceCents)
            : null;

          return (
            <li
              key={`${point.recordedAt}-${idx}`}
              className="flex items-center justify-between gap-3 py-2.5 text-xs"
            >
              <div>
                <p className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                  {point.recordedAt.slice(0, 10)}
                </p>
                {point.store && (
                  <p className="text-[11px] text-[var(--text-muted)]">{point.store}</p>
                )}
              </div>

              <div className="flex items-center gap-2">
                {delta && delta.direction !== 'same' && (
                  <span
                    className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                      delta.direction === 'up'
                        ? 'bg-[#EF4444]/12 text-[#B91C1C] dark:text-[#F87171]'
                        : 'bg-[#10B981]/12 text-[#047857] dark:text-[#34D399]'
                    }`}
                  >
                    <MoneyDisplay
                      cents={delta.diffCents}
                      showPlusSign={true}
                      tone={delta.direction === 'up' ? 'negative' : 'positive'}
                    />
                    {delta.percentChange !== null
                      ? ` (${delta.percentChange > 0 ? '+' : ''}${delta.percentChange}%)`
                      : ''}
                  </span>
                )}
                <MoneyDisplay
                  cents={point.priceCents}
                  className="text-sm font-bold"
                />
              </div>
            </li>
          );
        })}
      </ul>
    </BottomSheet>
  );
}
