import {
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from 'react';
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  type MotionValue,
  type PanInfo,
} from 'framer-motion';
import { resolveNextSlideIndex } from './swipeCarouselMath';

export interface SwipeTabSlide {
  id: string;
  content: ReactNode;
}

export interface SwipeTabCarouselProps {
  slides: readonly SwipeTabSlide[];
  activeIndex: number;
  onChangeIndex: (nextIndex: number) => void;
  /** Optional shared progress value (0 .. slides.length - 1) synced in real time with drag & transitions. */
  progress?: MotionValue<number>;
  /** Disable drag interaction (e.g. while a modal is open). */
  disabled?: boolean;
}

const INTERACTIVE_DRAG_EXCLUSION = [
  '.recharts-wrapper',
  '[data-no-swipe="true"]',
  '[role="dialog"]',
  '[aria-modal="true"]',
  '[role="switch"]',
  'input',
  'textarea',
  'select',
  'button',
  '[contenteditable="true"]',
].join(', ');

const SNAP_SPRING = {
  type: 'spring' as const,
  stiffness: 360,
  damping: 36,
  mass: 0.85,
};

function readTouchOrMobileViewport(): boolean {
  if (
    typeof window === 'undefined' ||
    typeof window.matchMedia !== 'function'
  ) {
    return true;
  }
  return window.matchMedia('(max-width: 767px), (pointer: coarse)').matches;
}

function stopDragOnInteractiveTarget(event: PointerEvent<HTMLDivElement>) {
  const target = event.target;
  if (!(target instanceof Element)) {
    return;
  }
  if (target.closest(INTERACTIVE_DRAG_EXCLUSION)) {
    event.stopPropagation();
  }
}

/**
 * Interactive horizontal carousel for the 4 primary tabs.
 * Tracks finger movement 1:1 on touch/mobile viewports, snaps with a spring
 * based on drag offset or flick velocity, isolates each tab's vertical scroll,
 * and syncs a continuous `progress` MotionValue with BottomNav.
 */
export function SwipeTabCarousel({
  slides,
  activeIndex,
  onChangeIndex,
  progress,
  disabled = false,
}: SwipeTabCarouselProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const prefersReducedMotion = useReducedMotion();

  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' && window.innerWidth > 0
      ? window.innerWidth
      : 375,
  );
  const [isTouchOrMobile, setIsTouchOrMobile] = useState<boolean>(
    readTouchOrMobileViewport,
  );

  const x = useMotionValue(-activeIndex * viewportWidth);
  const prevWidthRef = useRef(viewportWidth);
  const hasMountedRef = useRef(false);

  // Measure carousel viewport width accurately across resizes / orientation changes
  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;

    const updateWidth = () => {
      const measured = node.clientWidth || window.innerWidth || 375;
      setViewportWidth((prev) => (prev === measured ? prev : measured));
    };

    updateWidth();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateWidth);
      observer.observe(node);
      return () => observer.disconnect();
    }

    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  // Enable drag on mobile (<768px) or coarse-pointer touch devices; disable on desktop mouse
  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      typeof window.matchMedia !== 'function'
    ) {
      return;
    }

    const mq = window.matchMedia('(max-width: 767px), (pointer: coarse)');
    const handleChange = () => setIsTouchOrMobile(mq.matches);
    handleChange();

    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handleChange);
      return () => mq.removeEventListener('change', handleChange);
    }
    return undefined;
  }, []);

  // Continuously sync shared BottomNav progress (0 .. slides.length - 1) with x
  useEffect(() => {
    if (!progress) return;
    const maxIndex = Math.max(0, slides.length - 1);

    const syncProgress = (latestX: number) => {
      if (viewportWidth <= 0) {
        progress.set(activeIndex);
        return;
      }
      const raw = -latestX / viewportWidth;
      progress.set(Math.max(0, Math.min(maxIndex, raw)));
    };

    syncProgress(x.get());
    return x.on('change', syncProgress);
  }, [x, progress, viewportWidth, slides.length, activeIndex]);

  // Animate x smoothly on tab changes; jump immediately on resize or reduced motion
  useEffect(() => {
    const targetX = -activeIndex * viewportWidth;
    const resized = prevWidthRef.current !== viewportWidth;
    prevWidthRef.current = viewportWidth;

    if (!hasMountedRef.current || resized || prefersReducedMotion) {
      hasMountedRef.current = true;
      x.set(targetX);
      return;
    }

    const controls = animate(x, targetX, SNAP_SPRING);
    return () => controls.stop();
  }, [activeIndex, viewportWidth, prefersReducedMotion, x]);

  const handleDragEnd = (
    _event: MouseEvent | TouchEvent | PointerEvent,
    info: PanInfo,
  ) => {
    const nextIndex = resolveNextSlideIndex(
      activeIndex,
      slides.length,
      info.offset.x,
      info.velocity.x,
      viewportWidth,
    );

    if (nextIndex !== activeIndex) {
      onChangeIndex(nextIndex);
      return;
    }

    const targetX = -activeIndex * viewportWidth;
    if (prefersReducedMotion) {
      x.set(targetX);
    } else {
      animate(x, targetX, SNAP_SPRING);
    }
  };

  const maxDragLeft = -(Math.max(0, slides.length - 1) * viewportWidth);
  const isDragEnabled = isTouchOrMobile && !disabled;

  return (
    <div ref={containerRef} className="h-full w-full overflow-x-hidden">
      <motion.div
        data-testid="tab-carousel-track"
        style={{ x }}
        drag={isDragEnabled ? 'x' : false}
        dragDirectionLock
        dragConstraints={{ left: maxDragLeft, right: 0 }}
        dragElastic={0.18}
        dragMomentum={false}
        onDragEnd={handleDragEnd}
        className="flex h-full w-full touch-pan-y will-change-transform"
      >
        {slides.map((slide, index) => {
          const isActive = index === activeIndex;
          return (
            <div
              key={slide.id}
              data-tab-panel={slide.id}
              aria-hidden={!isActive}
              inert={!isActive}
              onPointerDown={stopDragOnInteractiveTarget}
              className="h-full w-full shrink-0 overflow-y-auto overscroll-y-contain"
            >
              <div className="mx-auto w-full max-w-2xl px-4 pt-5 pb-8">
                {slide.content}
              </div>
            </div>
          );
        })}
      </motion.div>
    </div>
  );
}
