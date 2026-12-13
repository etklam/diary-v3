import type { Failure } from '../../api-error'
import { formatInstantUtc } from '../../market-display'
import type { Locale } from '../../locale-copy'
import type { Copy } from './copy'

export function failureMessage(failure: Failure | null, c: Copy, fallback: string) {
  if (failure?.code === 'AUTH_FORBIDDEN') return c.forbidden
  if (failure?.code === 'AUTH_UNAUTHORIZED') return c.unauthorized
  return failure?.message ?? fallback
}

export function eventKindLabel(kind: string, c: Copy) {
  return (
    (
      {
        TICKER_CHANGE: c.tickerChange,
        MERGER: c.merger,
        SPIN_OFF: c.spinOff,
        DELISTING: c.delisting,
        STOCK_SPLIT: c.split,
        SHARE_CLASS_CONTINUITY: c.classContinuity,
      } as Record<string, string>
    )[kind] ?? kind
  )
}

export function SourceLink({ href, label }: { href: string; label: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {label}
    </a>
  )
}

export function dateTime(value: string, locale: Locale) {
  return formatInstantUtc(locale, value)
}

export function date(value: string | null, locale: Locale) {
  return value
    ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`))
    : '—'
}

export function secFilingUrl(accession: string) {
  const match = /^(\d{10})-(\d{2})-(\d{6})$/.exec(accession)
  return match ? `https://www.sec.gov/Archives/edgar/data/${Number(match[1])}/${accession.replaceAll('-', '')}/` : null
}
