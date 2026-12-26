/**
 * Local-first PIN-Mode cryptography and lock-state persistence (US-12).
 *
 * - Never stores plaintext PINs.
 * - Uses Web Crypto PBKDF2-HMAC-SHA256 (100,000 iterations, 16-byte random salt).
 * - Persists brute-force cooldown state in `localStorage` so page reloads cannot bypass it.
 * - Excluded from `.json` backups so restoring on another device never locks out the user.
 */

export const PIN_STORAGE_KEY = 'bsharp-pin-lock';
export const PIN_MIN_LENGTH = 4;
export const PIN_MAX_LENGTH = 6;
export const PIN_MAX_FAILED_ATTEMPTS = 5;
export const PIN_COOLDOWN_MS = 30_000;
const PBKDF2_ITERATIONS = 100_000;
const DERIVED_KEY_BITS = 256;

const PIN_FORMAT_REGEX = /^\d{4,6}$/;

export interface PinLockRecord {
  version: 1;
  enabled: boolean;
  saltHex: string;
  hashHex: string;
  failedAttempts: number;
  lockedUntilMs: number | null;
  updatedAt: string;
}

export type PinVerifyResult =
  | { ok: true }
  | {
      ok: false;
      reason: 'not-enabled' | 'invalid-format' | 'wrong-pin' | 'cooldown';
      failedAttempts: number;
      remainingAttempts: number;
      cooldownMsRemaining: number;
    };

function getDefaultStorage(): Storage | null {
  if (typeof window === 'undefined' || !window.localStorage) {
    return null;
  }
  return window.localStorage;
}

export function isValidPinFormat(pin: string): boolean {
  return PIN_FORMAT_REGEX.test(pin);
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  const len = Math.floor(hex.length / 2);
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function generateSaltHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Derives a salted PBKDF2-SHA256 digest of a 4–6 digit PIN using Web Crypto.
 */
export async function hashPin(
  pin: string,
  saltHex: string = generateSaltHex(16),
): Promise<{ saltHex: string; hashHex: string }> {
  if (!isValidPinFormat(pin)) {
    throw new RangeError('PIN must be 4 to 6 numeric digits.');
  }

  const encoder = new TextEncoder();
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(pin),
    'PBKDF2',
    false,
    ['deriveBits'],
  );

  const saltBytes = hexToBytes(saltHex);
  const derivedBuffer = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: saltBytes.buffer as ArrayBuffer,
      iterations: PBKDF2_ITERATIONS,
    },
    keyMaterial,
    DERIVED_KEY_BITS,
  );

  return {
    saltHex,
    hashHex: bytesToHex(new Uint8Array(derivedBuffer)),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function readPinLockRecord(
  storage: Storage | null = getDefaultStorage(),
): PinLockRecord | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(PIN_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return null;
    if (
      parsed.version !== 1 ||
      typeof parsed.enabled !== 'boolean' ||
      typeof parsed.saltHex !== 'string' ||
      typeof parsed.hashHex !== 'string' ||
      typeof parsed.failedAttempts !== 'number' ||
      (parsed.lockedUntilMs !== null && typeof parsed.lockedUntilMs !== 'number') ||
      typeof parsed.updatedAt !== 'string'
    ) {
      return null;
    }
    return {
      version: 1,
      enabled: parsed.enabled,
      saltHex: parsed.saltHex,
      hashHex: parsed.hashHex,
      failedAttempts: parsed.failedAttempts,
      lockedUntilMs: parsed.lockedUntilMs,
      updatedAt: parsed.updatedAt,
    };
  } catch {
    return null;
  }
}

function writePinLockRecord(
  record: PinLockRecord,
  storage: Storage | null = getDefaultStorage(),
): void {
  if (!storage) return;
  storage.setItem(PIN_STORAGE_KEY, JSON.stringify(record));
}

