/**
 * Penjaga idempoten in-flight & TTL untuk mencegah duplikasi mutasi
 * akibat double-click atau retry jaringan singkat.
 */

interface CachedEntry {
  expiresAt: number;
  value?: unknown;
  promise?: Promise<unknown>;
}

const DEFAULT_TTL_MS = 5 * 60 * 1000;
const MAX_ENTRIES = 1000;
const store = new Map<string, CachedEntry>();

function pruneExpired(now: number): void {
  if (store.size < MAX_ENTRIES) return;
  for (const [k, entry] of store.entries()) {
    if (entry.expiresAt <= now && !entry.promise) {
      store.delete(k);
    }
  }
  if (store.size >= MAX_ENTRIES) {
    const oldestKey = store.keys().next().value;
    if (oldestKey) store.delete(oldestKey);
  }
}

export async function runWithIdempotency<T>(
  scope: string,
  key: string | null | undefined,
  fn: () => Promise<T>,
  ttlMs = DEFAULT_TTL_MS
): Promise<T> {
  const normalizedKey = typeof key === 'string' ? key.trim() : '';
  if (!normalizedKey) {
    return fn();
  }

  const compositeKey = `${scope}:${normalizedKey}`;
  const now = Date.now();
  const existing = store.get(compositeKey);

  if (existing) {
    if (existing.promise) {
      return (await existing.promise) as T;
    }
    if (existing.expiresAt > now) {
      return existing.value as T;
    }
    store.delete(compositeKey);
  }

  pruneExpired(now);

  const pendingPromise = fn()
    .then((result) => {
      store.set(compositeKey, {
        expiresAt: Date.now() + ttlMs,
        value: result,
      });
      return result;
    })
    .catch((error) => {
      store.delete(compositeKey);
      throw error;
    });

  store.set(compositeKey, {
    expiresAt: now + ttlMs,
    promise: pendingPromise,
  });

  return pendingPromise;
}

export function clearIdempotencyStore(): void {
  store.clear();
}
