import { useRef, type TouchEvent, type TouchEventHandler } from 'react';

export interface UseSwipeNavigationOptions {
  /** Called when the user swipes right-to-left (typically next tab). */
  onSwipeLeft?: () => void;
  /** Called when the user swipes left-to-right (typically previous tab). */
  onSwipeRight?: () => void;
  /** Disable swipe recognition (e.g. when a modal overlay is open). */
  enabled?: boolean;
  /** Minimum horizontal distance in px for a deliberate swipe. Defaults to 56. */
  minDistancePx?: number;
  /** Minimum horizontal distance in px for a quick flick. Defaults to 32. */
  minFlickDistancePx?: number;
  /** Minimum horizontal velocity in px/ms for a quick flick. Defaults to 0.35. */
  minFlickVelocity?: number;
  /** Ignore touches starting within this many px of left/right viewport edges (OS back gesture). Defaults to 16. */
  edgeGuardPx?: number;
}

export interface SwipeTouchHandlers {
  onTouchStart: TouchEventHandler<HTMLElement>;
  onTouchMove: TouchEventHandler<HTMLElement>;
  onTouchEnd: TouchEventHandler<HTMLElement>;
  onTouchCancel: TouchEventHandler<HTMLElement>;
}

interface TouchSession {
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  startTime: number;
  locked: 'none' | 'horizontal' | 'vertical';
  ignored: boolean;
}

const INTERACTIVE_EXCLUSION_SELECTOR = [
  '[role="dialog"]',
  '[aria-modal="true"]',
  '[data-no-swipe="true"]',
  '.recharts-wrapper',
  'input',
  'textarea',
  'select',
  '[contenteditable="true"]',
].join(', ');

function shouldIgnoreSwipeTarget(
  target: EventTarget | null,
  boundary: EventTarget | null,
): boolean {
  if (!target || typeof Element === 'undefined') {
    return false;
  }

  const element =
    target instanceof Element
      ? target
      : target instanceof Node
        ? target.parentElement
        : null;

  if (!element) {
    return false;
  }

  if (element.closest(INTERACTIVE_EXCLUSION_SELECTOR)) {
    return true;
  }

  // Respect nested horizontally scrollable containers
  let current: Element | null = element;
  while (current && current !== boundary) {
    if (
      current instanceof HTMLElement &&
      current.scrollWidth > current.clientWidth + 1 &&
      typeof window !== 'undefined' &&
      typeof window.getComputedStyle === 'function'
    ) {
      const overflowX = window.getComputedStyle(current).overflowX;
      if (overflowX === 'auto' || overflowX === 'scroll') {
        return true;
      }
    }
    current = current.parentElement;
  }

  return false;
}

/**
 * Recognizes single-finger horizontal swipes for mobile tab/page switching
 * while preserving native vertical scrolling, pinch-zoom, interactive charts,
 * form inputs, and modal dialogs.
 */
export function useSwipeNavigation({
  onSwipeLeft,
  onSwipeRight,
  enabled = true,
  minDistancePx = 56,
  minFlickDistancePx = 32,
  minFlickVelocity = 0.35,
  edgeGuardPx = 16,
}: UseSwipeNavigationOptions): SwipeTouchHandlers {
  const sessionRef = useRef<TouchSession | null>(null);

  const onTouchStart: TouchEventHandler<HTMLElement> = (
    event: TouchEvent<HTMLElement>,
  ) => {
    if (!enabled || event.touches.length !== 1) {
      sessionRef.current = null;
      return;
    }

    const touch = event.touches[0];
    if (!touch) {
      sessionRef.current = null;
      return;
    }

    if (
      edgeGuardPx > 0 &&
      typeof window !== 'undefined' &&
      window.innerWidth > edgeGuardPx * 2 &&
      (touch.clientX < edgeGuardPx ||
        touch.clientX > window.innerWidth - edgeGuardPx)
    ) {
      sessionRef.current = null;
      return;
    }

    if (shouldIgnoreSwipeTarget(event.target, event.currentTarget)) {
      sessionRef.current = null;
      return;
    }

    sessionRef.current = {
      startX: touch.clientX,
      startY: touch.clientY,
      lastX: touch.clientX,
      lastY: touch.clientY,
      startTime: Date.now(),
      locked: 'none',
      ignored: false,
    };
  };

  const onTouchMove: TouchEventHandler<HTMLElement> = (
    event: TouchEvent<HTMLElement>,
  ) => {
    const session = sessionRef.current;
    if (!session || session.ignored) {
      return;
    }

    if (event.touches.length !== 1) {
      session.ignored = true;
      return;
    }

    const touch = event.touches[0];
    if (!touch) {
      return;
    }

    session.lastX = touch.clientX;
    session.lastY = touch.clientY;

    if (session.locked === 'none') {
      const absX = Math.abs(session.lastX - session.startX);
      const absY = Math.abs(session.lastY - session.startY);

      if (absX >= 10 || absY >= 10) {
        if (absY > absX * 0.85) {
          session.locked = 'vertical';
        } else if (absX > absY * 1.25) {
          session.locked = 'horizontal';
        }
      }
    }
  };

  const onTouchEnd: TouchEventHandler<HTMLElement> = (
    event: TouchEvent<HTMLElement>,
  ) => {
    const session = sessionRef.current;
    sessionRef.current = null;

    if (!enabled || !session || session.ignored || session.locked === 'vertical') {
      return;
    }

    const touch = event.changedTouches[0];
    const endX = touch ? touch.clientX : session.lastX;
    const endY = touch ? touch.clientY : session.lastY;

    const dx = endX - session.startX;
    const dy = endY - session.startY;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    if (absX <= absY * 1.35) {
      return;
    }

    const elapsedMs = Math.max(1, Date.now() - session.startTime);
    const velocity = absX / elapsedMs;
    const isDeliberateSwipe = absX >= minDistancePx;
    const isQuickFlick =
      absX >= minFlickDistancePx &&
      velocity >= minFlickVelocity &&
      elapsedMs <= 300;

    if (!isDeliberateSwipe && !isQuickFlick) {
      return;
    }

    if (dx < 0) {
      onSwipeLeft?.();
    } else {
      onSwipeRight?.();
    }
  };

  const onTouchCancel: TouchEventHandler<HTMLElement> = () => {
    sessionRef.current = null;
  };

  return {
    onTouchStart,
    onTouchMove,
    onTouchEnd,
    onTouchCancel,
  };
}
