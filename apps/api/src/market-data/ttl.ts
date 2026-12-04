// NYSE weekday/session TTL policy preserved from the sanitized market-data/cache.ts baseline.
const NEW_YORK_TIME_ZONE = 'America/New_York'
const QUOTE_MARKET_HOURS_TTL_SECONDS = 5 * 60
const MAX_MARKET_DATA_TTL_SECONDS = 24 * 60 * 60
const MIN_MARKET_DATA_TTL_SECONDS = 60

type MarketDataCacheKind = 'historical' | 'quote'

type NewYorkDateTimeParts = {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
  dayOfWeek: number
}

const newYorkFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: NEW_YORK_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

/** A daily bar is usable after the New York regular session closes at 16:00. */
export function isCompletedRegularMarketDay(date: Date, now = new Date()): boolean {
  if (!Number.isFinite(date.getTime()) || !Number.isFinite(now.getTime())) return false
  const target = getNewYorkDateTimeParts(date)
  const current = getNewYorkDateTimeParts(now)
  const key = (parts: NewYorkDateTimeParts) =>
    `${parts.year.toString().padStart(4, '0')}-${parts.month.toString().padStart(2, '0')}-${parts.day.toString().padStart(2, '0')}`
  const targetDay = key(target),
    currentDay = key(current)
  if (targetDay < currentDay) return true
  if (targetDay > currentDay) return false
  return current.hour >= 16
}

export function getMarketDataCacheTtlSeconds(kind: MarketDataCacheKind, now = new Date()): number {
  const nyNow = getNewYorkDateTimeParts(now)

  if (kind === 'quote' && isWeekday(nyNow) && isDuringMarketHours(nyNow)) {
    return QUOTE_MARKET_HOURS_TTL_SECONDS
  }

  // A quote is only valid for the session it was observed in. Target the next
  // regular open (never an arbitrary 16:30 or a flat 24h) so a weekend or
  // pre-open entry can never survive into the next session.
  const target = kind === 'quote' ? getNextQuoteOpenTime(nyNow) : getNextHistoricalRefreshTime(nyNow)
  const ttlSeconds = Math.ceil((target.getTime() - now.getTime()) / 1000)

  if (kind === 'quote') {
    // Do not impose the 60s minimum here: a fetch at 09:29:40 must still
    // expire at 09:30, not 30 seconds into the session.
    return Math.max(1, Math.min(MAX_MARKET_DATA_TTL_SECONDS, ttlSeconds))
  }
  return Math.min(MAX_MARKET_DATA_TTL_SECONDS, Math.max(MIN_MARKET_DATA_TTL_SECONDS, ttlSeconds))
}

function getNewYorkDateTimeParts(date: Date): NewYorkDateTimeParts {
  const formatted = newYorkFormatter.formatToParts(date)
  const parts = Object.fromEntries(
    formatted.filter(part => part.type !== 'literal').map(part => [part.type, Number(part.value)]),
  ) as Record<string, number>
  const year = requireDatePart(parts, 'year')
  const month = requireDatePart(parts, 'month')
  const day = requireDatePart(parts, 'day')
  const hour = requireDatePart(parts, 'hour')
  const minute = requireDatePart(parts, 'minute')
  const second = requireDatePart(parts, 'second')

  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    dayOfWeek: getDayOfWeek(year, month, day),
  }
}

function requireDatePart(parts: Record<string, number>, name: string): number {
  const value = parts[name]
  if (typeof value !== 'number') {
    throw new Error(`Missing New York date part: ${name}`)
  }
  return value
}

function getDayOfWeek(year: number, month: number, day: number): number {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay()
}

function isWeekday(parts: NewYorkDateTimeParts): boolean {
  return parts.dayOfWeek >= 1 && parts.dayOfWeek <= 5
}

function isDuringMarketHours(parts: NewYorkDateTimeParts): boolean {
  const minutes = parts.hour * 60 + parts.minute
  return minutes >= 9 * 60 + 30 && minutes < 16 * 60
}

function getNextQuoteOpenTime(parts: NewYorkDateTimeParts): Date {
  const minutes = parts.hour * 60 + parts.minute
  if (isWeekday(parts) && minutes < 9 * 60 + 30) {
    return newYorkLocalTimeToUtc(parts.year, parts.month, parts.day, 9, 30)
  }

  const days = isWeekday(parts) ? daysUntilNextTradingDay(parts.dayOfWeek) : daysUntilNextWeekday(parts.dayOfWeek)
  const nextTradingDay = addNewYorkDays(parts, days)
  return newYorkLocalTimeToUtc(nextTradingDay.year, nextTradingDay.month, nextTradingDay.day, 9, 30)
}

function getNextHistoricalRefreshTime(parts: NewYorkDateTimeParts): Date {
  if (!isWeekday(parts)) {
    const monday = addNewYorkDays(parts, daysUntilNextWeekday(parts.dayOfWeek))
    return newYorkLocalTimeToUtc(monday.year, monday.month, monday.day, 16, 30)
  }

  const minutes = parts.hour * 60 + parts.minute
  if (minutes < 16 * 60 + 30) {
    return newYorkLocalTimeToUtc(parts.year, parts.month, parts.day, 16, 30)
  }

  const nextTradingDay = addNewYorkDays(parts, daysUntilNextTradingDay(parts.dayOfWeek))
  return newYorkLocalTimeToUtc(nextTradingDay.year, nextTradingDay.month, nextTradingDay.day, 16, 30)
}

function daysUntilNextWeekday(dayOfWeek: number): number {
  if (dayOfWeek === 6) return 2
  if (dayOfWeek === 0) return 1
  return 0
}

function daysUntilNextTradingDay(dayOfWeek: number): number {
  if (dayOfWeek === 5) return 3
  if (dayOfWeek === 6) return 2
  return 1
}

function addNewYorkDays(
  parts: NewYorkDateTimeParts,
  days: number,
): Pick<NewYorkDateTimeParts, 'year' | 'month' | 'day'> {
  const nextDate = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days))
  return {
    year: nextDate.getUTCFullYear(),
    month: nextDate.getUTCMonth() + 1,
    day: nextDate.getUTCDate(),
  }
}

function newYorkLocalTimeToUtc(year: number, month: number, day: number, hour: number, minute: number): Date {
  const localTimestamp = Date.UTC(year, month - 1, day, hour, minute, 0)
  let utcTimestamp = localTimestamp

  // Convert via the IANA timezone so US Eastern DST doesn't break a fixed UTC offset.
  for (let i = 0; i < 2; i += 1) {
    const offset = getNewYorkOffsetMs(new Date(utcTimestamp))
    utcTimestamp = localTimestamp - offset
  }

  return new Date(utcTimestamp)
}

function getNewYorkOffsetMs(date: Date): number {
  const parts = getNewYorkDateTimeParts(date)
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second)

  return asUtc - date.getTime()
}
