import { calendarDateInTimezone } from '@diary/domain'
import type { ResearchSession as DomainResearchSession } from '@diary/domain/research-studio'
import {
  buildUsEquityClosedDateSet,
  getUsEquityCalendarYear,
  isUsEquityCalendarYearSupported,
  isUsEquityWeekend,
  US_EQUITY_CALENDAR_SOURCE_URLS,
  US_EQUITY_CALENDAR_VERIFIED_AT,
  US_EQUITY_CALENDAR_YEARS,
} from '@diary/domain/us-equity-calendar'
import { ResearchSourceError } from './source-helpers.js'
import { createSourcePolicy } from './source-policy.js'

export type ResearchCalendarProvider = (input: {
  symbol: string
  fromDate: string
  toDate: string
  exchangeTimezone: string
  asOf: Date
  signal?: AbortSignal
}) => Promise<ResearchCalendarSnapshot>

export type ResearchCalendarSnapshot = {
  sourceId: string
  version: string
  verifiedAt: string
  coverageStart: string
  coverageEnd: string
  basisUrl: string
  sessions: readonly DomainResearchSession[]
  synthetic: boolean
}

export const VERIFIED_US_EQUITY_CALENDAR_SOURCE_ID = 'US_EQUITY_TRADING_CALENDAR'
export const VERIFIED_US_EQUITY_CALENDAR_VERSION = 'us-equity-calendar-2025-2028-v1'

