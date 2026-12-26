import type { CatalogItem } from '@/domain/models';
import { computePriceDelta } from '@/domain/money';
import { BottomSheet, MoneyDisplay } from '@/components/ui';

export interface PriceHistorySheetProps {
  item: CatalogItem | null;
  onClose: () => void;
}

export function PriceHistorySheet({ item, onClose }: PriceHistorySheetProps) {
  const history = item ? [...item.priceHistory] : [];

  return (
    <BottomSheet
      isOpen={item !== null}
      onClose={onClose}
      title={item ? `Price History · ${item.name}` : 'Price History'}
      subtitle={
        item
          ? item.barcode
            ? `EAN ${item.barcode} · ${history.length} ${history.length === 1 ? 'entry' : 'entries'}`
            : `${history.length} ${history.length === 1 ? 'entry' : 'entries'}`
          : undefined
      }
    >
      {item && (
        <ul className="divide-y divide-neutral-100 dark:divide-neutral-800/60">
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
                  <p className="font-mono font-medium tabular-nums text-[var(--text-primary)]">
                    {point.recordedAt.slice(0, 10)}
                  </p>
                  {point.store && (
                    <p className="text-[11px] text-[var(--text-muted)]">{point.store}</p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {delta && delta.direction !== 'same' && (
                    <span
                      className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                        delta.direction === 'up'
                          ? 'bg-[#EF4444]/10 text-[#B91C1C] dark:text-[#F87171]'
                          : 'bg-[#10B981]/10 text-[#047857] dark:text-[#34D399]'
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
                    className="text-sm font-semibold"
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </BottomSheet>
  );
}
