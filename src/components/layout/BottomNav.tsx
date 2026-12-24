import type { ComponentType } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Repeat, ScanBarcode, ShoppingBasket, TrendingUp } from 'lucide-react';

export type AppTabId = 'forecast' | 'simulator' | 'catalog' | 'settings';

export interface BottomNavProps {
  activeTab: AppTabId;
  onSelectTab: (tab: AppTabId) => void;
  hasSimulatorAttention?: boolean;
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

export function BottomNav({
  activeTab,
  onSelectTab,
  hasSimulatorAttention = false,
}: BottomNavProps) {
  const prefersReducedMotion = useReducedMotion();
  const activeIndex = Math.max(
    0,
    NAV_TABS.findIndex((t) => t.id === activeTab),
  );

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-amber-200/50 bg-[#FFFDF2]/95 backdrop-blur-md dark:border-neutral-800/60 dark:bg-[#121212]/95"
    >
      <div className="relative mx-auto max-w-2xl px-2">
        {/* Scroll-proof sliding amber top indicator */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 right-2 left-2"
        >
          <motion.div
            animate={{ x: `${activeIndex * 100}%` }}
            transition={
              prefersReducedMotion
                ? { duration: 0 }
                : { type: 'spring', stiffness: 420, damping: 34 }
            }
            className="flex w-1/4 justify-center px-6"
          >
            <span className="h-0.5 w-full rounded-full bg-[var(--brand-honey)]" />
          </motion.div>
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
                className={`relative flex min-h-14 flex-col items-center justify-center gap-1 px-2 py-2 text-[11px] font-medium transition ${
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
