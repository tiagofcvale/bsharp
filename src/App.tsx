import { useState } from 'react';
import { AppShell, OverduePlansBanner, type AppTabId } from '@/components/layout';
import { HexStatusBadge, MoneyDisplay } from '@/components/ui';
import { useBSharpData } from '@/hooks/useBSharpData';
import { useTheme } from '@/hooks/useTheme';

export function App() {
  const [activeTab, setActiveTab] = useState<AppTabId>('forecast');
  const { theme, toggleTheme } = useTheme();
  const state = useBSharpData();

  return (
    <AppShell
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      theme={theme}
      onToggleTheme={toggleTheme}
      currentBalanceCents={state.wallet.currentBalanceCents}
      horizonRiskLevel={state.forecast.riskLevel}
      shopSession={state.shopSession}
      hasOverduePlans={state.forecast.overdue.hasOverduePlans}
    >
      <OverduePlansBanner
        today={state.today}
        overdue={state.forecast.overdue}
        allPlannedItems={state.plannedItems}
      />

      {activeTab === 'forecast' && (
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Projected Ending Balance ({state.horizonPreset})
            </span>
            <HexStatusBadge level={state.forecast.riskLevel} />
          </div>
          <p className="mt-2 text-3xl font-bold">
            <MoneyDisplay cents={state.forecast.endingBalanceCents} tone="honey" />
          </p>
          <p className="mt-2 text-xs text-[var(--text-muted)]">
            Be sharp with every cent. Foresight for your hive, not hindsight.
          </p>
        </section>
      )}

      {activeTab === 'simulator' && (
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xs">
          <h2 className="text-base font-bold">What-If Shopping Simulator</h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Active simulated total:{' '}
            <MoneyDisplay
              cents={state.forecast.activeSimulatedTotalCents}
              className="font-semibold"
            />
          </p>
        </section>
      )}

      {activeTab === 'catalog' && (
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xs">
          <h2 className="text-base font-bold">Barcode Scanner & Price Catalog</h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            {state.catalogItems.length} saved items in your local catalog.
          </p>
        </section>
      )}

      {activeTab === 'settings' && (
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xs">
          <h2 className="text-base font-bold">Recurring Commitments & Local Data</h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            {state.recurringRules.length} recurring rules configured.
          </p>
        </section>
      )}
    </AppShell>
  );
}

export default App;
