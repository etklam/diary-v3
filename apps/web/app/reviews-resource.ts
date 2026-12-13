import { reviewGroupsResponseSchema, type ReviewGroups } from '@diary/contracts/review-queue'
import { api } from './api-client'
import { DECORATIVE_READ_HEADER } from './session'

/**
 * The one initial review-queue read for the signed-in shell.
 *
 * The navigation badge and the overview both need `/api/reviews` at startup.
 * They read different projections of the same response — counts versus rows —
 * so a single shared request serves both, keyed by session revision and kept
 * for a short window. This mirrors `account-resource.ts`: one consumer owns the
 * request, the others join it, and invalidation drops both the confirmed value
 * and any in-flight work.
 *
 * The request is marked decorative because the badge is not the reason the
 * reader is on the page: an expired session must not be signed out from a
 * background count request. A surface that owns the data keeps its own
 * non-decorative reads.
 */
const TTL_MS = 60_000
const QUERY = { page: 1, limit: 20 } as const

export type ReviewQueueRead = { ok: true; data: ReviewGroups } | { ok: false; error: unknown; status: number }

let generation = 0
let confirmed: { revision: number; expires: number; data: ReviewGroups } | undefined
let pending: { revision: number; promise: Promise<ReviewQueueRead> } | undefined

/** Drop the confirmed value and any in-flight request after a mutation. */
export function invalidateReviewQueue() {
  generation++
  confirmed = undefined
  pending = undefined
}

export async function readReviewQueue(revision: number): Promise<ReviewQueueRead> {
  if (confirmed?.revision === revision && confirmed.expires > Date.now()) return { ok: true, data: confirmed.data }
  if (!pending || pending.revision !== revision) {
    const token = generation
    const work: { revision: number; promise: Promise<ReviewQueueRead> } = {
      revision,
      promise: Promise.resolve({ ok: false, error: undefined, status: 0 }),
    }
    work.promise = api
      .GET('/api/reviews', {
        params: { query: QUERY },
        headers: { [DECORATIVE_READ_HEADER]: '1' },
      })
      .then((result): ReviewQueueRead => {
        const parsed = reviewGroupsResponseSchema.safeParse(result.data)
        if (!result.response.ok || !parsed.success)
          return { ok: false, error: result.error, status: result.response.status }
        // An invalidated request must not write its answer back into the cache.
        if (token === generation) confirmed = { revision, expires: Date.now() + TTL_MS, data: parsed.data }
        return { ok: true, data: parsed.data }
      })
      .catch((error: unknown): ReviewQueueRead => ({ ok: false, error, status: 0 }))
      .finally(() => {
        if (pending === work) pending = undefined
      })
    pending = work
  }
  return pending.promise
}
