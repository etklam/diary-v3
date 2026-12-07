import { CHART_DRAWINGS_STORAGE_PREFIX, wasExplicitSignOut } from './session'

export { CHART_DRAWINGS_STORAGE_PREFIX }
export const MAX_DRAWINGS_PER_SYMBOL = 50

export type DrawingTool = 'none' | 'horizontal' | 'trendline' | 'ruler'

export type DrawingAnchor = {
  time: number
  price: number
}

export type HorizontalDrawing = {
  id: string
  kind: 'horizontal'
  price: number
  createdAt: number
}

export type TrendlineDrawing = {
  id: string
  kind: 'trendline'
  start: DrawingAnchor
  end: DrawingAnchor
  createdAt: number
}

export type RulerDrawing = {
  id: string
  kind: 'ruler'
  start: DrawingAnchor
  end: DrawingAnchor
  createdAt: number
}

export type ChartDrawing = HorizontalDrawing | TrendlineDrawing | RulerDrawing

export type RulerMetrics = {
  priceDelta: number
  percentChange: number | null
  barCount: number | null
  calendarDays: number
}

function storage(): Storage | null {
  return typeof localStorage === 'undefined' ? null : localStorage
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isValidAnchor(value: unknown): value is DrawingAnchor {
  if (!isPlainRecord(value)) return false
  return (
    typeof value.time === 'number' &&
    Number.isFinite(value.time) &&
    Number.isInteger(value.time) &&
    typeof value.price === 'number' &&
    Number.isFinite(value.price) &&
    value.price > 0
  )
}

export function chartDrawingsStorageKey(accountId: string, symbol: string): string {
  return `${CHART_DRAWINGS_STORAGE_PREFIX}${accountId}:${symbol.trim().toUpperCase()}`
}

export function createDrawingId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `drawing-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

/**
 * Validates and normalizes parsed drawing JSON. Invalid entries are dropped and
 * only the newest `MAX_DRAWINGS_PER_SYMBOL` entries are kept.
 */
export function parseChartDrawings(raw: unknown): ChartDrawing[] {
  if (!Array.isArray(raw)) return []
  const validated: ChartDrawing[] = []
  for (const item of raw) {
    if (!isPlainRecord(item)) continue
    if (typeof item.id !== 'string' || item.id.trim().length === 0) continue
    if (typeof item.createdAt !== 'number' || !Number.isFinite(item.createdAt)) continue
    if (item.kind === 'horizontal') {
      if (typeof item.price !== 'number' || !Number.isFinite(item.price) || item.price <= 0) continue
      validated.push({
        id: item.id,
        kind: 'horizontal',
        price: item.price,
        createdAt: item.createdAt,
      })
    } else if (item.kind === 'trendline' || item.kind === 'ruler') {
      if (!isValidAnchor(item.start) || !isValidAnchor(item.end)) continue
      validated.push({
        id: item.id,
        kind: item.kind,
        start: { time: item.start.time, price: item.start.price },
        end: { time: item.end.time, price: item.end.price },
        createdAt: item.createdAt,
      })
    }
  }
  return validated.length > MAX_DRAWINGS_PER_SYMBOL ? validated.slice(-MAX_DRAWINGS_PER_SYMBOL) : validated
}

export function readChartDrawings(accountId: string | null, symbol: string): ChartDrawing[] {
  const normalizedSymbol = symbol.trim().toUpperCase()
  if (!accountId || !normalizedSymbol) return []
  try {
    const raw = storage()?.getItem(chartDrawingsStorageKey(accountId, normalizedSymbol))
    if (!raw) return []
    return parseChartDrawings(JSON.parse(raw))
  } catch {
    return []
  }
}

export function writeChartDrawings(
  accountId: string | null,
  symbol: string,
  drawings: readonly ChartDrawing[],
): boolean {
  const normalizedSymbol = symbol.trim().toUpperCase()
  if (!accountId || !normalizedSymbol || wasExplicitSignOut()) return false
  const target = storage()
  if (!target) return false
  const key = chartDrawingsStorageKey(accountId, normalizedSymbol)
  try {
    if (drawings.length === 0) {
      target.removeItem(key)
      return true
    }
    const capped = drawings.length > MAX_DRAWINGS_PER_SYMBOL ? drawings.slice(-MAX_DRAWINGS_PER_SYMBOL) : [...drawings]
    target.setItem(key, JSON.stringify(capped))
    return true
  } catch {
    return false
  }
}

export function clearChartDrawings(accountId: string | null, symbol: string): void {
  const normalizedSymbol = symbol.trim().toUpperCase()
  if (!accountId || !normalizedSymbol) return
  try {
    storage()?.removeItem(chartDrawingsStorageKey(accountId, normalizedSymbol))
  } catch {
    /* Storage cleanup is best-effort when device storage is blocked. */
  }
}

export function computeRulerMetrics(
  start: DrawingAnchor,
  end: DrawingAnchor,
  barIndexByTime?: ReadonlyMap<number, number>,
): RulerMetrics {
  const priceDelta = end.price - start.price
  const percentChange = start.price > 0 ? (priceDelta / start.price) * 100 : null
  const startIndex = barIndexByTime?.get(start.time)
  const endIndex = barIndexByTime?.get(end.time)
  const barCount = startIndex !== undefined && endIndex !== undefined ? endIndex - startIndex : null
  const calendarDays = Math.round((end.time - start.time) / 86_400)
  return { priceDelta, percentChange, barCount, calendarDays }
}

/**
 * Keeps horizontal reference levels across replay frames while hiding anchored
 * shapes whose endpoints reach beyond the active replay cutoff timestamp.
 */
export function filterDrawingsForReplay(
  drawings: readonly ChartDrawing[],
  cutoffTimestamp: number | null,
): ChartDrawing[] {
  if (cutoffTimestamp === null) return [...drawings]
  return drawings.filter(drawing => {
    if (drawing.kind === 'horizontal') return true
    return Math.max(drawing.start.time, drawing.end.time) <= cutoffTimestamp
  })
}
