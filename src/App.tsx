import { useMemo, useState } from 'react';
import {
  AnimatePresence,
  motion,
  MotionConfig,
  useReducedMotion,
} from 'framer-motion';
import { AppShell, OverduePlansBanner, type AppTabId } from '@/components/layout';
import { CatalogView } from '@/features/catalog';
import { ForecastView } from '@/features/forecast';
import { SettingsView } from '@/features/settings';
import { ShopModeStartModal, ShopModeView } from '@/features/shop-mode';
import { SimulatorView } from '@/features/simulator';
import { useBSharpData } from '@/hooks/useBSharpData';
import { useTheme } from '@/hooks/useTheme';

const TAB_ORDER: Record<AppTabId, number> = {
  forecast: 0,
  simulator: 1,
  catalog: 2,
  settings: 3,
};

const TAB_VARIANTS = {
  enter: (direction: number) => ({
    x: direction * 16,
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
  },
  exit: (direction: number) => ({
    x: direction * -16,
    opacity: 0,
  }),
};

const REDUCED_TAB_VARIANTS = {
  enter: { x: 0, opacity: 0 },
  center: { x: 0, opacity: 1 },
  exit: { x: 0, opacity: 0 },
};

export function App() {
  const [tabState, setTabState] = useState<{ tab: AppTabId; direction: 1 | -1 }>(
    { tab: 'forecast', direction: 1 },
  );
  const activeTab = tabState.tab;
  const prefersReducedMotion = useReducedMotion();

  const handleSelectTab = (nextTab: AppTabId) => {
    setTabState((prev) => {
      if (prev.tab === nextTab) return prev;
      const direction = TAB_ORDER[nextTab] > TAB_ORDER[prev.tab] ? 1 : -1;
      return { tab: nextTab, direction };
    });
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0 });
    }
  };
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
      <MotionConfig reducedMotion="user">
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
      </MotionConfig>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <AppShell
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        theme={theme}
        onToggleTheme={toggleTheme}
        shopSession={state.shopSession}
        onOpenShopMode={() => setIsShopViewOpen(true)}
        hasOverduePlans={state.forecast.overdue.hasOverduePlans}
      >
        <OverduePlansBanner
          today={state.today}
          overdue={state.forecast.overdue}
          allPlannedItems={state.plannedItems}
        />

        <div className="relative overflow-x-clip">
          <AnimatePresence
            mode="popLayout"
            custom={tabState.direction}
            initial={false}
          >
            <motion.div
              key={activeTab}
              custom={tabState.direction}
              variants={prefersReducedMotion ? REDUCED_TAB_VARIANTS : TAB_VARIANTS}
              initial="enter"
              animate="center"
              exit="exit"
              transition={
                prefersReducedMotion
                  ? { duration: 0.08, ease: 'easeOut' }
                  : { duration: 0.2, ease: 'easeOut' }
              }
            >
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
            </motion.div>
          </AnimatePresence>
        </div>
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
    </MotionConfig>
  );
}

export default App;
