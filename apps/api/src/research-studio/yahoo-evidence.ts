import { calendarDateInTimezone } from '@diary/domain'
import {
  calculateDirectionScore,
  calculateRelativeStrength,
  calculateResearchMetrics,
  deriveStructuralLevels,
  deriveTradePlanCandidates,
  normalizeResearchBars,
  validateResearchInput,
  type ResearchBar as DomainResearchBar,
  type ResearchCalculationInput,
} from '@diary/domain/research-studio'
import { US_EQUITY_CALENDAR_YEARS } from '@diary/domain/us-equity-calendar'
import type { ResearchEvidenceManifest, ResearchSourceRecord } from '@diary/contracts'
import {
  addCalendarDays,
  createVerifiedUsEquityCalendarProvider,
  VERIFIED_US_EQUITY_CALENDAR_POLICY,
} from './calendar-provider.js'
import { collectOfficialResearchSources, withUnconfiguredOfficialSourceRoles } from './official-sources.js'
import {
  ResearchSourceError,
  asDomainBar,
  asObservedBar,
  metricsPayload,
  qaFromValidation,
  sourceRecord,
  toEvidenceBar,
} from './source-helpers.js'
import type { ResearchEvidencePreparation, ResearchEvidenceProvider } from './types.js'
import {
  assertSourceOperation,
  createSourcePolicy,
  sourcePolicySnapshot,
  sourcePolicyToRecord,
  YAHOO_RESEARCH_POLICY,
  type ResearchSourcePolicy,
} from './source-policy.js'
import { createSourceFetcher } from './source-fetcher.js'
import type { TavilySearchResponse } from './tavily-search.js'
import type { ResearchSourceFactoryOptions } from './source-options.js'

function sourceIdFor(symbol: string): string {
  void symbol
  return 'YAHOO_CHART'
}

function policyForSymbol(options: ResearchSourceFactoryOptions, symbol: string): ResearchSourcePolicy {
  const configured = options.sourcePolicyForSymbol?.(symbol) ?? options.policy ?? YAHOO_RESEARCH_POLICY
  return configured.sourceId === sourceIdFor(symbol) ? configured : { ...configured, sourceId: sourceIdFor(symbol) }
}

