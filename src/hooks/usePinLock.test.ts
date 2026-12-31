import { act, renderHook } from '@testing-library/react';
import { usePinLock } from '@/hooks/usePinLock';
import { BIOMETRIC_STORAGE_KEY } from '@/services/biometricLock';
import { enablePinLock } from '@/services/pinLock';

describe('hooks/usePinLock (US-12 — Step 2)', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('starts unlocked when PIN-Mode is disabled, enables PIN, and locks on visibilitychange hidden', async () => {
    const { result } = renderHook(() => usePinLock());

    expect(result.current.isEnabled).toBe(false);
    expect(result.current.isLocked).toBe(false);

    await act(async () => {
      await result.current.enablePin('4821');
    });

    expect(result.current.isEnabled).toBe(true);
    expect(result.current.isLocked).toBe(false);

    // Leaving the app (visibilityState -> hidden) immediately re-locks
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'hidden',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(result.current.isLocked).toBe(true);

    // Entering the right PIN unlocks
    await act(async () => {
      const res = await result.current.unlockWithPin('4821');
      expect(res).toEqual({ ok: true });
    });

    expect(result.current.isLocked).toBe(false);
  });

  it('starts locked on fresh mount when PIN-Mode is already enabled, and supports change/disable', async () => {
    await enablePinLock('123456');

    const { result } = renderHook(() => usePinLock());
    expect(result.current.isEnabled).toBe(true);
    expect(result.current.isLocked).toBe(true);

    // Wrong PIN keeps app locked
    await act(async () => {
      const wrong = await result.current.unlockWithPin('0000');
      expect(wrong.ok).toBe(false);
    });
    expect(result.current.isLocked).toBe(true);

    // Correct PIN unlocks
    await act(async () => {
      const ok = await result.current.unlockWithPin('123456');
      expect(ok).toEqual({ ok: true });
    });
    expect(result.current.isLocked).toBe(false);

    // Change PIN
    await act(async () => {
      const changed = await result.current.changePin('123456', '9876');
      expect(changed).toEqual({ ok: true });
    });

    // Lock now & unlock with new PIN
    act(() => {
      result.current.lockNow();
    });
    expect(result.current.isLocked).toBe(true);

    await act(async () => {
      const okNew = await result.current.unlockWithPin('9876');
      expect(okNew).toEqual({ ok: true });
    });
    expect(result.current.isLocked).toBe(false);

    // Disable PIN
    await act(async () => {
      const disabled = await result.current.disablePin('9876');
      expect(disabled).toEqual({ ok: true });
    });
    expect(result.current.isEnabled).toBe(false);
    expect(result.current.isLocked).toBe(false);
  });

  it('persists disabling biometric unlock across lock/re-entry and discards in-flight enrollments', async () => {
    const originalCredentials = navigator.credentials;
    const originalPKC = globalThis.PublicKeyCredential;

    let resolveCreate!: (value: unknown) => void;
    const createMock = vi.fn().mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve;
        }),
    );

    Object.defineProperty(globalThis, 'PublicKeyCredential', {
      configurable: true,
      value: {
        isUserVerifyingPlatformAuthenticatorAvailable: vi.fn().mockResolvedValue(true),
      },
    });
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: {
        create: createMock,
        get: vi.fn(),
      },
    });

    try {
      await enablePinLock('4821');
      const { result, unmount } = renderHook(() => usePinLock());

      // Start an enrollment, let it reach navigator.credentials.create, then disable before OS prompt resolves
      let enrollPromise!: Promise<{ ok: boolean; cancelled?: boolean }>;
      act(() => {
        enrollPromise = result.current.enableBiometric('fingerprint');
      });

      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      act(() => {
        result.current.disableBiometric();
      });

      await act(async () => {
        resolveCreate({ rawId: new Uint8Array([1, 2, 3, 4]).buffer });
        const enrollRes = await enrollPromise;
        expect(enrollRes).toEqual({ ok: false, cancelled: true });
      });

      expect(result.current.biometricMethod).toBe('none');
      expect(result.current.biometricEnabled).toBe(false);
      expect(window.localStorage.getItem(BIOMETRIC_STORAGE_KEY)).toBeNull();

      // Re-mounting after leaving & returning keeps biometrics disabled
      unmount();
      const { result: remounted } = renderHook(() => usePinLock());
      expect(remounted.current.biometricMethod).toBe('none');
      expect(remounted.current.biometricEnabled).toBe(false);
    } finally {
      Object.defineProperty(navigator, 'credentials', {
        configurable: true,
        value: originalCredentials,
      });
      Object.defineProperty(globalThis, 'PublicKeyCredential', {
        configurable: true,
        value: originalPKC,
      });
    }
  });
});
