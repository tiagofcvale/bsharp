import type { ComponentType } from 'react';
import { motion, useTransform, type MotionValue } from 'framer-motion';
import { Repeat, ScanBarcode, ShoppingBasket, TrendingUp } from 'lucide-react';

export type AppTabId = 'forecast' | 'simulator' | 'catalog' | 'settings';

export interface BottomNavProps {
  activeTab: AppTabId;
  onSelectTab: (tab: AppTabId) => void;
  hasSimulatorAttention?: boolean;
  /** Optional real-time tab progress (0..3) driven by SwipeTabCarousel drag/spring. */
  progress?: MotionValue<number>;
}

interface NavTabItem {
  id: AppTabId;
  label: string;
  Icon: ComponentType<{ className?: string }>;
}

const NAV_TABS: readonly NavTabItem[] = [
  { id: 'forecast', label: 'Forecast', Icon: TrendingUp },
  { id: 'simulator', label: 'Simulator', Icon: ShoppingBasket },
  { id: 'catalog', label: 'Catalog', Icon: ScanBarcode },
  { id: 'settings', label: 'Recurring', Icon: Repeat },
];

function SyncedIndicator({ progress }: { progress: MotionValue<number> }) {
  const x = useTransform(progress, (p) => `${p * 100}%`);
  return (
    <motion.div
      style={{ x }}
      className="flex w-1/4 justify-center px-6 will-change-transform"
    >
      <span className="h-0.5 w-full rounded-full bg-[var(--brand-honey)]" />
    </motion.div>
  );
}

export function BottomNav({
  activeTab,
  onSelectTab,
  hasSimulatorAttention = false,
  progress,
}: BottomNavProps) {
  const activeIndex = Math.max(
    0,
    NAV_TABS.findIndex((t) => t.id === activeTab),
  );

  return (
    <nav
      aria-label="Primary navigation"
      className="relative z-40 shrink-0 border-t border-amber-200/50 bg-[#FFFDF2]/98 dark:border-neutral-800/60 dark:bg-[#121212]/98"
    >
      <div className="relative mx-auto max-w-2xl px-2">
        {/* Real-time sliding amber top indicator */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 right-2 left-2"
        >
          {progress ? (
            <SyncedIndicator progress={progress} />
          ) : (
            <div
              style={{ transform: `translate3d(${activeIndex * 100}%, 0, 0)` }}
              className="flex w-1/4 justify-center px-6 transition-transform duration-150 ease-out"
            >
              <span className="h-0.5 w-full rounded-full bg-[var(--brand-honey)]" />
            </div>
          )}
        </div>

        <div className="grid grid-cols-4">
          {NAV_TABS.map(({ id, label, Icon }) => {
            const isActive = activeTab === id;
            const showDot = id === 'simulator' && hasSimulatorAttention;

            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex min-h-14 flex-col items-center justify-center gap-1 px-2 py-2 text-[11px] font-medium transition-colors ${
                  isActive
                    ? 'text-[var(--brand-honey-text)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span className="relative">
                  <Icon
                    className={`h-5 w-5 ${isActive ? 'stroke-[2.2]' : 'stroke-[1.75]'}`}
                    aria-hidden="true"
                  />
                  {showDot && (
                    <span
                      aria-hidden="true"
                      className="absolute -top-0.5 -right-1.5 h-2 w-2 rounded-full bg-[var(--brand-honey)]"
                    />
                  )}
                </span>
                <span className={isActive ? 'font-semibold' : ''}>{label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
