import type { ComponentType } from 'react';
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

/**
 * Thumb-zone 4-tab mobile bottom navigation with >=48x48px touch targets
 * (CONTEXT_AND_ARCHITECTURE.md Section 4 & DESIGN.md Section 5).
 */
export function BottomNav({
  activeTab,
  onSelectTab,
  hasSimulatorAttention = false,
}: BottomNavProps) {
  return (
    <nav
      aria-label="Primary navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md"
    >
      <div className="mx-auto grid max-w-2xl grid-cols-4 gap-1 px-2 py-1.5">
        {NAV_TABS.map(({ id, label, Icon }) => {
          const isActive = activeTab === id;
          const showDot = id === 'simulator' && hasSimulatorAttention;

          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex min-h-13 flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1.5 text-xs font-semibold transition ${
                isActive
                  ? 'bg-[var(--bg-elevated)] text-[var(--brand-honey-text)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span className="relative">
                <Icon className="h-5 w-5" aria-hidden="true" />
                {showDot && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-0.5 -right-1.5 h-2 w-2 rounded-full bg-[var(--brand-honey)]"
                  />
                )}
              </span>
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
