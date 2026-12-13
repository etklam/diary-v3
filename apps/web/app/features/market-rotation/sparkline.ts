import type { MarketRotationMonitorRow } from '@diary/contracts/rotation-monitor'
import { number } from './format'

function trendSegments(row: MarketRotationMonitorRow) {
  const segments: Array<Array<{ date: string; value: number }>> = []
  let current: Array<{ date: string; value: number }> = []
  for (const point of row.twoWeekTrend) {
    if (point.value === null || !Number.isFinite(point.value)) {
      if (current.length) segments.push(current)
      current = []
    } else {
      current.push({ date: point.date, value: point.value })
    }
  }
  if (current.length) segments.push(current)
  return segments
}

/** SVG polyline point strings for the row's two-week trend, one per continuous segment. */
export function trendPlot(row: MarketRotationMonitorRow) {
  const segments = trendSegments(row)
  const values = row.twoWeekTrend.flatMap(point =>
    point.value === null || !Number.isFinite(point.value) ? [] : [point.value],
  )
  if (values.length < 2) return []
  const min = Math.min(...values)
  const max = Math.max(...values)
  const range = max - min || 1
  const width = 96
  const height = 28
  const lastIndex = Math.max(row.twoWeekTrend.length - 1, 1)
  return segments
    .filter(segment => segment.length >= 2)
    .map(segment =>
      segment
        .map(point => {
          const index = row.twoWeekTrend.findIndex(item => item.date === point.date)
          const x = (index / lastIndex) * width
          const y = height - ((point.value - min) / range) * height
          return `${x.toFixed(1)},${y.toFixed(1)}`
        })
        .join(' '),
    )
}

export function trendText(locale: string, row: MarketRotationMonitorRow, unavailable: string) {
  if (row.twoWeekTrend.length < 2) return unavailable
  const values = row.twoWeekTrend.map(point => (point.value === null ? '—' : number(locale, point.value)))
  return values.join(' → ')
}
