import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  type MotionValue,
} from 'framer-motion';
import { Moon, Settings, ShoppingCart, Sun } from 'lucide-react';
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
  onOpenSettings?: () => void;
  shopSession: ShopSession;
  onOpenShopMode?: () => void;
  hasOverduePlans?: boolean;
  tabProgress?: MotionValue<number>;
  banner?: ReactNode;
  children: ReactNode;
}

const TAB_TITLES: Record<AppTabId, string> = {
  forecast: 'Forecast',
  simulator: 'Simulator',
  catalog: 'Catalog',
  settings: 'Recurring',
};

interface FlyingBee {
  id: number;
  dx: number;
  dy: number;
  rotate: number;
  delay: number;
}

const BEE_TRAJECTORIES: ReadonlyArray<Omit<FlyingBee, 'id'>> = [
  { dx: -16, dy: -26, rotate: -18, delay: 0 },
  { dx: 14, dy: -30, rotate: 16, delay: 0.04 },
  { dx: 26, dy: -18, rotate: 24, delay: 0.08 },
];

function MiniBeeSvg() {
  return (
    <svg
      viewBox="0 0 24 20"
      fill="none"
      aria-hidden="true"
      className="h-3.5 w-3.5 text-[var(--text-primary)]"
    >
      <ellipse
        cx="9"
        cy="6"
        rx="3.4"
        ry="2"
        transform="rotate(-22 9 6)"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <ellipse
        cx="14.5"
        cy="6"
        rx="3"
        ry="1.8"
        transform="rotate(22 14.5 6)"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <rect
        x="6"
        y="9"
        width="12"
        height="7.5"
        rx="3.75"
        fill="var(--bg-primary)"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <line x1="10" y1="9.4" x2="10" y2="16.1" stroke="#F59E0B" strokeWidth="1.6" />
      <line x1="13.5" y1="9.4" x2="13.5" y2="16.1" stroke="#F59E0B" strokeWidth="1.6" />
    </svg>
  );
}

export function AppShell({
  activeTab,
  onSelectTab,
  theme,
  onToggleTheme,
  onOpenSettings,
  shopSession,
  onOpenShopMode,
  hasOverduePlans = false,
  tabProgress,
  banner,
  children,
}: AppShellProps) {
  const prefersReducedMotion = useReducedMotion();
  const [logoRotation, setLogoRotation] = useState(0);
  const [flyingBees, setFlyingBees] = useState<FlyingBee[]>([]);
  const nextBeeIdRef = useRef(1);
  const cleanupTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    const timers = cleanupTimersRef.current;
    return () => {
      for (const timer of timers) {
        clearTimeout(timer);
      }
    };
  }, []);

  const handleLogoClick = () => {
    onSelectTab('forecast');
    const forecastPane = document.querySelector<HTMLElement>(
      '[data-tab-panel="forecast"]',
    );
    if (forecastPane && typeof forecastPane.scrollTo === 'function') {
      forecastPane.scrollTo({
        top: 0,
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
      });
    } else if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
    }

    if (prefersReducedMotion) {
      return;
    }

    setLogoRotation((prev) => prev + 60);

    const batchId = nextBeeIdRef.current;
    nextBeeIdRef.current += BEE_TRAJECTORIES.length;
    const spawned: FlyingBee[] = BEE_TRAJECTORIES.map((traj, idx) => ({
      id: batchId + idx,
      ...traj,
    }));

    setFlyingBees((prev) => [...prev, ...spawned]);

    const spawnedIds = new Set(spawned.map((b) => b.id));
    const timer = setTimeout(() => {
      setFlyingBees((prev) => prev.filter((b) => !spawnedIds.has(b.id)));
    }, 660);
    cleanupTimersRef.current.push(timer);
  };

  const isShopActive = shopSession.status === 'active';
  const liveCartTotal = isShopActive
    ? calculateShopCartTotalCents(shopSession.items)
    : 0;

  return (
    <div className="flex h-svh flex-col overflow-hidden bg-[#FFFDF2] text-[var(--text-primary)] dark:bg-[#121212]">
      {/* Clean Top Header */}
      <header className="relative z-30 shrink-0 border-b border-amber-200/50 bg-[#FFFDF2]/98 dark:border-neutral-800/60 dark:bg-[#121212]/98">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            {/* Interactive B# Logo with 60° rotation + flying bees Easter egg */}
            <button
              type="button"
              onClick={handleLogoClick}
              aria-label="B# — Forecast"
              className="relative flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-honey)]/50"
            >
              <motion.span
                animate={{ rotate: logoRotation }}
                transition={
                  prefersReducedMotion
                    ? { duration: 0 }
                    : { type: 'spring', stiffness: 320, damping: 24 }
                }
                className="inline-flex"
              >
                <BSharpLogo className="h-9 w-9" />
              </motion.span>

              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 overflow-visible"
              >
                <AnimatePresence>
                  {flyingBees.map((bee) => (
                    <motion.span
                      key={bee.id}
                      initial={{ opacity: 0, x: 0, y: 0, scale: 0.65, rotate: 0 }}
                      animate={{
                        opacity: [0, 1, 1, 0],
                        x: bee.dx,
                        y: bee.dy,
                        scale: [0.65, 1, 0.9],
                        rotate: bee.rotate,
                      }}
                      exit={{ opacity: 0 }}
                      transition={{
                        duration: 0.58,
                        delay: bee.delay,
                        ease: 'easeOut',
                      }}
                      className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2"
                    >
                      <MiniBeeSvg />
                    </motion.span>
                  ))}
                </AnimatePresence>
              </span>
            </button>

            <h1 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
              {TAB_TITLES[activeTab]}
            </h1>
          </div>

          <div className="flex items-center gap-1">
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

            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                aria-label="Settings"
                title="Settings"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[var(--text-muted)] transition hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
              >
                <Settings className="h-4.5 w-4.5" aria-hidden="true" />
              </button>
            )}
          </div>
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

      {banner && (
        <div className="mx-auto w-full max-w-2xl shrink-0 px-4 pt-3">
          {banner}
        </div>
      )}

      {/* Main Content Container (Independent-scroll horizontal carousel host) */}
      <main className="relative min-h-0 flex-1 overflow-hidden">
        {children}
      </main>

      {/* Mobile 4-Tab Bottom Navigation */}
      <BottomNav
        activeTab={activeTab}
        onSelectTab={onSelectTab}
        hasSimulatorAttention={isShopActive || hasOverduePlans}
        progress={tabProgress}
      />
    </div>
  );
}
