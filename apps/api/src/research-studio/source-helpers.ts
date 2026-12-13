import type {
  ResearchBar as DomainResearchBar,
  ResearchObservedBar,
  ResearchSession as DomainResearchSession,
} from '@diary/domain/research-studio'
import {
  calculateDirectionScore,
  calculateResearchMetrics,
  deriveStructuralLevels,
  validateResearchInput,
} from '@diary/domain/research-studio'
import type { ResearchQaGate, ResearchSourceRecord } from '@diary/contracts'
import type { CompleteDailyResearchBar, MarketRead } from '../market-data/index.js'
import { sourcePolicyToRecord, type ResearchSourcePolicy } from './source-policy.js'

export class ResearchSourceError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly retryable = false,
  ) {
    super(message)
    this.name = 'ResearchSourceError'
  }
}

export function asObservedBar(
  row: CompleteDailyResearchBar,
  sourceId: string,
  session: DomainResearchSession | undefined,
): ResearchObservedBar {
  const regular = row.session === 'regular'
  return {
    symbol: row.symbol,
    date: row.date,
    open: row.open,
    high: row.high,
    low: row.low,
    close: row.close,
    adjClose: row.adjustedClose,
    volume: row.volume,
    priceSourceId: sourceId,
    volumeSourceId: row.volumeSourceId === null ? null : sourceId,
    adjustmentBasis: row.adjustmentBasis,
    volumeBasis: row.volumeBasis,
    session: !regular ? row.session : session?.isCompleted ? 'regular_close' : 'regular_intraday',
    dataAsOf: row.dataAsOf,
    retrievedAt: row.retrievedAt,
    isComplete: session?.isCompleted === true && regular,
    isWeekFinal: session?.isWeekFinal === true,
  }
}

export function asDomainBar(bar: ResearchObservedBar): DomainResearchBar | null {
  if (
    bar.close === null ||
    !Number.isFinite(bar.close) ||
    bar.session !== 'regular_close' ||
    bar.priceSourceId === null
  )
    return null
  return { ...bar, close: bar.close, priceSourceId: bar.priceSourceId }
}

export function toEvidenceBar(row: CompleteDailyResearchBar, sourceId: string): Record<string, unknown> {
  return {
    symbol: row.symbol,
    date: row.date,
    open: row.open === null ? null : String(row.open),
    high: row.high === null ? null : String(row.high),
    low: row.low === null ? null : String(row.low),
    close: row.close === null ? null : String(row.close),
    adjustedClose: row.adjustedClose === null ? null : String(row.adjustedClose),
    volume: row.volume === null ? null : String(row.volume),
    priceSourceId: row.priceSourceId === null ? null : sourceId,
    volumeSourceId: row.volumeSourceId === null ? null : sourceId,
    adjustmentBasis: row.adjustmentBasis,
    volumeBasis: row.volumeBasis,
    session: row.session,
    dataAsOf: row.dataAsOf,
    retrievedAt: row.retrievedAt,
  }
}

export function sourceRecord(
  policy: ResearchSourcePolicy,
  symbol: string,
  read: MarketRead<readonly CompleteDailyResearchBar[]>,
  usedRows: readonly CompleteDailyResearchBar[],
): ResearchSourceRecord {
  const fetchedRows = read.data
  const latest = usedRows.at(-1)
  const fetched = `${fetchedRows[0]?.date ?? 'unknown'}..${fetchedRows.at(-1)?.date ?? 'unknown'} (${fetchedRows.length} rows)`
  const used = `${usedRows[0]?.date ?? 'unknown'}..${latest?.date ?? 'unknown'} (${usedRows.length} rows)`
  const record = sourcePolicyToRecord(policy, {
    requestedUrl: `https://finance.yahoo.com/quote/${encodeURIComponent(symbol)}/history`,
    resolvedUrl: `https://finance.yahoo.com/quote/${encodeURIComponent(symbol)}/history`,
    title: `${symbol} complete daily research bars`,
    publisher: policy.provider,
    retrievedAt: read.fetchedAt,
    dataAsOf: latest?.dataAsOf ?? null,
    readRange: `fetched=${fetched}; used=${used}; truncated=${Math.max(0, fetchedRows.length - usedRows.length)}`,
    evidenceLocator: `dailyResearchBars:${symbol}`,
  })
  return {
    ...record,
    limitations: [
      ...record.limitations,
      `Fetched scope: ${fetched}.`,
      `Used scope: ${used}.`,
      `Truncated fetched rows outside the last 400 verified completed sessions: ${Math.max(0, fetchedRows.length - usedRows.length)}.`,
    ],
  }
}

export function optionalText(value: unknown, max = 1_000): string | null {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null
}

export function isSourceDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

export function isSourceInstant(value: string): boolean {
  const match = value.match(
    /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(Z|([+-])(\d{2}):?(\d{2}))$/u,
  )
  if (!match || !isSourceDate(match[1]!)) return false
  const [, , hour, minute, second = '0', , , offsetHour = '0', offsetMinute = '0'] = match
  return (
    Number(hour) <= 23 &&
    Number(minute) <= 59 &&
    Number(second) <= 59 &&
    Number(offsetHour) <= 23 &&
    Number(offsetMinute) <= 59 &&
    Number.isFinite(Date.parse(value))
  )
}

