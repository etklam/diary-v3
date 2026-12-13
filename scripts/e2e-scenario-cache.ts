/**
 * Tiny LRU for per-test E2E app instances. Each app owns a market-data queue
 * and rate limiter, so eviction must dispose the evicted instance rather than
 * merely forgetting it.
 */
export class ScenarioCache<T> {
  private readonly entries = new Map<string, T>()
  constructor(
    private readonly max: number,
    private readonly dispose: (value: T) => void | Promise<void>,
  ) {}

  get size() {
    return this.entries.size
  }

  get(key: string) {
    const value = this.entries.get(key)
    if (value === undefined) return undefined
    // Refresh recency: Map preserves insertion order, so reinsert at the end.
    this.entries.delete(key)
    this.entries.set(key, value)
    return value
  }

  set(key: string, value: T) {
    this.entries.delete(key)
    this.entries.set(key, value)
    while (this.entries.size > this.max) {
      const oldest = this.entries.keys().next().value
      if (oldest === undefined) break
      const evicted = this.entries.get(oldest)
      this.entries.delete(oldest)
      if (evicted !== undefined) {
        try {
          void Promise.resolve(this.dispose(evicted)).catch(() => {})
        } catch {
          // Disposal is best effort; a failed close must not break the cache.
        }
      }
    }
  }

  values() {
    return [...this.entries.values()]
  }
}
