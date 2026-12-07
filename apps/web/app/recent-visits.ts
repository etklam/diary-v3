export const RECENT_VISITS_STORAGE_KEY = 'diary-recent-visits'
export const MAX_RECENT_VISITS = 5

export type RecentVisitKind = 'stock' | 'diary' | 'plan'

export type RecentVisit = {
  path: string
  label: string
  kind: RecentVisitKind
}

function isRecentVisit(value: unknown): value is RecentVisit {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return (
    typeof record.path === 'string' &&
    record.path.startsWith('/') &&
    typeof record.label === 'string' &&
    record.label.trim().length > 0 &&
    (record.kind === 'stock' || record.kind === 'diary' || record.kind === 'plan')
  )
}

export function parseRecentVisits(raw: string | null): RecentVisit[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const seen = new Set<string>()
    const items: RecentVisit[] = []
    for (const entry of parsed) {
      if (!isRecentVisit(entry) || seen.has(entry.path)) continue
      seen.add(entry.path)
      items.push({ path: entry.path, label: entry.label.trim(), kind: entry.kind })
      if (items.length >= MAX_RECENT_VISITS) break
    }
    return items
  } catch {
    return []
  }
}

export function upsertRecentVisit(list: readonly RecentVisit[], item: RecentVisit): RecentVisit[] {
  const label = item.label.trim()
  if (!item.path.startsWith('/') || !label) return [...list].slice(0, MAX_RECENT_VISITS)
  const next: RecentVisit = { path: item.path, label, kind: item.kind }
  return [next, ...list.filter(entry => entry.path !== next.path)].slice(0, MAX_RECENT_VISITS)
}

const RESERVED_STOCK_SEGMENTS = new Set(['holdings', 'portfolio', 'watchlist', 'alerts'])
const RESERVED_DIARY_SEGMENTS = new Set(['new', 'quick', 'export', 'settings'])

export function visitTargetFromRoute(pathname: string, headingText?: string | null): RecentVisit | null {
  const stockMatch = /^\/stocks\/([^/]+)(?:\/(thesis))?$/u.exec(pathname)
  if (stockMatch) {
    const rawSymbol = stockMatch[1] ?? ''
    if (!rawSymbol || RESERVED_STOCK_SEGMENTS.has(rawSymbol.toLowerCase())) return null
    let symbol: string
    try {
      symbol = decodeURIComponent(rawSymbol).toUpperCase()
    } catch {
      symbol = rawSymbol.toUpperCase()
    }
    if (!symbol) return null
    const suffix = stockMatch[2] === 'thesis' ? ' · Thesis' : ''
    const path =
      stockMatch[2] === 'thesis'
        ? `/stocks/${encodeURIComponent(symbol)}/thesis`
        : `/stocks/${encodeURIComponent(symbol)}`
    const label = stockMatch[2] === 'thesis' ? headingText?.trim() || `${symbol}${suffix}` : symbol
    return { path, label, kind: 'stock' }
  }

  const diaryMatch = /^\/diaries\/([^/]+)$/u.exec(pathname)
  if (diaryMatch) {
    const id = diaryMatch[1] ?? ''
    if (!id || RESERVED_DIARY_SEGMENTS.has(id.toLowerCase())) return null
    const label = headingText?.trim()
    if (!label) return null
    return { path: `/diaries/${encodeURIComponent(id)}`, label, kind: 'diary' }
  }

  const planMatch = /^\/trade-plans\/([^/]+)$/u.exec(pathname)
  if (planMatch) {
    const id = planMatch[1] ?? ''
    if (!id || id.toLowerCase() === 'new') return null
    const label = headingText?.trim()
    if (!label) return null
    return { path: `/trade-plans/${encodeURIComponent(id)}`, label, kind: 'plan' }
  }

  return null
}

export function readRecentVisits(): RecentVisit[] {
  if (typeof sessionStorage === 'undefined') return []
  try {
    return parseRecentVisits(sessionStorage.getItem(RECENT_VISITS_STORAGE_KEY))
  } catch {
    return []
  }
}

export function recordRecentVisit(item: RecentVisit): RecentVisit[] {
  if (typeof sessionStorage === 'undefined') return []
  try {
    const current = readRecentVisits()
    const next = upsertRecentVisit(current, item)
    sessionStorage.setItem(RECENT_VISITS_STORAGE_KEY, JSON.stringify(next))
    return next
  } catch {
    return []
  }
}

export function clearRecentVisits() {
  if (typeof sessionStorage === 'undefined') return
  try {
    sessionStorage.removeItem(RECENT_VISITS_STORAGE_KEY)
  } catch {
    /* Storage may be unavailable. */
  }
}
