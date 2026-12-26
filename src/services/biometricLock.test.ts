import {
  BIOMETRIC_STORAGE_KEY,
  disableBiometricUnlock,
  enrollBiometricUnlock,
  getBiometricMethod,
  isBiometricEnabled,
  isBiometricSupported,
  verifyBiometricUnlock,
} from '@/services/biometricLock';

describe('services/biometricLock (WebAuthn Platform Fingerprint)', () => {
  const originalCredentials = navigator.credentials;
  const originalPKC = globalThis.PublicKeyCredential;

  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: originalCredentials,
    });
    Object.defineProperty(globalThis, 'PublicKeyCredential', {
      configurable: true,
      value: originalPKC,
    });
  });

  it('enrolls platform fingerprint credential and verifies assertion with UV bit set', async () => {
    const rawId = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]).buffer;
    const authData = new Uint8Array(37);
    authData[32] = 0x05; // UP (0x01) + UV (0x04)

    Object.defineProperty(globalThis, 'PublicKeyCredential', {
      configurable: true,
      value: {
        isUserVerifyingPlatformAuthenticatorAvailable: vi.fn().mockResolvedValue(true),
      },
    });
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: {
        create: vi.fn().mockResolvedValue({ rawId }),
        get: vi.fn().mockResolvedValue({
          rawId,
          response: { authenticatorData: authData.buffer },
        }),
      },
    });

    await expect(isBiometricSupported()).resolves.toBe(true);
    await expect(enrollBiometricUnlock('fingerprint')).resolves.toEqual({ ok: true });
    expect(isBiometricEnabled()).toBe(true);
    expect(getBiometricMethod()).toBe('fingerprint');
    expect(window.localStorage.getItem(BIOMETRIC_STORAGE_KEY)).toBeTruthy();

    await expect(verifyBiometricUnlock()).resolves.toEqual({ ok: true });

    // Switching to Face replaces Fingerprint (mutually exclusive)
    await expect(enrollBiometricUnlock('face')).resolves.toEqual({ ok: true });
    expect(getBiometricMethod()).toBe('face');

    disableBiometricUnlock();
    expect(isBiometricEnabled()).toBe(false);
    expect(getBiometricMethod()).toBe('none');
  });

  it('rejects assertion if User Verified (UV) flag bit is not set', async () => {
    const rawId = new Uint8Array([9, 8, 7, 6]).buffer;
    const authDataNoUv = new Uint8Array(37);
    authDataNoUv[32] = 0x01; // UP only, NO UV bit

    Object.defineProperty(globalThis, 'PublicKeyCredential', {
      configurable: true,
      value: {
        isUserVerifyingPlatformAuthenticatorAvailable: vi.fn().mockResolvedValue(true),
      },
    });
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: {
        create: vi.fn().mockResolvedValue({ rawId }),
        get: vi.fn().mockResolvedValue({
          rawId,
          response: { authenticatorData: authDataNoUv.buffer },
        }),
      },
    });

    await enrollBiometricUnlock();
    const res = await verifyBiometricUnlock();
    expect(res.ok).toBe(false);
  });
});
