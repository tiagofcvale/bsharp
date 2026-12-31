import { useCallback, useMemo, useState } from 'react';
import { MotionConfig, useMotionValue } from 'framer-motion';
import {
  AppShell,
  OverduePlansBanner,
  SwipeTabCarousel,
  type AppTabId,
  type SwipeTabSlide,
} from '@/components/layout';
import { CatalogView } from '@/features/catalog';
import { ForecastView } from '@/features/forecast';
import { PinLockScreen } from '@/features/security';
import { AppSettingsModal, SettingsView } from '@/features/settings';
import { ShopModeStartModal, ShopModeView } from '@/features/shop-mode';
import { SimulatorView } from '@/features/simulator';
import { useAppBackGuard } from '@/hooks/useBackNavigation';
import { useBSharpData } from '@/hooks/useBSharpData';
import { usePinLock } from '@/hooks/usePinLock';
import { useReducedMotionPreference } from '@/hooks/useReducedMotionPreference';
import { useTheme } from '@/hooks/useTheme';

const TAB_LIST: readonly AppTabId[] = [
  'forecast',
  'simulator',
  'catalog',
  'settings',
];

const TAB_ORDER: Record<AppTabId, number> = {
  forecast: 0,
  simulator: 1,
  catalog: 2,
  settings: 3,
};

export function App() {
  const [activeTab, setActiveTab] = useState<AppTabId>('forecast');
  const activeIndex = TAB_ORDER[activeTab];
  const tabProgress = useMotionValue(activeIndex);
  const { reducedMotion, setReducedMotion } = useReducedMotionPreference();

  const handleSelectTab = useCallback((nextTab: AppTabId) => {
    setActiveTab(nextTab);
  }, []);

  const handleChangeIndex = useCallback((nextIndex: number) => {
    const nextTab = TAB_LIST[nextIndex];
    if (nextTab) {
      setActiveTab(nextTab);
    }
  }, []);

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isShopViewOpen, setIsShopViewOpen] = useState(false);
  const [shopStartConfig, setShopStartConfig] = useState<{
    open: boolean;
    linkedBasketId?: string;
  }>({ open: false });

  useAppBackGuard(() => {
    if (isShopViewOpen) {
      setIsShopViewOpen(false);
      return;
    }
    if (activeTab !== 'forecast') {
      setActiveTab('forecast');
    }
  });

  const { theme, setTheme, toggleTheme } = useTheme();
  const pinLock = usePinLock();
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

  const slides: readonly SwipeTabSlide[] = [
    {
      id: 'forecast',
      content: (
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
      ),
    },
    {
      id: 'simulator',
      content: (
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
      ),
    },
    {
      id: 'catalog',
      content: (
        <CatalogView
          today={state.today}
          catalogItems={state.catalogItems}
          baskets={state.baskets}
        />
      ),
    },
    {
      id: 'settings',
      content: (
        <SettingsView
          today={state.today}
          horizonEndDate={state.horizonEndDate}
          recurringRules={state.recurringRules}
        />
      ),
    },
  ];

  if (pinLock.isEnabled && pinLock.isLocked) {
    return (
      <MotionConfig reducedMotion={reducedMotion ? 'always' : 'user'}>
        <PinLockScreen
          cooldownSecondsRemaining={pinLock.cooldownSecondsRemaining}
          biometricMethod={pinLock.biometricMethod}
          onUnlock={pinLock.unlockWithPin}
          onUnlockWithBiometric={
            pinLock.biometricEnabled ? pinLock.unlockWithBiometric : undefined
          }
          onResetApp={pinLock.resetAppAndUnlock}
        />
      </MotionConfig>
    );
  }

  if (isShopViewOpen && state.shopSession.status === 'active') {
    return (
      <MotionConfig reducedMotion={reducedMotion ? 'always' : 'user'}>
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
    <MotionConfig reducedMotion={reducedMotion ? 'always' : 'user'}>
      <AppShell
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        theme={theme}
        onToggleTheme={toggleTheme}
        onOpenSettings={() => setIsSettingsOpen(true)}
        shopSession={state.shopSession}
        onOpenShopMode={() => setIsShopViewOpen(true)}
        hasOverduePlans={state.forecast.overdue.hasOverduePlans}
        tabProgress={tabProgress}
        banner={
          state.forecast.overdue.hasOverduePlans ? (
            <OverduePlansBanner
              today={state.today}
              overdue={state.forecast.overdue}
              allPlannedItems={state.plannedItems}
            />
          ) : undefined
        }
      >
        <SwipeTabCarousel
          slides={slides}
          activeIndex={activeIndex}
          onChangeIndex={handleChangeIndex}
          progress={tabProgress}
          disabled={shopStartConfig.open || isSettingsOpen}
        />
      </AppShell>

      <AppSettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        today={state.today}
        recurringRules={state.recurringRules}
        transactions={state.transactions}
        baskets={state.baskets}
        plannedItems={state.plannedItems}
        csvProfiles={state.csvProfiles}
        theme={theme}
        onSetTheme={setTheme}
        reducedMotion={reducedMotion}
        onSetReducedMotion={setReducedMotion}
        pinLock={pinLock}
        hasExistingData={hasExistingData}
      />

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
