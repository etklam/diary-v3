import type { MarketInterval, MarketOhlcvBar } from '@diary/contracts/market'

/** The UTC calendar day a bar's Unix-second timestamp belongs to. */
export function barDayUtc(timestamp: number): string {
  return new Date(timestamp * 1000).toISOString().slice(0, 10)
}

/** A record's day, whether the source is already a day or a full instant. */
export function recordDayUtc(dateText: string): string | null {
  if (/^\d{4}-\d{2}-\d{2}/u.test(dateText)) return dateText.slice(0, 10)
  const ms = Date.parse(dateText)
  if (!Number.isFinite(ms)) return null
  return new Date(ms).toISOString().slice(0, 10)
}

function dayEpochDays(day: string): number {
  return Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000)
}

/**
 * Places a decision on the bar series: an exact day when present, otherwise the
 * latest bar on or before it within the interval's grace window. A replay
 * cutoff caps the result so records dated after the visible bar are dropped
 * instead of being pinned onto it — they had not happened yet.
 */
export function alignRecordTimestamp(
  bars: readonly MarketOhlcvBar[],
  barDays: readonly string[],
  dateText: string,
  interval: MarketInterval,
  capDay: string | null = null,
): number | null {
  if (bars.length === 0) return null
  const targetDay = recordDayUtc(dateText)
  if (!targetDay) return null
  if (capDay !== null && targetDay > capDay) return null

  const exactIndex = barDays.indexOf(targetDay)
  if (exactIndex >= 0) return bars[exactIndex]!.timestamp

  const firstDay = barDays[0]!
  const lastDay = barDays[barDays.length - 1]!
  const targetDays = dayEpochDays(targetDay)
  const firstDays = dayEpochDays(firstDay)
  const lastDays = dayEpochDays(lastDay)
  const graceDays = interval === '1mo' ? 35 : interval === '1wk' ? 14 : 7
  if (targetDays < firstDays - graceDays || targetDays > lastDays + graceDays) return null

  let candidate: number | null = null
  for (let index = 0; index < barDays.length; index += 1) {
    if (barDays[index]! <= targetDay) candidate = bars[index]!.timestamp
    else break
  }
  return candidate ?? bars[0]!.timestamp
}