export function createYahooResearchEvidenceProvider(options: ResearchSourceFactoryOptions): ResearchEvidenceProvider {
  const now = options.now ?? (() => new Date())
  const range = options.range ?? '5y'
  return async ({ instrument, asOf, synthetic, displayTimezone }): Promise<ResearchEvidencePreparation> => {
    const sourceMarket = synthetic ? options.syntheticMarket : options.market
    if (!sourceMarket)
      throw new ResearchSourceError(
        'SOURCE_SYNTHETIC_PROVIDER_NOT_CONFIGURED',
        'Synthetic evidence requires an injected offline market reader.',
      )
    const calendarProvider = synthetic
      ? options.syntheticCalendar
      : (options.calendar ?? createVerifiedUsEquityCalendarProvider())
    if (!calendarProvider)
      throw new ResearchSourceError(
        'SOURCE_CALENDAR_NOT_CONFIGURED',
        'Synthetic evidence requires an injected offline calendar reader.',
      )
    const symbols = [...new Set([instrument.symbol, ...instrument.benchmarks])]
    const policyBySymbol = new Map(symbols.map(symbol => [symbol, policyForSymbol(options, symbol)]))
    for (const policy of policyBySymbol.values()) {
      assertSourceOperation(policy, 'automated_fetch')
      assertSourceOperation(policy, 'evidence_storage')
    }
    const reads = await Promise.all(
      symbols.map(async symbol => ({ symbol, read: await sourceMarket.dailyResearchBars(symbol, range) })),
    )
    const fetchedBySymbol = new Map(
      reads.map(item => [item.symbol, [...item.read.data].sort((a, b) => a.date.localeCompare(b.date))]),
    )
    const fetchedPrimary = fetchedBySymbol.get(instrument.symbol) ?? []
    if (!fetchedPrimary.length)
      throw new ResearchSourceError(
        'SOURCE_MARKET_DATA_UNAVAILABLE',
        `No daily rows were returned for ${instrument.symbol}.`,
        true,
      )
    const exchangeDate = calendarDateInTimezone(asOf, 'America/New_York')
    const calendarFromDate =
      options.calendarFromDate ?? (synthetic ? fetchedPrimary[0]!.date : `${US_EQUITY_CALENDAR_YEARS[0]}-01-01`)
    const requestedCalendarEnd = addCalendarDays(exchangeDate, 7)
    const calendar = await calendarProvider({
      symbol: instrument.symbol,
      fromDate: calendarFromDate,
      toDate: requestedCalendarEnd,
      exchangeTimezone: 'America/New_York',
      asOf,
    })
    if (
      calendar.synthetic !== synthetic ||
      calendar.coverageStart > calendarFromDate ||
      calendar.coverageEnd < requestedCalendarEnd
    ) {
      throw new ResearchSourceError(
        'SOURCE_CALENDAR_COVERAGE_GAP',
        'The supplied calendar does not verify the complete requested range.',
      )
    }
    if (!calendar.sourceId || !Number.isFinite(Date.parse(calendar.verifiedAt))) {
      throw new ResearchSourceError(
        'SOURCE_CALENDAR_INVALID',
        'The calendar source identifier or verification timestamp is invalid.',
      )
    }
    const sessions = [...calendar.sessions].sort((a, b) => a.date.localeCompare(b.date))
    const referenceSession = sessions
      .filter(session => session.isCompleted && Date.parse(session.closeAt) <= asOf.getTime())
      .map(session => session.date)
      .at(-1)
    if (!referenceSession)
      throw new ResearchSourceError(
        'SOURCE_CALENDAR_NO_COMPLETED_SESSION',
        'No verified completed session exists at the requested as-of.',
      )
    const targetSessions = sessions
      .filter(session => session.isCompleted && session.date <= referenceSession)
      .slice(-400)
    const selectedStart = targetSessions[0]?.date
    if (!selectedStart)
      throw new ResearchSourceError(
        'SOURCE_CALENDAR_NO_TARGET_SESSIONS',
        'The verified calendar contains no target sessions.',
      )
    const rowsBySymbol = new Map(
      reads.map(item => [
        item.symbol,
        (fetchedBySymbol.get(item.symbol) ?? []).filter(
          row => row.date >= selectedStart && row.date <= referenceSession,
        ),
      ]),
    )
    const primaryRows = rowsBySymbol.get(instrument.symbol) ?? []
    const primarySourceId = sourceIdFor(instrument.symbol)
    const sessionsByDate = new Map(sessions.map(session => [session.date, session]))
    const observedPrimary = primaryRows.map(row => asObservedBar(row, primarySourceId, sessionsByDate.get(row.date)))
    const completePrimary = observedPrimary.map(asDomainBar).filter((row): row is DomainResearchBar => row !== null)
    const normalizationMode =
      primaryRows.length > 0 && primaryRows.every(row => row.adjustedClose !== null)
        ? 'total_return_rebased'
        : 'split_only'
    const instrumentDomain: ResearchCalculationInput['instrument'] = {
      symbol: instrument.symbol,
      name: instrument.name,
      exchange: instrument.exchange,
      currency: instrument.currency,
      assetType: instrument.assetType.toLowerCase(),
    }
    const calculationSessions = sessions.filter(session => session.date >= selectedStart)
    const calculationInput: ResearchCalculationInput = {
      instrument: instrumentDomain,
      bars: completePrimary,
      observedBars: observedPrimary,
      sessions: calculationSessions,
      referenceSession,
      asOf: asOf.toISOString(),
      adjustmentMode: normalizationMode,
      sourceIds: [
        ...new Set(
          observedPrimary
            .flatMap(row => [row.priceSourceId, ...(row.volumeSourceId ? [row.volumeSourceId] : [])])
            .filter((value): value is string => value !== null),
        ),
      ],
    }
    const validation = validateResearchInput(calculationInput)
    let metrics: ReturnType<typeof calculateResearchMetrics> | null = null
    let levels: ReturnType<typeof deriveStructuralLevels> = []
    let relativeStrength: ReturnType<typeof calculateRelativeStrength> = []
    let score: ReturnType<typeof calculateDirectionScore> | null = null
    if (validation.valid) {
      const normalized =
        normalizationMode === 'total_return_rebased'
          ? [...normalizeResearchBars(calculationInput).bars]
          : completePrimary
      metrics = calculateResearchMetrics({ ...calculationInput, bars: normalized, adjustmentMode: normalizationMode })
      levels = deriveStructuralLevels(metrics)
      relativeStrength = symbols.slice(1).flatMap(symbol =>
        calculateRelativeStrength(
          completePrimary,
          (rowsBySymbol.get(symbol) ?? [])
            .map(row => asDomainBar(asObservedBar(row, sourceIdFor(symbol), sessionsByDate.get(row.date))))
            .filter((row): row is DomainResearchBar => row !== null),
          symbol,
          referenceSession,
        ),
      )
      const configuredComparisons = instrument.benchmarks.length === 3 ? instrument.benchmarks : undefined
      score = calculateDirectionScore(
        metrics,
        relativeStrength,
        configuredComparisons
          ? { relativeBenchmarks: configuredComparisons, threeMonthBenchmark: instrument.benchmarks[0] }
          : {},
      )
    }
    const nextThreeFutureSessions = !calendar.synthetic
      ? sessions
          .filter(
            session =>
              session.date > referenceSession && !session.isCompleted && Date.parse(session.closeAt) > asOf.getTime(),
          )
          .slice(0, 3)
      : []
    const validUntilSession =
      nextThreeFutureSessions.length === 3 ? (nextThreeFutureSessions.at(-1)?.date ?? null) : null
    const sourceRows = symbols.map(symbol =>
      sourceRecord(
        policyBySymbol.get(symbol)!,
        symbol,
        reads.find(item => item.symbol === symbol)!.read,
        rowsBySymbol.get(symbol) ?? [],
      ),
    )
    const calendarPolicy = synthetic
      ? createSourcePolicy({
          sourceId: calendar.sourceId,
          provider: `Offline synthetic calendar fixture (${calendar.sourceId})`,
          scope: 'Synthetic calendar rows used only for offline engineering tests.',
          basisUrl: calendar.basisUrl,
          checkedAt: calendar.verifiedAt,
          conditions: [
            'This fixture is not an official market calendar.',
            'Synthetic evidence cannot be used for a real report or publication.',
          ],
        })
      : (options.calendarPolicy ?? VERIFIED_US_EQUITY_CALENDAR_POLICY)
    const calendarSource = sourcePolicyToRecord(calendarPolicy, {
      requestedUrl: calendar.basisUrl,
      resolvedUrl: calendar.basisUrl,
      title: `${calendar.version} ${synthetic ? 'synthetic' : 'verified US equity'} session schedule`,
      publisher: synthetic ? calendarPolicy.provider : 'NYSE / Nasdaq official calendars',
      retrievedAt: now().toISOString(),
      dataAsOf: calendar.verifiedAt,
      readRange: `${calendar.coverageStart}..${calendar.coverageEnd}`,
      evidenceLocator: calendar.sourceId,
    })
    const official =
      synthetic || !options.officialSources?.length
        ? {
            evidence: [],
            sources: [],
            warnings:
              synthetic && options.officialSources?.length
                ? ['Live official-source retrieval is disabled for synthetic evidence.']
                : [],
          }
        : await collectOfficialResearchSources({
            symbol: instrument.symbol,
            asOf,
            sources: options.officialSources,
            fetcher: options.sourceFetcher ?? createSourceFetcher(),
          })
    let search = { status: 'SEARCH_NOT_CONFIGURED' as TavilySearchResponse['status'] }
    let searchSource: ResearchSourceRecord | null = null
    if (options.search && !synthetic) {
      const query = options.search.query(
        { symbol: instrument.symbol, name: instrument.name, exchange: instrument.exchange },
        asOf,
      )
      const result = await options.search.provider.search(query)
      search = { ...result, discoveryOnly: true } as typeof search
      if (result.status === 'READY') {
        searchSource = sourcePolicyToRecord(options.search.policy, {
          requestedUrl: 'https://api.tavily.com/search',
          resolvedUrl: 'https://api.tavily.com/search',
          title: `Discovery results for ${instrument.symbol}`,
          publisher: options.search.policy.provider,
          retrievedAt: result.retrievedAt,
          dataAsOf: null,
          readRange: `bounded query: ${result.query}`,
          evidenceLocator: 'discovery_only; original pages require direct retrieval',
        })
      }
    }
    const allSourceRows = [...sourceRows, calendarSource, ...official.sources, ...(searchSource ? [searchSource] : [])]
    const usedRowCount = primaryRows.length
    const fetchedRowCount = fetchedPrimary.length
    const missingSessions = validation.issues
      .filter(issue => issue.code === 'MISSING_EXPECTED_SESSION')
      .flatMap(issue => {
        const dates = issue.message.match(/\d{4}-\d{2}-\d{2}/gu) ?? []
        return dates
      })
    const allCompleteOhlc = observedPrimary.filter(
      row => row.open !== null && row.high !== null && row.low !== null && row.close !== null,
    ).length
    const recentVolumeRows = observedPrimary.slice(-21)
    const recentVolumeBasis = new Set(
      recentVolumeRows
        .filter(row => row.volume !== null && row.volumeSourceId !== null)
        .map(row => `${row.volumeSourceId}:${row.volumeBasis}`),
    )
    const manifest: ResearchEvidenceManifest = {
      referenceSession,
      asOf: asOf.toISOString(),
      displayTimezone,
      exchangeTimezone: 'America/New_York',
      calendarVersion: calendar.version,
      normalizationVersion: normalizationMode,
      targetSessions: 400,
      rowCount: usedRowCount,
      completeOhlcRows: allCompleteOhlc,
      closeRows: observedPrimary.filter(row => row.close !== null).length,
      volumeRows:
        recentVolumeBasis.size === 1
          ? recentVolumeRows.filter(row => row.volume !== null && row.volumeSourceId !== null).length
          : 0,
      missingSessions,
      warnings: [
        ...(synthetic ? ['Synthetic evidence is for offline engineering tests only.'] : []),
        ...(normalizationMode === 'split_only'
          ? ['Adjusted close is incomplete; cash-dividend adjustment is unavailable.']
          : []),
        ...(targetSessions.length < 400
          ? [`Only ${targetSessions.length} verified completed sessions were available; target is 400.`]
          : []),
        ...(fetchedRowCount > usedRowCount
          ? [
              `Fetched ${fetchedRowCount} rows; used ${usedRowCount} rows within the last ${targetSessions.length} verified completed sessions; truncated ${fetchedRowCount - usedRowCount} rows.`,
            ]
          : []),
        ...official.warnings,
        ...validation.issues.map(issue => issue.message),
      ],
      sourceIds: [...new Set(allSourceRows.map(source => source.sourceId))],
      synthetic,
    }
    return {
      manifest,
      bars: primaryRows.map(row => toEvidenceBar(row, primarySourceId)) as ResearchEvidencePreparation['bars'],
      sources: allSourceRows,
      metrics: metrics
        ? {
            ...metricsPayload(metrics, levels, score!, relativeStrength),
            validation: {
              valid: validation.valid,
              quality: validation.quality,
              issues: validation.issues,
              counts: validation.counts,
              gates: validation.gates,
            },
          }
        : {
            calculatorVersion: 'ts-research-calculator-1.0.0',
            validation: {
              valid: validation.valid,
              quality: validation.quality,
              issues: validation.issues,
              counts: validation.counts,
              gates: validation.gates,
            },
            unavailable: 'Evidence validation failed; calculations are withheld.',
          },
      candidates: {
        levels,
        directionScore: score,
        tradePlans: deriveTradePlanCandidates(
          levels,
          metrics
            ? { referenceSession, currentClose: metrics.latest.close, atr14: metrics.latest.atr14, validUntilSession }
            : undefined,
        ),
        search,
        officialEvidence: withUnconfiguredOfficialSourceRoles(official.evidence),
        marketData: {
          fetched: {
            rows: fetchedRowCount,
            firstDate: fetchedPrimary[0]?.date ?? null,
            lastDate: fetchedPrimary.at(-1)?.date ?? null,
          },
          used: {
            rows: usedRowCount,
            firstDate: primaryRows[0]?.date ?? null,
            lastDate: primaryRows.at(-1)?.date ?? null,
            targetSessions: targetSessions.length,
          },
          truncatedRows: Math.max(0, fetchedRowCount - usedRowCount),
        },
        sourcePolicies: [
          ...symbols.map(symbol => sourcePolicySnapshot(policyBySymbol.get(symbol)!)),
          sourcePolicySnapshot(calendarPolicy),
          ...(options.officialSources ?? []).map(source => sourcePolicySnapshot(source.policy)),
          ...(options.search ? [sourcePolicySnapshot(options.search.policy)] : []),
        ],
      },
      qa: qaFromValidation(validation, synthetic),
    }
  }
}

export const createResearchEvidenceProvider = createYahooResearchEvidenceProvider
