import type { ReactNode } from 'react';
import { Moon, ShoppingCart, Sun } from 'lucide-react';
import type { RiskLevel, ShopSession } from '@/domain/models';
import type { Cents } from '@/domain/money';
import { calculateShopCartTotalCents } from '@/engine/shopMode';
import type { AppTheme } from '@/hooks/useTheme';
import { HexStatusBadge, MoneyDisplay } from '@/components/ui';
import { BottomNav, type AppTabId } from './BottomNav';

export interface AppShellProps {
  activeTab: AppTabId;
  onSelectTab: (tab: AppTabId) => void;
  theme: AppTheme;
  onToggleTheme: () => void;
  currentBalanceCents: Cents;
  horizonRiskLevel: RiskLevel;
  shopSession: ShopSession;
  onOpenShopMode?: () => void;
  hasOverduePlans?: boolean;
  children: ReactNode;
}

const TAB_TITLES: Record<AppTabId, string> = {
  forecast: 'Cash-Flow Forecast',
  simulator: 'What-If Simulator',
  catalog: 'Scanner & Catalog',
  settings: 'Recurring & Data',
};

export function AppShell({
  activeTab,
  onSelectTab,
  theme,
  onToggleTheme,
  currentBalanceCents,
  horizonRiskLevel,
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
    <div className="min-h-svh bg-[var(--bg-primary)] pb-24 text-[var(--text-primary)]">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            {/* Honeycomb B# Monogram */}
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-honey)] font-mono text-base font-extrabold text-[#0F0F12] shadow-xs">
              B#
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold tracking-tight text-[var(--text-primary)]">
                  {TAB_TITLES[activeTab]}
                </span>
                <HexStatusBadge level={horizonRiskLevel} compact />
              </div>
              <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                <span>Wallet:</span>
                <MoneyDisplay
                  cents={currentBalanceCents}
                  className="font-semibold"
                />
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={
              theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'
            }
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] transition hover:opacity-90"
          >
            {theme === 'light' ? (
              <Moon className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Sun className="h-5 w-5 text-[var(--brand-honey)]" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Active Shop Mode Resume Bar */}
        {isShopActive && onOpenShopMode && (
          <div className="border-t border-[#F59E0B]/30 bg-[var(--brand-honey)] px-4 py-2 text-[#0F0F12]">
            <div className="mx-auto flex max-w-2xl items-center justify-between gap-2 text-xs font-bold">
              <div className="flex items-center gap-2">
                <ShoppingCart className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Shop Mode Active · {shopSession.items.length} items (
                  <span className="font-mono tabular-nums">
                    <MoneyDisplay
                      cents={liveCartTotal}
                      className="!text-[#0F0F12]"
                    />
                  </span>
                  )
                </span>
              </div>
              <button
                type="button"
                onClick={onOpenShopMode}
                className="rounded-lg bg-[#0F0F12] px-3 py-1.5 text-xs font-bold text-[#FAF8F5]"
              >
                Resume
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Main Content Container */}
      <main className="mx-auto max-w-2xl px-4 pt-4">{children}</main>

      {/* Mobile 4-Tab Bottom Navigation */}
      <BottomNav
        activeTab={activeTab}
        onSelectTab={onSelectTab}
        hasSimulatorAttention={isShopActive || hasOverduePlans}
      />
    </div>
  );
}
