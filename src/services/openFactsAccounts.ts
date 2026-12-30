export type OpenFactsTarget = 'food' | 'beauty' | 'products';

export interface OpenFactsAccountCredentials {
  userId: string;
  password: string;
  connectedAt: string;
}

export type OpenFactsAccountsMap = Partial<
  Record<OpenFactsTarget, OpenFactsAccountCredentials>
>;

export interface OpenFactsTargetMeta {
  id: OpenFactsTarget;
  label: string;
  shortLabel: string;
  subtitle: string;
  signupUrl: string;
}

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

export function loadOpenFactsAccounts(): OpenFactsAccountsMap {
  const storage = getStorage();
  if (!storage) return {};

  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const result: OpenFactsAccountsMap = {};

    for (const meta of OPEN_FACTS_TARGETS) {
      const entry = parsed[meta.id] as Partial<OpenFactsAccountCredentials> | undefined;
      if (
        entry &&
        typeof entry.userId === 'string' &&
        entry.userId.trim() &&
        typeof entry.password === 'string' &&
        entry.password.length > 0
      ) {
        result[meta.id] = {
          userId: entry.userId.trim(),
          password: entry.password,
          connectedAt:
            typeof entry.connectedAt === 'string'
              ? entry.connectedAt
              : new Date().toISOString(),
        };
      }
    }

    return result;
  } catch {
    return {};
  }
}

export function saveOpenFactsAccount(
  target: OpenFactsTarget,
  userId: string,
  password: string,
): OpenFactsAccountsMap {
  const current = loadOpenFactsAccounts();
  const next: OpenFactsAccountsMap = {
    ...current,
    [target]: {
      userId: userId.trim(),
      password,
      connectedAt: new Date().toISOString(),
    },
  };
  const storage = getStorage();
  if (storage) {
    storage.setItem(STORAGE_KEY, JSON.stringify(next));
  }
  notifyChange();
  return next;
}

export function removeOpenFactsAccount(
  target: OpenFactsTarget,
): OpenFactsAccountsMap {
  const current = loadOpenFactsAccounts();
  const next: OpenFactsAccountsMap = { ...current };
  delete next[target];
  const storage = getStorage();
  if (storage) {
    storage.setItem(STORAGE_KEY, JSON.stringify(next));
  }
  notifyChange();
  return next;
}

export function getConnectedOpenFactsTargets(
  accounts: OpenFactsAccountsMap = loadOpenFactsAccounts(),
): OpenFactsTargetMeta[] {
  return OPEN_FACTS_TARGETS.filter((meta) => Boolean(accounts[meta.id]));
}
