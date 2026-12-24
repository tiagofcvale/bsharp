import { useMemo, useState } from 'react';
import { AppShell, OverduePlansBanner, type AppTabId } from '@/components/layout';
import { CatalogView } from '@/features/catalog';
import { ForecastView } from '@/features/forecast';
import { SettingsView } from '@/features/settings';
import { ShopModeStartModal, ShopModeView } from '@/features/shop-mode';
import { SimulatorView } from '@/features/simulator';
import { useBSharpData } from '@/hooks/useBSharpData';
import { useTheme } from '@/hooks/useTheme';

export function App() {
  const [activeTab, setActiveTab] = useState<AppTabId>('forecast');
  const [isShopViewOpen, setIsShopViewOpen] = useState(false);
  const [shopStartConfig, setShopStartConfig] = useState<{
    open: boolean;
    linkedBasketId?: string;
  }>({ open: false });

  const { theme, setTheme, toggleTheme } = useTheme();
  const state = useBSharpData();

  const plannedBaskets = useMemo(
    () => state.baskets.filter((b) => b.status === 'planned'),
    [state.baskets],
  );

  const hasExistingData =
    state.wallet.currentBalanceCents !== 0 ||
    state.transactions.length > 0 ||
    state.recurringRules.length > 0 ||
    state.catalogItems.length > 0 ||
    state.baskets.length > 0 ||
    state.plannedItems.length > 0;

  if (isShopViewOpen && state.shopSession.status === 'active') {
    return (
      <ShopModeView
        today={state.today}
        horizonEndDate={state.horizonEndDate}
        wallet={state.wallet}
        session={state.shopSession}
        recurringRules={state.recurringRules}
        baskets={state.baskets}
        plannedItems={state.plannedItems}
        catalogItems={state.catalogItems}
        theme={theme}
        onToggleTheme={toggleTheme}
        onMinimize={() => setIsShopViewOpen(false)}
      />
    );
  }

  return (
    <>
      <AppShell
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        theme={theme}
        onToggleTheme={toggleTheme}
        currentBalanceCents={state.wallet.currentBalanceCents}
        horizonRiskLevel={state.forecast.riskLevel}
        shopSession={state.shopSession}
        onOpenShopMode={() => setIsShopViewOpen(true)}
        hasOverduePlans={state.forecast.overdue.hasOverduePlans}
      >
        <OverduePlansBanner
          today={state.today}
          overdue={state.forecast.overdue}
          allPlannedItems={state.plannedItems}
        />

        {activeTab === 'forecast' && (
          <ForecastView
            today={state.today}
            wallet={state.wallet}
            transactions={state.transactions}
            forecast={state.forecast}
            horizonPreset={state.horizonPreset}
            customEndDate={state.customEndDate}
            onSelectHorizonPreset={state.setHorizonPreset}
            onChangeCustomEndDate={state.setCustomHorizonEndDate}
            isCleanSlate={!hasExistingData}
          />
        )}

        {activeTab === 'simulator' && (
          <SimulatorView
            today={state.today}
            baskets={state.baskets}
            plannedItems={state.plannedItems}
            catalogItems={state.catalogItems}
            forecast={state.forecast}
            onStartShopMode={(opts) => {
              if (
                state.shopSession.status === 'active' &&
                !opts?.linkedBasketId
              ) {
                setIsShopViewOpen(true);
              } else {
                setShopStartConfig({
                  open: true,
                  linkedBasketId: opts?.linkedBasketId,
                });
              }
            }}
          />
        )}

        {activeTab === 'catalog' && (
          <CatalogView
            today={state.today}
            catalogItems={state.catalogItems}
            baskets={state.baskets}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            today={state.today}
            horizonEndDate={state.horizonEndDate}
            recurringRules={state.recurringRules}
            theme={theme}
            onSetTheme={setTheme}
            storageStatus={state.storageStatus}
            hasExistingData={hasExistingData}
          />
        )}
      </AppShell>

      <ShopModeStartModal
        isOpen={shopStartConfig.open}
        onClose={() => setShopStartConfig({ open: false })}
        onStarted={() => {
          setShopStartConfig({ open: false });
          setIsShopViewOpen(true);
        }}
        plannedBaskets={plannedBaskets}
        plannedItems={state.plannedItems}
        initialLinkedBasketId={shopStartConfig.linkedBasketId}
      />
    </>
  );
}

export default App;