export function addCalendarDays(dateKey: string, days: number): string {
  const date = new Date(`${dateKey}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export function calendarDateRange(fromDate: string, toDate: string): string[] {
  const result: string[] = []
  for (
    let day = new Date(`${fromDate}T00:00:00.000Z`), end = new Date(`${toDate}T00:00:00.000Z`);
    day <= end;
    day.setUTCDate(day.getUTCDate() + 1)
  ) {
    result.push(day.toISOString().slice(0, 10))
  }
  return result
}

export function timezoneOffsetMinutes(date: Date, timezone: string): number {
  const value = new Intl.DateTimeFormat('en-US', { timeZone: timezone, timeZoneName: 'longOffset' })
    .formatToParts(date)
    .find(part => part.type === 'timeZoneName')?.value
  const match = value?.match(/^GMT([+-])(\d{2}):(\d{2})$/u)
  if (!match)
    throw new ResearchSourceError('SOURCE_CALENDAR_TIMEZONE_INVALID', `Could not resolve the ${timezone} UTC offset.`)
  const minutes = Number(match[2]) * 60 + Number(match[3])
  return match[1] === '-' ? -minutes : minutes
}

export function zonedCloseAt(dateKey: string, hour: 13 | 16, timezone: string): string {
  const [year, month, day] = dateKey.split('-').map(Number)
  const localAsUtc = Date.UTC(year!, month! - 1, day!, hour)
  let instant = localAsUtc
  for (let attempt = 0; attempt < 2; attempt += 1) {
    instant = localAsUtc - timezoneOffsetMinutes(new Date(instant), timezone) * 60_000
  }
  return new Date(instant).toISOString()
}

export function isoWeekKey(dateKey: string): string {
  const day = new Date(`${dateKey}T00:00:00.000Z`)
  const dayNumber = (day.getUTCDay() + 6) % 7
  day.setUTCDate(day.getUTCDate() - dayNumber + 3)
  const year = day.getUTCFullYear()
  const firstThursday = new Date(Date.UTC(year, 0, 4))
  firstThursday.setUTCDate(firstThursday.getUTCDate() - ((firstThursday.getUTCDay() + 6) % 7) + 3)
  return `${year}-W${String(1 + Math.round((day.getTime() - firstThursday.getTime()) / 604_800_000)).padStart(2, '0')}`
}

/** Build the bounded, source-versioned NYSE schedule from the curated official closure set. */
export function createVerifiedUsEquityCalendarProvider(): ResearchCalendarProvider {
  return async ({ fromDate, toDate, exchangeTimezone, asOf }) => {
    const coverageStart = `${US_EQUITY_CALENDAR_YEARS[0]}-01-01`
    const coverageEnd = `${US_EQUITY_CALENDAR_YEARS.at(-1)}-12-31`
    const scheduleThrough = addCalendarDays(toDate, 7)
    if (
      fromDate < coverageStart ||
      scheduleThrough > coverageEnd ||
      !isUsEquityCalendarYearSupported(Number(fromDate.slice(0, 4))) ||
      !isUsEquityCalendarYearSupported(Number(scheduleThrough.slice(0, 4)))
    ) {
      throw new ResearchSourceError(
        'SOURCE_CALENDAR_COVERAGE_GAP',
        'The requested sessions exceed the verified calendar coverage.',
      )
    }
    const byYear = new Map<number, ReturnType<typeof buildUsEquityClosedDateSet>>()
    const dates = calendarDateRange(fromDate, scheduleThrough)
    const scheduled = dates.flatMap(date => {
      const year = Number(date.slice(0, 4))
      let closed = byYear.get(year)
      if (closed === undefined) {
        closed = buildUsEquityClosedDateSet(year)
        byYear.set(year, closed)
      }
      const calendar = getUsEquityCalendarYear(year)
      if (!closed || !calendar || isUsEquityWeekend(date) || closed.has(date)) return []
      const halfDay = calendar.halfDayDates.includes(date)
      return [
        {
          date,
          closeAt: zonedCloseAt(date, halfDay ? 13 : 16, exchangeTimezone),
          isCompleted: zonedCloseAt(date, halfDay ? 13 : 16, exchangeTimezone) <= asOf.toISOString(),
          isWeekFinal: false,
          timezone: exchangeTimezone,
          sourceId: VERIFIED_US_EQUITY_CALENDAR_SOURCE_ID,
        } satisfies DomainResearchSession,
      ]
    })
    const finalSessionByWeek = new Map<string, string>()
    for (const session of scheduled) finalSessionByWeek.set(isoWeekKey(session.date), session.date)
    const sessions = scheduled.map(session => ({
      ...session,
      isWeekFinal: finalSessionByWeek.get(isoWeekKey(session.date)) === session.date,
    }))
    return {
      sourceId: VERIFIED_US_EQUITY_CALENDAR_SOURCE_ID,
      version: VERIFIED_US_EQUITY_CALENDAR_VERSION,
      verifiedAt: `${US_EQUITY_CALENDAR_VERIFIED_AT}T00:00:00.000Z`,
      coverageStart,
      coverageEnd,
      basisUrl: US_EQUITY_CALENDAR_SOURCE_URLS[0] ?? 'https://www.nyse.com/trade/hours-calendars',
      sessions,
      synthetic: false,
    }
  }
}

export const VERIFIED_US_EQUITY_CALENDAR_POLICY = createSourcePolicy({
  sourceId: VERIFIED_US_EQUITY_CALENDAR_SOURCE_ID,
  provider: 'NYSE and Nasdaq official trading calendars',
  scope: 'Verified full-closure and early-close dates, interpreted with IANA America/New_York timezone rules.',
  basisUrl: US_EQUITY_CALENDAR_SOURCE_URLS[0] ?? null,
  checkedAt: `${US_EQUITY_CALENDAR_VERIFIED_AT}T00:00:00.000Z`,
  conditions: [
    'Calendar dates and schedule are bounded to the explicitly verified 2025–2028 coverage.',
    'Unknown rights do not imply permission to redistribute source documents.',
  ],
})

export function createLatestCompletedUsEquitySessionResolver(
  calendar: ResearchCalendarProvider = createVerifiedUsEquityCalendarProvider(),
) {
  return async (input: {
    symbol: string
    exchangeTimezone: 'America/New_York'
    asOf: Date
    referenceSession?: string | null
  }) => {
    const exchangeDate = calendarDateInTimezone(input.asOf, input.exchangeTimezone)
    const fromDate = addCalendarDays(exchangeDate, -14)
    const toDate = addCalendarDays(exchangeDate, 7)
    let snapshot: ResearchCalendarSnapshot
    try {
      snapshot = await calendar({
        symbol: input.symbol,
        fromDate,
        toDate,
        exchangeTimezone: input.exchangeTimezone,
        asOf: input.asOf,
      })
    } catch {
      return null
    }
    if (snapshot.synthetic || snapshot.coverageStart > fromDate || snapshot.coverageEnd < toDate) return null
    const session = [...snapshot.sessions]
      .filter(row => row.isCompleted && Date.parse(row.closeAt) <= input.asOf.getTime() && row.date <= exchangeDate)
      .sort((a, b) => a.date.localeCompare(b.date))
      .at(-1)
    return session
      ? { session: session.date, calendarVersion: snapshot.version, verifiedSourceId: snapshot.sourceId }
      : null
  }
}
