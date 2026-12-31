/**
 * Local-first Device Biometric Unlock (Fingerprint / Face ID) via WebAuthn Platform Authenticator.
 *
 * Uses the OS's built-in biometric sensor (`authenticatorAttachment: 'platform'`,
 * `userVerification: 'required'`) with zero external servers. Always paired with
 * PIN-Mode as the fallback unlock method.
 */

export const BIOMETRIC_STORAGE_KEY = 'bsharp-biometric-lock';

export type BiometricMethod = 'none' | 'fingerprint' | 'face';
export type ActiveBiometricMethod = Exclude<BiometricMethod, 'none'>;

export interface BiometricLockRecord {
  version: 1;
  enabled: boolean;
  method: ActiveBiometricMethod;
  credentialId: string; // base64url encoded credential ID
  enrolledAt: string;
}

export type BiometricResult =
  | { ok: true }
  | { ok: false; cancelled?: boolean; error?: string };

function getDefaultStorage(): Storage | null {
  if (typeof window === 'undefined' || !window.localStorage) {
    return null;
  }
  return window.localStorage;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(base64url: string): Uint8Array {
  const padded = base64url
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(base64url.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function randomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  globalThis.crypto.getRandomValues(out);
  return out;
}

export async function isBiometricSupported(): Promise<boolean> {
  if (
    typeof window === 'undefined' ||
    typeof navigator === 'undefined' ||
    !navigator.credentials ||
    typeof PublicKeyCredential === 'undefined' ||
    typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== 'function'
  ) {
    return false;
  }

  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export function readBiometricRecord(
  storage: Storage | null = getDefaultStorage(),
): BiometricLockRecord | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(BIOMETRIC_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BiometricLockRecord>;
    if (
      parsed.version !== 1 ||
      typeof parsed.enabled !== 'boolean' ||
      typeof parsed.credentialId !== 'string' ||
      !parsed.credentialId
    ) {
      return null;
    }
    const method: ActiveBiometricMethod =
      parsed.method === 'face' ? 'face' : 'fingerprint';
    return {
      version: 1,
      enabled: parsed.enabled,
      method,
      credentialId: parsed.credentialId,
      enrolledAt: typeof parsed.enrolledAt === 'string' ? parsed.enrolledAt : '',
    };
  } catch {
    return null;
  }
}

export function getBiometricMethod(
  storage: Storage | null = getDefaultStorage(),
): BiometricMethod {
  const record = readBiometricRecord(storage);
  if (!record?.enabled || !record.credentialId) {
    return 'none';
  }
  return record.method;
}

export function isBiometricEnabled(
  storage: Storage | null = getDefaultStorage(),
): boolean {
  return getBiometricMethod(storage) !== 'none';
}

export function disableBiometricUnlock(
  storage: Storage | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.removeItem(BIOMETRIC_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors and attempt explicit disabled overwrite below
  }
  try {
    if (storage.getItem(BIOMETRIC_STORAGE_KEY) !== null) {
      storage.setItem(
        BIOMETRIC_STORAGE_KEY,
        JSON.stringify({
          version: 1,
          enabled: false,
          method: 'fingerprint',
          credentialId: '',
          enrolledAt: '',
        }),
      );
    }
  } catch {
    // Ignore storage quota / private mode restrictions
  }
}

/**
 * Enrolls the device's platform biometric authenticator for the chosen method
 * (`'fingerprint'` or `'face'`, mutually exclusive) and persists only the local
 * credential ID and method in `localStorage`.
 */
export async function enrollBiometricUnlock(
  method: ActiveBiometricMethod = 'fingerprint',
  storage: Storage | null = getDefaultStorage(),
): Promise<BiometricResult> {
  const supported = await isBiometricSupported();
  if (!supported) {
    return {
      ok: false,
      error: 'Biometric unlock is not available on this device or browser.',
    };
  }

  try {
    const challenge = randomBytes(32);
    const userId = randomBytes(16);
    const rpId = window.location.hostname || 'localhost';

    const created = (await navigator.credentials.create({
      publicKey: {
        challenge: challenge.buffer as ArrayBuffer,
        rp: {
          name: 'B# (BSharp)',
          id: rpId,
        },
        user: {
          id: userId.buffer as ArrayBuffer,
          name: 'bsharp-local-user',
          displayName: 'B# Local User',
        },
        pubKeyCredParams: [
          { alg: -7, type: 'public-key' }, // ES256
          { alg: -257, type: 'public-key' }, // RS256
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 60_000,
        attestation: 'none',
      },
    })) as PublicKeyCredential | null;

    if (!created || !created.rawId) {
      return { ok: false, cancelled: true };
    }

    const credentialId = bytesToBase64Url(new Uint8Array(created.rawId));
    const record: BiometricLockRecord = {
      version: 1,
      enabled: true,
      method,
      credentialId,
      enrolledAt: new Date().toISOString(),
    };
    storage?.setItem(BIOMETRIC_STORAGE_KEY, JSON.stringify(record));
    return { ok: true };
  } catch (err) {
    if (
      err instanceof DOMException &&
      (err.name === 'NotAllowedError' || err.name === 'AbortError')
    ) {
      return { ok: false, cancelled: true };
    }
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Could not enable fingerprint unlock.',
    };
  }
}

/**
 * Prompts the device's default fingerprint / biometric sensor and verifies the
 * returned assertion's credential ID and User Verified (`UV`) flag.
 */
export async function verifyBiometricUnlock(
  storage: Storage | null = getDefaultStorage(),
): Promise<BiometricResult> {
  const record = readBiometricRecord(storage);
  if (!record || !record.enabled) {
    return { ok: false, error: 'Biometric unlock is not enabled.' };
  }

  const supported = await isBiometricSupported();
  if (!supported) {
    return {
      ok: false,
      error: 'Biometric unlock is unavailable on this browser.',
    };
  }

  try {
    const challenge = randomBytes(32);
    const credIdBytes = base64UrlToBytes(record.credentialId);
    const rpId = window.location.hostname || 'localhost';

    const assertion = (await navigator.credentials.get({
      publicKey: {
        challenge: challenge.buffer as ArrayBuffer,
        rpId,
        allowCredentials: [
          {
            type: 'public-key',
            id: credIdBytes.buffer as ArrayBuffer,
            transports: ['internal'],
          },
        ],
        userVerification: 'required',
        timeout: 60_000,
      },
    })) as PublicKeyCredential | null;

    if (!assertion || !assertion.rawId) {
      return { ok: false, cancelled: true };
    }

    const returnedId = bytesToBase64Url(new Uint8Array(assertion.rawId));
    if (returnedId !== record.credentialId) {
      return { ok: false, error: 'Biometric credential mismatch.' };
    }

    // Verify the WebAuthn User Verified (UV) flag bit (0x04) in authenticatorData[32]
    const response = assertion.response as AuthenticatorAssertionResponse | undefined;
    if (response?.authenticatorData) {
      const authData = new Uint8Array(response.authenticatorData);
      if (authData.length >= 33) {
        const flags = authData[32];
        const isUserVerified = (flags & 0x04) !== 0;
        if (!isUserVerified) {
          return { ok: false, error: 'Biometric user verification was not confirmed.' };
        }
      }
    }

    return { ok: true };
  } catch (err) {
    if (
      err instanceof DOMException &&
      (err.name === 'NotAllowedError' || err.name === 'AbortError')
    ) {
      return { ok: false, cancelled: true };
    }
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Fingerprint verification failed. Use your PIN instead.',
    };
  }
}
