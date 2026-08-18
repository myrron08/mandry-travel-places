export type CacheHit<T> = {
  data: T;
  remainingMs: number;
};

type Entry<T> = {
  data: T;
  expiresAt: number;
};

const TEN_MINUTES = 10 * 60 * 1000;

export class TtlCache {
  private readonly store = new Map<string, Entry<unknown>>();

  constructor(
    private readonly ttlMs = TEN_MINUTES,
    private readonly maxSize = 200,
  ) {}

  get<T>(key: string): CacheHit<T> | null {
    const entry = this.store.get(key);
    if (!entry) return null;

    const remainingMs = entry.expiresAt - Date.now();
    if (remainingMs <= 0) {
      this.store.delete(key);
      return null;
    }

    return { data: entry.data as T, remainingMs };
  }

  set<T>(key: string, data: T, ttlMs = this.ttlMs): void {
    if (this.store.size >= this.maxSize) {
      const oldest = this.store.keys().next().value;
      if (oldest) this.store.delete(oldest);
    }

    this.store.set(key, {
      data,
      expiresAt: Date.now() + ttlMs,
    });
  }

  size(): number {
    this.prune();
    return this.store.size;
  }

  clear(): void {
    this.store.clear();
  }

  private prune(): void {
    const now = Date.now();
    for (const [key, entry] of this.store) {
      if (entry.expiresAt <= now) this.store.delete(key);
    }
  }
}

export function cacheKey(parts: Array<string | number | null | undefined>): string {
  return parts
    .map((part) => String(part ?? '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' '))
    .join('|');
}
