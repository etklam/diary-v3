import type { AiReportStatus } from '@diary/contracts/ai-reports'
import type { AiReportPeriod, AiReportSource, PeriodType } from './types'

// Civil date helpers: period arithmetic happens on calendar dates in the
// account timezone, never by shifting UTC instants by a fixed offset.
export const civilToday = (timezone: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(),
  )

export const shiftDays = (iso: string, days: number) => {
  const [year, month, day] = iso.split('-').map(Number)
  return new Date(Date.UTC(year!, month! - 1, day! + days)).toISOString().slice(0, 10)
}

const previousMonthStart = (ym: string) => {
  const [year, month] = ym.split('-').map(Number)
  return month === 1 ? `${year! - 1}-12` : `${year}-${String(month! - 1).padStart(2, '0')}`
}

const mondayOf = (iso: string) => shiftDays(iso, -((new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7))

/** Descending period starts: index 0 is the current (partial) period, index 1 the last finished one. */
export function periodStarts(type: PeriodType, timezone: string): string[] {
  const today = civilToday(timezone)
  const starts: string[] = []
  if (type === 'weekly') {
    const monday = mondayOf(today)
    for (let index = 0; index < 13; index += 1) starts.push(shiftDays(monday, -7 * index))
  } else {
    let month = today.slice(0, 7)
    for (let index = 0; index < 13; index += 1) {
      starts.push(`${month}-01`)
      month = previousMonthStart(month)
    }
  }
  return starts
}

// periodEndExclusive is not part of the period; the label shows the last included day.
export const periodLabel = (period: AiReportPeriod) =>
  period.periodType === 'weekly'
    ? `${period.periodStart} – ${shiftDays(period.periodEndExclusive, -1)}`
    : period.periodStart.slice(0, 7)

export const jobSettled = (status: AiReportStatus) =>
  status === 'succeeded' || status === 'failed' || status === 'cancelled'

// Server-validated source targets point at /api resources; the readable web
// route is the same path without the /api prefix. Null href stays a plain chip.
export const sourceWebHref = (source: AiReportSource) =>
  source.href?.startsWith('/api/') ? source.href.slice(4) : null