export function optionalSourceDate(value: unknown): string | null {
  const candidate = optionalText(value, 100)
  return candidate && (isSourceDate(candidate) || isSourceInstant(candidate)) ? candidate : null
}

type PublicationAvailability = 'AVAILABLE_AS_OF' | 'AFTER_AS_OF' | 'UNKNOWN'

export function publicationAvailability(value: string | null, asOf: Date): PublicationAvailability {
  if (!value) return 'UNKNOWN'
  if (isSourceDate(value)) return 'UNKNOWN'
  const publishedAt = Date.parse(value)
  return publishedAt <= asOf.getTime() ? 'AVAILABLE_AS_OF' : 'AFTER_AS_OF'
}

export function eventWindow(
  eventAt: string | null,
  asOf: Date,
): {
  timing: 'PAST_BACKGROUND' | 'UPCOMING_WITHIN_28D' | 'UPCOMING_AFTER_28D' | 'EVENT_TIME_UNKNOWN'
  inside28dWindow: boolean | null
} {
  if (!eventAt || isSourceDate(eventAt) || !isSourceInstant(eventAt))
    return { timing: 'EVENT_TIME_UNKNOWN', inside28dWindow: null }
  const eventTime = Date.parse(eventAt)
  if (eventTime < asOf.getTime()) return { timing: 'PAST_BACKGROUND', inside28dWindow: false }
  const end = new Date(asOf.getTime())
  end.setUTCDate(end.getUTCDate() + 28)
  const inside28dWindow = eventTime <= end.getTime()
  return { timing: inside28dWindow ? 'UPCOMING_WITHIN_28D' : 'UPCOMING_AFTER_28D', inside28dWindow }
}

export function pendingGateReason(
  gateId: ReturnType<typeof validateResearchInput>['gates'][number]['gateId'],
  fallback: string | null,
): string | null {
  switch (gateId) {
    case 'G07':
      return 'Trade-plan candidates are conditional WATCH plans; trigger, event, benchmark, and execution details still require human review.'
    case 'G08':
      return 'Event claims require source review; missing event evidence remains N/A and is not inferred.'
    case 'G09':
      return 'Citation support has not been reviewed against the original configured sources.'
    case 'G10':
      return 'Cross-section consistency has not been checked against a finalized report revision.'
    default:
      return fallback
  }
}

export function qaFromValidation(
  validation: ReturnType<typeof validateResearchInput>,
  synthetic: boolean,
): ResearchQaGate[] {
  return validation.gates.map(gate => ({
    gateId: gate.gateId,
    severity: 'CORE',
    status: synthetic || gate.status === 'N/A' ? 'NOT_CHECKED' : gate.status,
    evidence: [...gate.evidence],
    reason: synthetic
      ? 'Synthetic evidence is for offline engineering tests only; QA is not completed for a real report.'
      : gate.status === 'FAIL'
        ? validation.issues
            .filter(issue => issue.severity === 'error')
            .map(issue => `${issue.code}${issue.date ? `(${issue.date})` : ''}: ${issue.message}`)
            .join(' ')
            .slice(0, 1_900)
        : gate.status === 'N/A'
          ? pendingGateReason(gate.gateId, gate.fixOrLimitation)
          : null,
    remediation: gate.fixOrLimitation,
    reviewerId: null,
    reviewedAt: null,
  }))
}

export function metricsPayload(
  metrics: ReturnType<typeof calculateResearchMetrics>,
  levels: ReturnType<typeof deriveStructuralLevels>,
  score: ReturnType<typeof calculateDirectionScore>,
  relativeStrength: unknown,
) {
  return {
    calculatorVersion: metrics.calculatorVersion,
    symbol: metrics.symbol,
    referenceSession: metrics.referenceSession,
    adjustmentMode: metrics.adjustmentMode,
    latest: metrics.latest,
    series: {
      ema10: metrics.ema10,
      ema20: metrics.ema20,
      sma50: metrics.sma50,
      sma200: metrics.sma200,
      rsi14: metrics.rsi14,
      macd: metrics.macd,
      macdSignal: metrics.macdSignal,
      macdHistogram: metrics.macdHistogram,
      atr14: metrics.atr14,
      plusDi14: metrics.plusDi14,
      minusDi14: metrics.minusDi14,
      adx14: metrics.adx14,
      bollingerMid: metrics.bollingerMid,
      bollingerUpper: metrics.bollingerUpper,
      bollingerLower: metrics.bollingerLower,
      bollingerWidthPct: metrics.bollingerWidthPct,
      priorVolumeMean20: metrics.priorVolumeMean20,
      rvol20: metrics.rvol20,
    },
    completedWeeks: metrics.completedWeeks,
    weekSma30: metrics.weekSma30,
    pivots: metrics.pivots,
    gaps: metrics.gaps,
    levels,
    directionScore: score,
    relativeStrength,
    warnings: metrics.warnings,
  }
}

/**
 * Build the ResearchEvidenceProvider expected by ResearchStudioService. The
 * market reader is injected so tests and deployments can share the existing
 * queue/cache without making a second Yahoo client.
 */
