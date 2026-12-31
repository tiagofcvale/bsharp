import { useEffect, useRef } from 'react';

type BackHandler = () => void;

interface BackHandlerEntry {
  id: number;
  handler: () => void;
}

const GUARD_STATE = { bsharpGuard: true } as const;

let nextHandlerId = 1;
const handlerStack: BackHandlerEntry[] = [];

function hasGuardState(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      Boolean(
        window.history.state &&
          typeof window.history.state === 'object' &&
          (window.history.state as { bsharpGuard?: unknown }).bsharpGuard === true,
      )
    );
  } catch {
    return false;
  }
}

function pushGuardState(): void {
  try {
    if (typeof window !== 'undefined' && typeof window.history?.pushState === 'function') {
      window.history.pushState(GUARD_STATE, '');
    }
  } catch {
    // Ignore history API restrictions in exotic embedded webviews
  }
}

/**
 * Registers a modal/overlay close callback on the LIFO mobile back-button stack
 * while `isOpen` is true. Pressing Android's hardware/gesture Back button closes
 * the top-most open overlay first.
 */
export function useBackHandler(isOpen: boolean, onBack: BackHandler): void {
  const onBackRef = useRef(onBack);

  useEffect(() => {
    onBackRef.current = onBack;
  }, [onBack]);

  useEffect(() => {
    if (!isOpen) return;

    const id = nextHandlerId++;
    handlerStack.push({
      id,
      handler: () => onBackRef.current(),
    });

    return () => {
      const idx = handlerStack.findIndex((entry) => entry.id === id);
      if (idx !== -1) {
        handlerStack.splice(idx, 1);
      }
    };
  }, [isOpen]);
}

/**
 * Prevents Android Chrome / standalone PWA WebAPKs from popping off the root
 * history entry into a black/blank compositor surface when the user taps the
 * phone's Back button.
 *
 * Resolution order on Back press:
 * 1. Close the top-most registered modal / overlay (`useBackHandler`).
 * 2. Run `onFallbackBack` (e.g., minimize Shop Mode or return to Forecast tab).
 * 3. Stay safely on the root screen by re-arming the sentinel history entry.
 */
export function useAppBackGuard(onFallbackBack: BackHandler): void {
  const fallbackRef = useRef(onFallbackBack);

  useEffect(() => {
    fallbackRef.current = onFallbackBack;
  }, [onFallbackBack]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (!hasGuardState()) {
      pushGuardState();
    }

    const handlePopState = () => {
      // Immediately re-arm the sentinel entry so the PWA never exits into a black screen
      pushGuardState();

      const top = handlerStack[handlerStack.length - 1];
      if (top) {
        top.handler();
        return;
      }

      fallbackRef.current();
    };

    const handlePageShow = () => {
      if (!hasGuardState()) {
        pushGuardState();
      }
    };

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('pageshow', handlePageShow);

    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, []);
}
