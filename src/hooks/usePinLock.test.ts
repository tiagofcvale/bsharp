import { act, renderHook } from '@testing-library/react';
import { usePinLock } from '@/hooks/usePinLock';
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
});
