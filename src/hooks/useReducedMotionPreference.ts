import { useCallback, useEffect, useState } from 'react';

const REDUCED_MOTION_STORAGE_KEY = 'bsharp-reduced-motion';

function readSystemPrefersReducedMotion(): boolean {
  if (
    typeof window === 'undefined' ||
    typeof window.matchMedia !== 'function'
  ) {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function readInitialReducedMotion(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    const saved = window.localStorage.getItem(REDUCED_MOTION_STORAGE_KEY);
    if (saved === 'true') return true;
    if (saved === 'false') return false;
  } catch {
    // Ignore storage quota / private mode restrictions
  }
  return readSystemPrefersReducedMotion();
}

/**
 * Manages user-configurable reduced motion preference, defaulting to the
 * OS `prefers-reduced-motion` media query and syncing `data-reduced-motion`
 * on `<html>` for CSS animations and Framer Motion's `MotionConfig`.
 */
export function useReducedMotionPreference() {
  const [reducedMotion, setReducedMotionState] = useState<boolean>(
    readInitialReducedMotion,
  );

  useEffect(() => {
    const root = document.documentElement;
    if (reducedMotion) {
      root.dataset.reducedMotion = 'true';
    } else {
      delete root.dataset.reducedMotion;
    }

    try {
      window.localStorage.setItem(
        REDUCED_MOTION_STORAGE_KEY,
        String(reducedMotion),
      );
    } catch {
      // Ignore storage quota / private mode restrictions
    }
  }, [reducedMotion]);

  const setReducedMotion = useCallback((next: boolean) => {
    setReducedMotionState(next);
  }, []);

  const toggleReducedMotion = useCallback(() => {
    setReducedMotionState((prev) => !prev);
  }, []);

  return { reducedMotion, setReducedMotion, toggleReducedMotion };
}
