import type { ReactNode } from 'react';
import { Moon, ShoppingCart, Sun } from 'lucide-react';
import type { ShopSession } from '@/domain/models';
import { calculateShopCartTotalCents } from '@/engine/shopMode';
import type { AppTheme } from '@/hooks/useTheme';
import { BSharpLogo, MoneyDisplay } from '@/components/ui';
import { BottomNav, type AppTabId } from './BottomNav';

export interface AppShellProps {
  activeTab: AppTabId;
  onSelectTab: (tab: AppTabId) => void;
  theme: AppTheme;
  onToggleTheme: () => void;
  shopSession: ShopSession;
  onOpenShopMode?: () => void;
  hasOverduePlans?: boolean;
  children: ReactNode;
}

const TAB_TITLES: Record<AppTabId, string> = {
  forecast: 'Forecast',
  simulator: 'Simulator',
  catalog: 'Catalog',
  settings: 'Recurring & Data',
};

export function AppShell({
  activeTab,
  onSelectTab,
  theme,
  onToggleTheme,
  shopSession,
  onOpenShopMode,
  hasOverduePlans = false,
  children,
}: AppShellProps) {
  const isShopActive = shopSession.status === 'active';
  const liveCartTotal = isShopActive
    ? calculateShopCartTotalCents(shopSession.items)
    : 0;

  return (
    <div className="min-h-svh bg-white pb-24 text-[var(--text-primary)] dark:bg-[#121212]">
      {/* Clean Sticky Top Header */}
      <header className="sticky top-0 z-30 border-b border-neutral-100 bg-white/90 backdrop-blur-md dark:border-neutral-800/60 dark:bg-[#121212]/90">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            <BSharpLogo className="h-9 w-9 shrink-0" />
            <h1 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
              {TAB_TITLES[activeTab]}
            </h1>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={
              theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'
            }
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[var(--text-muted)] transition hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            {theme === 'light' ? (
              <Moon className="h-4.5 w-4.5" aria-hidden="true" />
            ) : (
              <Sun className="h-4.5 w-4.5 text-[var(--brand-honey)]" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Active Shop Mode Resume Bar */}
        {isShopActive && onOpenShopMode && (
          <div className="border-t border-[var(--border-subtle)] bg-[var(--brand-honey)]/12 px-4 py-2">
            <div className="mx-auto flex max-w-2xl items-center justify-between gap-2 text-xs font-semibold text-[var(--text-primary)]">
              <div className="flex items-center gap-2">
                <ShoppingCart
                  className="h-4 w-4 shrink-0 text-[var(--brand-honey-text)]"
                  aria-hidden="true"
                />
                <span>
                  Shop Mode ·{' '}
                  <span className="tabular-nums">{shopSession.items.length}</span> items (
                  <MoneyDisplay cents={liveCartTotal} className="font-bold" />)
                </span>
              </div>
              <button
                type="button"
                onClick={onOpenShopMode}
                className="rounded-lg bg-[var(--brand-honey)] px-3 py-1 text-xs font-bold text-[#111111] transition hover:bg-[var(--brand-nectar)]"
              >
                Resume
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Main Content Container */}
      <main className="mx-auto max-w-2xl overflow-x-clip px-4 pt-5">
        {children}
      </main>

      {/* Mobile 4-Tab Bottom Navigation */}
      <BottomNav
        activeTab={activeTab}
        onSelectTab={onSelectTab}
        hasSimulatorAttention={isShopActive || hasOverduePlans}
      />
    </div>
  );
}
