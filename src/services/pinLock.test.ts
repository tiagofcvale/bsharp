import {
  clearPinLockOnReset,
  disablePinLock,
  enablePinLock,
  getCooldownMsRemaining,
  hashPin,
  isPinLockEnabled,
  isValidPinFormat,
  PIN_COOLDOWN_MS,
  PIN_STORAGE_KEY,
  readPinLockRecord,
  verifyPinAttempt,
} from '@/services/pinLock';

describe('services/pinLock (US-12 — Step 1)', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('validates 4 to 6 numeric digit PINs only', () => {
    expect(isValidPinFormat('1234')).toBe(true);
    expect(isValidPinFormat('12345')).toBe(true);
    expect(isValidPinFormat('001234')).toBe(true);

    expect(isValidPinFormat('123')).toBe(false);
    expect(isValidPinFormat('1234567')).toBe(false);
    expect(isValidPinFormat('12ab')).toBe(false);
    expect(isValidPinFormat('')).toBe(false);
  });

  it('hashes PINs with PBKDF2 + random salt and never stores plaintext in localStorage', async () => {
    const record = await enablePinLock('258099');
    expect(record.enabled).toBe(true);
    expect(isPinLockEnabled()).toBe(true);

    const rawStored = window.localStorage.getItem(PIN_STORAGE_KEY) ?? '';
    expect(rawStored).not.toContain('258099');
    expect(record.saltHex.length).toBe(32);
    expect(record.hashHex.length).toBe(64);

    // Same PIN with different random salt produces different hash
    const other = await hashPin('258099');
    expect(other.saltHex).not.toBe(record.saltHex);
    expect(other.hashHex).not.toBe(record.hashHex);

    // Correct PIN verifies cleanly
    const ok = await verifyPinAttempt('258099');
    expect(ok).toEqual({ ok: true });
  });

  it('enforces a persisted 30-second cooldown after 5 consecutive failed attempts', async () => {
    await enablePinLock('4821');
    const t0 = 1_700_000_000_000;

    for (let i = 1; i <= 4; i += 1) {
      const res = await verifyPinAttempt('9999', t0 + i * 100);
      expect(res).toMatchObject({
        ok: false,
        reason: 'wrong-pin',
        failedAttempts: i,
        remainingAttempts: 5 - i,
        cooldownMsRemaining: 0,
      });
    }

    // 5th wrong attempt triggers 30s cooldown
    const fifth = await verifyPinAttempt('9999', t0 + 500);
    expect(fifth).toMatchObject({
      ok: false,
      reason: 'cooldown',
      failedAttempts: 5,
      remainingAttempts: 0,
      cooldownMsRemaining: PIN_COOLDOWN_MS,
    });
    expect(getCooldownMsRemaining(t0 + 500)).toBe(PIN_COOLDOWN_MS);

    // Even the correct PIN is rejected during cooldown
    const duringCooldown = await verifyPinAttempt('4821', t0 + 10_500);
    expect(duringCooldown).toMatchObject({
      ok: false,
      reason: 'cooldown',
      cooldownMsRemaining: 20_000,
    });

    // After cooldown expires, correct PIN succeeds and resets failure count
    const afterCooldown = await verifyPinAttempt('4821', t0 + 500 + PIN_COOLDOWN_MS + 1);
    expect(afterCooldown).toEqual({ ok: true });
    expect(readPinLockRecord()?.failedAttempts).toBe(0);
    expect(readPinLockRecord()?.lockedUntilMs).toBeNull();
  });

  it('clears PIN-Mode cleanly on disable or Forgot-PIN app reset', async () => {
    await enablePinLock('1357');
    expect(isPinLockEnabled()).toBe(true);

    disablePinLock();
    expect(isPinLockEnabled()).toBe(false);
    expect(readPinLockRecord()).toBeNull();

    await enablePinLock('2468');
    clearPinLockOnReset();
    expect(isPinLockEnabled()).toBe(false);
  });
});
