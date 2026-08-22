type CachedApiKey = {
  scopes: string[];
  expiresAt: number;
};

export class ApiKeyCache {
  private cache = new Map<string, CachedApiKey>();

  constructor(
    private readonly ttlMs: number,
    private readonly maxEntries: number,
  ) {
    if (!Number.isSafeInteger(ttlMs) || ttlMs <= 0) {
      throw new Error("API key cache TTL must be a positive integer");
    }
    if (!Number.isSafeInteger(maxEntries) || maxEntries <= 0) {
      throw new Error(
        "API key cache maximum entries must be a positive integer",
      );
    }
  }

  get(keyHash: string): CachedApiKey | null {
    const entry = this.cache.get(keyHash);

    if (!entry) return null;

    if (entry.expiresAt <= Date.now()) {
      this.cache.delete(keyHash);
      return null;
    }

    this.cache.delete(keyHash);
    this.cache.set(keyHash, entry);
    return entry;
  }

  set(keyHash: string, scopes: string[]): void {
    if (this.cache.has(keyHash)) this.cache.delete(keyHash);

    this.cache.set(keyHash, {
      scopes,
      expiresAt: Date.now() + this.ttlMs,
    });

    if (this.cache.size > this.maxEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) this.cache.delete(oldestKey);
    }
  }

  delete(keyHash: string): void {
    this.cache.delete(keyHash);
  }

  clear(): void {
    this.cache.clear();
  }

  size(): number {
    return this.cache.size;
  }
}
