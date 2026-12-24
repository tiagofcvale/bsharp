export type StoragePersistenceStatus = 'persisted' | 'not-persisted' | 'unsupported';

/**
 * Requests durable on-device IndexedDB storage (`navigator.storage.persist()`)
 * to guard against automatic browser storage eviction on mobile (ADR-04, US-09).
 */
export async function requestPersistentStorage(): Promise<StoragePersistenceStatus> {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return 'unsupported';
  }

  try {
    if (typeof navigator.storage.persisted === 'function') {
      const alreadyPersisted = await navigator.storage.persisted();
      if (alreadyPersisted) {
        return 'persisted';
      }
    }

    if (typeof navigator.storage.persist === 'function') {
      const granted = await navigator.storage.persist();
      return granted ? 'persisted' : 'not-persisted';
    }

    return 'unsupported';
  } catch {
    return 'not-persisted';
  }
}

export async function checkPersistentStorageStatus(): Promise<StoragePersistenceStatus> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.storage ||
    typeof navigator.storage.persisted !== 'function'
  ) {
    return 'unsupported';
  }

  try {
    const persisted = await navigator.storage.persisted();
    return persisted ? 'persisted' : 'not-persisted';
  } catch {
    return 'not-persisted';
  }
}