export function isPinLockEnabled(
  storage: Storage | null = getDefaultStorage(),
): boolean {
  const record = readPinLockRecord(storage);
  return Boolean(record?.enabled && record.saltHex && record.hashHex);
}

export function getCooldownMsRemaining(
  nowMs: number = Date.now(),
  storage: Storage | null = getDefaultStorage(),
): number {
  const record = readPinLockRecord(storage);
  if (!record?.lockedUntilMs) return 0;
  return Math.max(0, record.lockedUntilMs - nowMs);
}

export async function enablePinLock(
  pin: string,
  storage: Storage | null = getDefaultStorage(),
): Promise<PinLockRecord> {
  const { saltHex, hashHex } = await hashPin(pin);
  const record: PinLockRecord = {
    version: 1,
    enabled: true,
    saltHex,
    hashHex,
    failedAttempts: 0,
    lockedUntilMs: null,
    updatedAt: new Date().toISOString(),
  };
  writePinLockRecord(record, storage);
  return record;
}

export function disablePinLock(
  storage: Storage | null = getDefaultStorage(),
): void {
  if (!storage) return;
  storage.removeItem(PIN_STORAGE_KEY);
}

export function clearPinLockOnReset(
  storage: Storage | null = getDefaultStorage(),
): void {
  disablePinLock(storage);
}

/**
 * Verifies a user-entered PIN against the stored PBKDF2 hash,
 * enforcing the 5-attempt / 30-second cooldown persisted in `localStorage`.
 */
export async function verifyPinAttempt(
  pin: string,
  nowMs: number = Date.now(),
  storage: Storage | null = getDefaultStorage(),
): Promise<PinVerifyResult> {
  const record = readPinLockRecord(storage);
  if (!record || !record.enabled) {
    return {
      ok: false,
      reason: 'not-enabled',
      failedAttempts: 0,
      remainingAttempts: PIN_MAX_FAILED_ATTEMPTS,
      cooldownMsRemaining: 0,
    };
  }

  if (record.lockedUntilMs !== null && record.lockedUntilMs > nowMs) {
    return {
      ok: false,
      reason: 'cooldown',
      failedAttempts: record.failedAttempts,
      remainingAttempts: 0,
      cooldownMsRemaining: record.lockedUntilMs - nowMs,
    };
  }

  if (!isValidPinFormat(pin)) {
    return {
      ok: false,
      reason: 'invalid-format',
      failedAttempts: record.failedAttempts,
      remainingAttempts: Math.max(0, PIN_MAX_FAILED_ATTEMPTS - record.failedAttempts),
      cooldownMsRemaining: 0,
    };
  }

  const { hashHex } = await hashPin(pin, record.saltHex);
  if (constantTimeEqual(hashHex, record.hashHex)) {
    writePinLockRecord(
      {
        ...record,
        failedAttempts: 0,
        lockedUntilMs: null,
        updatedAt: new Date(nowMs).toISOString(),
      },
      storage,
    );
    return { ok: true };
  }

  // If a prior cooldown has expired, start counting fresh from 1
  const baseFailures =
    record.lockedUntilMs !== null && record.lockedUntilMs <= nowMs
      ? 0
      : record.failedAttempts;
  const nextFailures = baseFailures + 1;
  const triggeredCooldown = nextFailures >= PIN_MAX_FAILED_ATTEMPTS;
  const lockedUntilMs = triggeredCooldown ? nowMs + PIN_COOLDOWN_MS : null;

  writePinLockRecord(
    {
      ...record,
      failedAttempts: nextFailures,
      lockedUntilMs,
      updatedAt: new Date(nowMs).toISOString(),
    },
    storage,
  );

  return {
    ok: false,
    reason: triggeredCooldown ? 'cooldown' : 'wrong-pin',
    failedAttempts: nextFailures,
    remainingAttempts: Math.max(0, PIN_MAX_FAILED_ATTEMPTS - nextFailures),
    cooldownMsRemaining: triggeredCooldown ? PIN_COOLDOWN_MS : 0,
  };
}
