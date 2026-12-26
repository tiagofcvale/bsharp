import { useCallback, useEffect, useState } from 'react';
import { resetAllDatabaseData } from '@/db';
import {
  clearPinLockOnReset,
  disableBiometricUnlock,
  disablePinLock,
  enablePinLock,
  enrollBiometricUnlock,
  getBiometricMethod,
  getCooldownMsRemaining,
  isBiometricSupported,
  isPinLockEnabled,
  verifyBiometricUnlock,
  verifyPinAttempt,
  type ActiveBiometricMethod,
  type BiometricMethod,
  type BiometricResult,
  type PinVerifyResult,
} from '@/services';

export interface PinLockController {
  isEnabled: boolean;
  isLocked: boolean;
  cooldownSecondsRemaining: number;
  biometricSupported: boolean;
  biometricMethod: BiometricMethod;
  biometricEnabled: boolean;
  unlockWithPin: (pin: string) => Promise<PinVerifyResult>;
  unlockWithBiometric: () => Promise<BiometricResult>;
  enableBiometric: (method: ActiveBiometricMethod) => Promise<BiometricResult>;
  disableBiometric: () => void;
  lockNow: () => void;
  enablePin: (pin: string) => Promise<void>;
  changePin: (currentPin: string, nextPin: string) => Promise<PinVerifyResult>;
  disablePin: (currentPin: string) => Promise<PinVerifyResult>;
  resetAppAndUnlock: () => Promise<void>;
}

const hasIndexedDbSupport = () =>
  typeof globalThis !== 'undefined' && typeof globalThis.indexedDB !== 'undefined';

function readCooldownSeconds(): number {
  const ms = getCooldownMsRemaining();
  return ms > 0 ? Math.ceil(ms / 1000) : 0;
}

/**
 * Reactive controller for local PIN-Mode (US-12).
 *
 * - Starts locked on every fresh app launch / reload whenever PIN-Mode is enabled.
 * - Immediately re-locks whenever the user leaves the app (`visibilitychange` / `pagehide`).
 */
export function usePinLock(): PinLockController {
  const [isEnabled, setIsEnabled] = useState<boolean>(() => isPinLockEnabled());
  const [isLocked, setIsLocked] = useState<boolean>(() => isPinLockEnabled());
  const [cooldownSecondsRemaining, setCooldownSecondsRemaining] = useState<number>(
    () => readCooldownSeconds(),
  );
  const [biometricSupported, setBiometricSupported] = useState<boolean>(false);
  const [biometricMethod, setBiometricMethod] = useState<BiometricMethod>(() =>
    getBiometricMethod(),
  );

  useEffect(() => {
    let active = true;
    void isBiometricSupported().then((supported) => {
      if (active) setBiometricSupported(supported);
    });
    return () => {
      active = false;
    };
  }, []);

  // Re-lock immediately whenever the user leaves the app (background, tab switch, screen off)
  useEffect(() => {
    if (!isEnabled) return;

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        setIsLocked(true);
      }
    };

    const handlePageHide = () => {
      setIsLocked(true);
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [isEnabled]);

  // Live cooldown countdown ticker when brute-force lockout is active
  useEffect(() => {
    if (cooldownSecondsRemaining <= 0) return;

    const timer = window.setInterval(() => {
      const next = readCooldownSeconds();
      setCooldownSecondsRemaining(next);
    }, 500);

    return () => window.clearInterval(timer);
  }, [cooldownSecondsRemaining]);

  const unlockWithPin = useCallback(async (pin: string): Promise<PinVerifyResult> => {
    const result = await verifyPinAttempt(pin);
    if (result.ok) {
      setIsLocked(false);
      setCooldownSecondsRemaining(0);
    } else if (result.cooldownMsRemaining > 0) {
      setCooldownSecondsRemaining(Math.ceil(result.cooldownMsRemaining / 1000));
    }
    return result;
  }, []);

  const lockNow = useCallback(() => {
    if (isEnabled) {
      setIsLocked(true);
      setCooldownSecondsRemaining(readCooldownSeconds());
    }
  }, [isEnabled]);

  const enablePin = useCallback(async (pin: string): Promise<void> => {
    await enablePinLock(pin);
    setIsEnabled(true);
    setIsLocked(false);
    setCooldownSecondsRemaining(0);
  }, []);

  const changePin = useCallback(
    async (currentPin: string, nextPin: string): Promise<PinVerifyResult> => {
      const check = await verifyPinAttempt(currentPin);
      if (!check.ok) {
        if (check.cooldownMsRemaining > 0) {
          setCooldownSecondsRemaining(Math.ceil(check.cooldownMsRemaining / 1000));
        }
        return check;
      }
      await enablePinLock(nextPin);
      setIsEnabled(true);
      setCooldownSecondsRemaining(0);
      return { ok: true };
    },
    [],
  );

  const disablePin = useCallback(async (currentPin: string): Promise<PinVerifyResult> => {
    const check = await verifyPinAttempt(currentPin);
    if (!check.ok) {
      if (check.cooldownMsRemaining > 0) {
        setCooldownSecondsRemaining(Math.ceil(check.cooldownMsRemaining / 1000));
      }
      return check;
    }
    disablePinLock();
    disableBiometricUnlock();
    setIsEnabled(false);
    setBiometricMethod('none');
    setIsLocked(false);
    setCooldownSecondsRemaining(0);
    return { ok: true };
  }, []);

  const enableBiometric = useCallback(
    async (method: ActiveBiometricMethod): Promise<BiometricResult> => {
      const result = await enrollBiometricUnlock(method);
      if (result.ok) {
        setBiometricMethod(method);
      }
      return result;
    },
    [],
  );

  const disableBiometric = useCallback(() => {
    disableBiometricUnlock();
    setBiometricMethod('none');
  }, []);

  const unlockWithBiometric = useCallback(async (): Promise<BiometricResult> => {
    const result = await verifyBiometricUnlock();
    if (result.ok) {
      setIsLocked(false);
      setCooldownSecondsRemaining(0);
    }
    return result;
  }, []);

  const resetAppAndUnlock = useCallback(async (): Promise<void> => {
    if (hasIndexedDbSupport()) {
      await resetAllDatabaseData();
    }
    clearPinLockOnReset();
    disableBiometricUnlock();
    setIsEnabled(false);
    setBiometricMethod('none');
    setIsLocked(false);
    setCooldownSecondsRemaining(0);
  }, []);

  return {
    isEnabled,
    isLocked,
    cooldownSecondsRemaining,
    biometricSupported,
    biometricMethod,
    biometricEnabled: biometricMethod !== 'none',
    unlockWithPin,
    unlockWithBiometric,
    enableBiometric,
    disableBiometric,
    lockNow,
    enablePin,
    changePin,
    disablePin,
    resetAppAndUnlock,
  };
}
