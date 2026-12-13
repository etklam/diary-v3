import type { ReportContextBuildResult, ReportSourceType } from './types.js'

/** Platform SHA-256 replacement, for example a Hermes/React Native implementation. */
export type Sha256Hex = (input: string) => Promise<string>

/** Default hasher backed by the Web Crypto subtle API available in Node and browsers. */
export const defaultSha256Hex: Sha256Hex = async value => {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

export function stableValue(value: unknown): unknown {
  if (value === undefined) return undefined
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('Non-finite value cannot be serialized')
    return value
  }
  if (value instanceof Date) return value.toISOString()
  if (Array.isArray(value)) return value.map(stableValue)
  if (typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value as Record<string, unknown>)
        .sort()
        .flatMap(key => {
          const next = stableValue((value as Record<string, unknown>)[key])
          return next === undefined ? [] : [[key, next]]
        }),
    )
  }
  throw new Error('Unsupported context value')
}

/** Stable JSON used for hashes and deterministic fixture comparisons. */
export function stableSerialize(value: unknown): string {
  return JSON.stringify(stableValue(value))
}

/** Hash a string with the supplied platform hasher, defaulting to Web Crypto. */
export async function sha256Hex(value: string, hasher: Sha256Hex = defaultSha256Hex): Promise<string> {
  return hasher(value)
}

export function sourceHashValue(sourceType: ReportSourceType, row: unknown): string {
  return stableSerialize({ sourceType, row })
}

export function hashProjection(
  result: Omit<ReportContextBuildResult, 'hashInput' | 'inputHash'>,
  ownerId: string,
): unknown {
  return stableValue({
    schemaVersion: result.context.schemaVersion,
    ownerScope: ownerId,
    period: result.context.period,
    timezone: result.context.timezone,
    locale: result.context.locale,
    // Capture time caps an in-progress window, but the exact instant is event
    // metadata. The effective local date and included rows below keep the hash
    // stable while no source has changed, yet change it when the cutoff admits
    // another date or transaction.
    window: {
      startInstant: result.context.window.startInstant,
      periodEndInstant: result.context.window.periodEndInstant,
      effectiveEndDateExclusive: result.context.window.effectiveEndDateExclusive,
    },
    coverage: result.context.coverage,
    metrics: result.context.metrics,
    sources: result.context.sources,
    sourceManifest: result.sourceManifest.map(({ ownerId: _ownerId, ...source }) => source),
    diaries: result.context.diaries,
    transactions: result.context.transactions,
    disciplines: result.context.disciplines,
    holdings: result.context.holdings.map(({ asOf: _asOf, ...holding }) => holding),
    openingHoldings: result.context.openingHoldings.map(({ asOf: _asOf, ...holding }) => holding),
    closedTrades: result.context.closedTrades,
    limitations: result.context.limitations,
  })
}
