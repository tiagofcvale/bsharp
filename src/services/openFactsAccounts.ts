export type OpenFactsTarget = 'food' | 'beauty' | 'products';

export interface OpenFactsAccountCredentials {
  userId: string;
  password: string;
  connectedAt: string;
}

export interface OpenFactsTargetMeta {
  id: OpenFactsTarget;
  label: string;
  shortLabel: string;
  subtitle: string;
  signupUrl: string;
}

export const OPEN_FACTS_SIGNUP_URL = 'https://world.openfoodfacts.org/cgi/user.pl';

export const OPEN_FACTS_TARGETS: readonly OpenFactsTargetMeta[] = [
  {
    id: 'food',
    label: 'Open Food Facts',
    shortLabel: 'Food',
    subtitle: 'Food & beverages',
    signupUrl: 'https://world.openfoodfacts.org/cgi/user.pl',
  },
  {
    id: 'beauty',
    label: 'Open Beauty Facts',
    shortLabel: 'Beauty',
    subtitle: 'Cosmetics & hygiene',
    signupUrl: 'https://world.openbeautyfacts.org/cgi/user.pl',
  },
  {
    id: 'products',
    label: 'Open Products Facts',
    shortLabel: 'Products',
    subtitle: 'Household & general items',
    signupUrl: 'https://world.openproductsfacts.org/cgi/user.pl',
  },
] as const;

export const OPEN_FACTS_ACCOUNTS_EVENT = 'bsharp:open-facts-accounts-changed';

const STORAGE_KEY = 'bsharp.openFactsAccounts.v1';

function getStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage
      ? window.localStorage
      : null;
  } catch {
    return null;
  }
}

function notifyChange(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(OPEN_FACTS_ACCOUNTS_EVENT));
  }
}

function parseAccountEntry(
  raw: unknown,
): OpenFactsAccountCredentials | null {
  if (!raw || typeof raw !== 'object') return null;
  const entry = raw as Partial<OpenFactsAccountCredentials>;
  if (
    typeof entry.userId === 'string' &&
    entry.userId.trim() &&
    typeof entry.password === 'string' &&
    entry.password.length > 0
  ) {
    return {
      userId: entry.userId.trim(),
      password: entry.password,
      connectedAt:
        typeof entry.connectedAt === 'string'
          ? entry.connectedAt
          : new Date().toISOString(),
    };
  }
  return null;
}

/**
 * Loads the single unified Open Facts account (which works across Open Food,
 * Open Beauty, and Open Products Facts). Seamlessly migrates legacy per-target
 * storage entries if present.
 */
export function loadOpenFactsAccount(): OpenFactsAccountCredentials | null {
  const storage = getStorage();
  if (!storage) return null;

  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;

    const direct = parseAccountEntry(parsed);
    if (direct) return direct;

    // Backwards compatibility with previous per-target map format
    for (const meta of OPEN_FACTS_TARGETS) {
      const legacy = parseAccountEntry(parsed[meta.id]);
      if (legacy) return legacy;
    }

    return null;
  } catch {
    return null;
  }
}

export function saveOpenFactsAccount(
  userId: string,
  password: string,
): OpenFactsAccountCredentials {
  const next: OpenFactsAccountCredentials = {
    userId: userId.trim(),
    password,
    connectedAt: new Date().toISOString(),
  };
  const storage = getStorage();
  if (storage) {
    storage.setItem(STORAGE_KEY, JSON.stringify(next));
  }
  notifyChange();
  return next;
}

export function removeOpenFactsAccount(): void {
  const storage = getStorage();
  if (storage) {
    storage.removeItem(STORAGE_KEY);
  }
  notifyChange();
}
