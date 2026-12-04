import type { RateLimitOptions, RateLimitResult, RateLimitStore } from './types.js'

type Bucket = { times: number[]; windowMs: number }

export class MemoryRateLimitStore implements RateLimitStore {
  private readonly attempts = new Map<string, Bucket>()
  private nextCleanupAt = 0

  constructor(private readonly options: { maxBuckets?: number; now?: () => number } = {}) {}

  get ready() {
    return true
  }
  get size() {
    return this.attempts.size
  }

  async consume(key: string, options: RateLimitOptions): Promise<RateLimitResult> {
    const { limit, windowMs } = options
    if (!Number.isSafeInteger(limit) || limit < 1 || !Number.isFinite(windowMs) || windowMs < 1) {
      throw new TypeError('Rate-limit policy must use a positive limit and window')
    }
    const now = options.now ?? this.options.now?.() ?? Date.now()
    if (now >= this.nextCleanupAt) this.cleanup(now)
    const cutoff = now - windowMs
    const bucket = this.attempts.get(key)
    const recent = (bucket?.times ?? []).filter(time => time > cutoff)

    if (recent.length >= limit) {
      const resetAt = recent[0]! + windowMs
      return { allowed: false, limit, remaining: 0, resetAt, retryAfterMs: Math.max(1, resetAt - now) }
    }

    if (!bucket && this.attempts.size >= (this.options.maxBuckets ?? 10_000)) {
      return { allowed: false, limit, remaining: 0, resetAt: now + windowMs, retryAfterMs: windowMs }
    }

    recent.push(now)
    // Keep the policy's own window with the bucket. Using the current request's
    // window to clean every bucket would let a short-window policy discard
    // entries that a longer-window policy still needs.
    this.attempts.set(key, { times: recent, windowMs })
    // An empty cleanup cannot know a window; the first insert after it should
    // bring the next sweep forward to that policy's window.
    this.nextCleanupAt = Math.min(this.nextCleanupAt, now + windowMs)
    return {
      allowed: true,
      limit,
      remaining: limit - recent.length,
      resetAt: recent[0]! + windowMs,
      retryAfterMs: 0,
    }
  }

  async close() {}

  private cleanup(now: number) {
    let smallestWindow = Number.POSITIVE_INFINITY
    for (const [key, bucket] of this.attempts) {
      smallestWindow = Math.min(smallestWindow, bucket.windowMs)
      const cutoff = now - bucket.windowMs
      const recent = bucket.times.filter(time => time > cutoff)
      if (recent.length === 0) this.attempts.delete(key)
      else if (recent.length !== bucket.times.length) bucket.times = recent
    }
    this.nextCleanupAt = now + (Number.isFinite(smallestWindow) ? smallestWindow : 60_000)
  }
}
