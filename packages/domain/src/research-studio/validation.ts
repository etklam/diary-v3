import type {
  GateResult,
  ResearchBar,
  ResearchCalculationInput,
  ResearchGateId,
  ResearchQuality,
  ResearchSession,
  ResearchValidation,
  ValidationIssue,
  ValidationStatus,
} from './types.js'

export function finitePositive(value: number | null | undefined): value is number {
  return value !== null && value !== undefined && Number.isFinite(value) && value > 0
}

export function finiteNonNegative(value: number | null | undefined): value is number {
  return value !== null && value !== undefined && Number.isFinite(value) && value >= 0
}

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

export function sortBars<T extends { date: string }>(bars: readonly T[]): T[] {
  return [...bars].sort((a, b) => a.date.localeCompare(b.date))
}

export function isIsoInstant(value: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:?\d{2})$/u.test(value) &&
    !Number.isNaN(Date.parse(value))
  )
}

export function latestCompletedSession(sessions: readonly ResearchSession[], asOf: string): string | null {
  const asOfTime = Date.parse(asOf)
  return (
    sessions
      .filter(
        session =>
          session.isCompleted &&
          isIsoDate(session.date) &&
          isIsoInstant(session.closeAt) &&
          Date.parse(session.closeAt) <= asOfTime &&
          session.date <= asOf.slice(0, 10),
      )
      .map(session => session.date)
      .sort()
      .at(-1) ?? null
  )
}

export function countCompletedWeeks(
  bars: readonly Pick<ResearchBar, 'date' | 'isComplete'>[],
  sessionsByDate: ReadonlyMap<string, ResearchSession>,
): number {
  const rowsByWeek = new Map<string, Set<string>>()
  for (const bar of bars) {
    if (bar.isComplete === false || !sessionsByDate.has(bar.date)) continue
    const week = isoWeekKey(bar.date)
    const dates = rowsByWeek.get(week) ?? new Set<string>()
    dates.add(bar.date)
    rowsByWeek.set(week, dates)
  }
  let count = 0
  for (const [week, dates] of rowsByWeek) {
    const expected = [...sessionsByDate.values()].filter(
      session => session.isCompleted && isoWeekKey(session.date) === week,
    )
    const last = expected
      .map(session => session.date)
      .sort()
      .at(-1)
    if (
      expected.length > 0 &&
      expected.every(session => dates.has(session.date)) &&
      last &&
      sessionsByDate.get(last)?.isWeekFinal === true
    )
      count += 1
  }
  return count
}

export function isoWeekKey(date: string): string {
  const day = new Date(`${date}T00:00:00Z`)
  const dayNumber = (day.getUTCDay() + 6) % 7
  day.setUTCDate(day.getUTCDate() - dayNumber + 3)
  const year = day.getUTCFullYear()
  const firstThursday = new Date(Date.UTC(year, 0, 4))
  const firstDayNumber = (firstThursday.getUTCDay() + 6) % 7
  firstThursday.setUTCDate(firstThursday.getUTCDate() - firstDayNumber + 3)
  const week = 1 + Math.round((day.getTime() - firstThursday.getTime()) / 604800000)
  return `${year}-W${String(week).padStart(2, '0')}`
}

export function validateResearchInput(input: ResearchCalculationInput): ResearchValidation {
  const issues: ValidationIssue[] = []
  const sorted = sortBars(input.observedBars ?? input.bars)
  const sessionsByDate = new Map(input.sessions.map(session => [session.date, session]))
  const latestSession = latestCompletedSession(input.sessions, input.asOf)
  const sourceIds = new Set([
    ...(input.sourceIds ?? []),
    ...(input.sourceRegistry ?? []).map(source => source.sourceId),
  ])

  if (
    !input.instrument.symbol ||
    !input.instrument.name ||
    !input.instrument.exchange ||
    input.instrument.currency !== 'USD'
  ) {
    issues.push({
      code: 'IDENTITY_INVALID',
      message: 'Instrument identity, exchange, or USD currency is incomplete.',
      severity: 'error',
    })
  }
  if (!['equity', 'etf'].includes(input.instrument.assetType)) {
    issues.push({
      code: 'ASSET_TYPE_UNSUPPORTED',
      message: 'Only equity and ETF instruments are supported.',
      severity: 'error',
    })
  }
  if (!isIsoDate(input.referenceSession) || !isIsoInstant(input.asOf)) {
    issues.push({
      code: 'DATE_INVALID',
      message: 'Reference session and as-of must use ISO dates/timestamps.',
      severity: 'error',
    })
  }
  if (input.sessions.length !== sessionsByDate.size) {
    issues.push({
      code: 'DUPLICATE_SESSIONS',
      message: 'The session calendar contains duplicate dates.',
      severity: 'error',
    })
  }
  for (const session of input.sessions) {
    if (!isIsoDate(session.date) || !isIsoInstant(session.closeAt)) {
      issues.push({
        code: 'SESSION_TIMESTAMP_INVALID',
        message: 'Session date or close timestamp is invalid.',
        date: session.date,
        severity: 'error',
      })
    } else if (
      isIsoInstant(input.asOf) &&
      session.isCompleted &&
      Date.parse(session.closeAt) > Date.parse(input.asOf)
    ) {
      issues.push({
        code: 'SESSION_AFTER_AS_OF',
        message: 'A session marked in the calendar occurs after as-of.',
        date: session.date,
        severity: 'error',
      })
    }
    if (
      !session.isCompleted &&
      isIsoInstant(session.closeAt) &&
      isIsoInstant(input.asOf) &&
      Date.parse(session.closeAt) <= Date.parse(input.asOf)
    ) {
      issues.push({
        code: 'SESSION_COMPLETION_MISMATCH',
        message: 'A past session close is marked incomplete in the verified calendar.',
        date: session.date,
        severity: 'error',
      })
    }
  }
  if (latestSession !== null && input.referenceSession !== latestSession) {
    issues.push({
      code: 'REFERENCE_NOT_LATEST',
      message: 'Reference session is not the latest completed session.',
      severity: 'error',
    })
  }
  if (sorted.length === 0) {
    issues.push({ code: 'NO_BARS', message: 'No canonical bars were supplied.', severity: 'error' })
  }

  const duplicateDates = new Set<string>()
  const seenDates = new Set<string>()
  let completeOhlc = 0
  let closeCount = 0
  const recentRows = sorted.slice(-150)
  const recentVolumeRows = sorted.slice(-21)
  const recentVolumePairs = new Set<string>()
  let recentVolume = 0
  for (const bar of sorted) {
    if (seenDates.has(bar.date)) duplicateDates.add(bar.date)
    seenDates.add(bar.date)
    const session = sessionsByDate.get(bar.date)
    if (!isIsoDate(bar.date) || !session) {
      issues.push({
        code: 'SESSION_UNKNOWN',
        message: 'Bar date is not present in the verified session calendar.',
        date: bar.date,
        severity: 'error',
      })
    }
    if (bar.symbol !== input.instrument.symbol) {
      issues.push({
        code: 'IDENTITY_MISMATCH',
        message: 'Bar symbol does not match instrument profile.',
        date: bar.date,
        severity: 'error',
      })
    }
    if (bar.session !== 'regular_close' || bar.isComplete === false || session?.isCompleted !== true) {
      issues.push({
        code: 'INCOMPLETE_SESSION',
        message: 'Only completed regular daily bars are eligible for calculation.',
        date: bar.date,
        severity: 'error',
      })
    }
    if (bar.date > input.referenceSession) {
      issues.push({
        code: 'BAR_AFTER_REFERENCE',
        message: 'A bar after the reference session cannot enter the calculation window.',
        date: bar.date,
        severity: 'error',
      })
    }
    if (bar.dataAsOf !== null && !isIsoInstant(bar.dataAsOf)) {
      issues.push({
        code: 'BAR_TIMESTAMP_INVALID',
        message: 'Data-as-of timestamp is invalid.',
        date: bar.date,
        severity: 'error',
      })
    }
    if (bar.retrievedAt !== null && !isIsoInstant(bar.retrievedAt)) {
      issues.push({
        code: 'BAR_TIMESTAMP_INVALID',
        message: 'Retrieval timestamp is invalid.',
        date: bar.date,
        severity: 'error',
      })
    }
    if (bar.isWeekFinal === true && session?.isWeekFinal !== true) {
      issues.push({
        code: 'WEEK_FINAL_MISMATCH',
        message: 'A bar cannot mark a week final when the verified calendar does not.',
        date: bar.date,
        severity: 'error',
      })
    }
    if (!finitePositive(bar.close)) {
      issues.push({
        code: 'CLOSE_INVALID',
        message: 'Close must be positive and finite.',
        date: bar.date,
        severity: 'error',
      })
    } else {
      closeCount += 1
    }
    const ohlcValid =
      finitePositive(bar.open) &&
      finitePositive(bar.high) &&
      finitePositive(bar.low) &&
      finitePositive(bar.close) &&
      bar.low <= bar.open &&
      bar.low <= bar.close &&
      bar.high >= bar.open &&
      bar.high >= bar.close &&
      bar.high >= bar.low
    if (ohlcValid && recentRows.includes(bar)) completeOhlc += 1
    else if (bar.open !== null && bar.high !== null && bar.low !== null && !ohlcValid) {
      issues.push({
        code: 'OHLC_INVALID',
        message: 'OHLC ordering or positivity is invalid.',
        date: bar.date,
        severity: 'error',
      })
    } else if (recentRows.includes(bar)) {
      issues.push({
        code: 'RECENT_OHLC_MISSING',
        message: 'A recent row is missing one or more OHLC fields.',
        date: bar.date,
        severity: 'warning',
      })
    }
    if (bar.volume !== null && !finiteNonNegative(bar.volume)) {
      issues.push({
        code: 'VOLUME_INVALID',
        message: 'Volume must be null or non-negative.',
        date: bar.date,
        severity: 'error',
      })
    } else if (bar.volume !== null && bar.volumeSourceId && bar.volumeBasis && recentVolumeRows.includes(bar)) {
      recentVolume += 1
      recentVolumePairs.add(`${bar.volumeSourceId}\u0000${bar.volumeBasis}`)
    }
    if (!bar.priceSourceId || !sourceIds.has(bar.priceSourceId)) {
      issues.push({
        code: 'PRICE_SOURCE_MISSING',
        message: 'Price source is not in the source registry.',
        date: bar.date,
        severity: 'error',
      })
    }
    if (bar.volume !== null && bar.volumeSourceId && !sourceIds.has(bar.volumeSourceId)) {
      issues.push({
        code: 'VOLUME_SOURCE_MISSING',
        message: 'Volume source is not in the source registry.',
        date: bar.date,
        severity: 'error',
      })
    }
  }
  if (duplicateDates.size > 0) {
    issues.push({
      code: 'DUPLICATE_DATES',
      message: `Duplicate canonical dates: ${[...duplicateDates].join(', ')}`,
      severity: 'error',
    })
  }
  const expectedSessions = input.sessions.filter(
    session =>
      session.isCompleted &&
      session.date >= (sorted[0]?.date ?? input.referenceSession) &&
      session.date <= input.referenceSession,
  )
  const missingExpected = expectedSessions.filter(session => !seenDates.has(session.date)).map(session => session.date)
  if (missingExpected.length > 0) {
    issues.push({
      code: 'MISSING_EXPECTED_SESSION',
      message: `Missing ${missingExpected.length} completed session row(s): ${missingExpected.join(', ')}.`,
      severity: 'error',
    })
  }
  const latestObserved = sorted.at(-1)
  if (!latestObserved || latestObserved.date !== input.referenceSession) {
    issues.push({
      code: 'REFERENCE_BAR_MISSING',
      message: 'The latest observed daily row must match the reference session.',
      date: input.referenceSession,
      severity: 'error',
    })
  }
  if (recentVolumePairs.size > 1) {
    issues.push({
      code: 'VOLUME_BASIS_MISMATCH',
      message: 'The recent volume window mixes source or basis.',
      severity: 'error',
    })
  }
  for (let index = 1; index < sorted.length; index += 1) {
    const previous = sorted[index - 1]
    const current = sorted[index]
    if (
      previous &&
      current &&
      finitePositive(previous.close) &&
      finitePositive(current.close) &&
      Math.abs(current.close / previous.close - 1) > 0.25
    ) {
      issues.push({
        code: 'OUTLIER_REVIEW',
        message: 'A daily close move exceeds 25% and requires corporate-action review.',
        date: current.date,
        severity: 'warning',
      })
    }
  }
  if (input.adjustmentMode === 'total_return_rebased' && sorted.some(bar => !finitePositive(bar.adjClose))) {
    issues.push({
      code: 'ADJUSTED_CLOSE_MISSING',
      message: 'Total-return rebasing requires an adjusted close for every bar.',
      severity: 'error',
    })
  }
  if (input.adjustmentMode === 'split_only') {
    issues.push({
      code: 'SPLIT_ONLY_LIMITATION',
      message: 'Cash-dividend adjustment is unavailable; results are LIMITED.',
      severity: 'warning',
    })
  }

  const counts = {
    rows: sorted.length,
    closes: closeCount,
    completeOhlc,
    recentVolume: recentVolumePairs.size > 1 ? 0 : recentVolume,
    completedWeeks: countCompletedWeeks(sorted, sessionsByDate),
  }
  if (counts.closes < 260)
    issues.push({ code: 'CLOSE_SAMPLE_SHORT', message: 'Fewer than 260 closes are available.', severity: 'warning' })
  if (counts.completeOhlc < 150)
    issues.push({
      code: 'OHLC_SAMPLE_SHORT',
      message: 'Fewer than 150 complete recent OHLC bars are available.',
      severity: 'warning',
    })
  if (counts.recentVolume < 21)
    issues.push({
      code: 'VOLUME_SAMPLE_SHORT',
      message: 'Fewer than 21 recent same-basis volume observations are available.',
      severity: 'warning',
    })
  if (counts.completedWeeks < 34)
    issues.push({
      code: 'WEEK_SAMPLE_SHORT',
      message: 'Fewer than 34 completed weeks are available.',
      severity: 'warning',
    })

  const errorCodes = new Set(issues.filter(issue => issue.severity === 'error').map(issue => issue.code))
  const stale = errorCodes.has('REFERENCE_NOT_LATEST')
  const quality: ResearchQuality =
    errorCodes.size > 0 && !stale
      ? 'FAILED'
      : stale
        ? 'STALE'
        : input.adjustmentMode === 'split_only' || issues.some(issue => issue.severity === 'warning')
          ? 'LIMITED'
          : 'FULL'
  const gate = (
    gateId: ResearchGateId,
    status: ValidationStatus,
    evidence: readonly string[],
    fixOrLimitation: string | null,
  ): GateResult => ({ gateId, status, evidence, fixOrLimitation })
  const has = (codes: readonly string[]) =>
    issues.some(issue => codes.includes(issue.code) && issue.severity === 'error')
  const gates: GateResult[] = [
    gate(
      'G01',
      has(['IDENTITY_INVALID', 'IDENTITY_MISMATCH', 'ASSET_TYPE_UNSUPPORTED']) ? 'FAIL' : 'PASS',
      ['instrument', 'canonical bars'],
      'Verify name, ticker, exchange, USD, and asset type.',
    ),
    gate(
      'G02',
      has(['DATE_INVALID', 'REFERENCE_NOT_LATEST', 'REFERENCE_BAR_MISSING']) ? 'FAIL' : 'PASS',
      ['referenceSession', 'session calendar'],
      has(['REFERENCE_NOT_LATEST', 'REFERENCE_BAR_MISSING'])
        ? 'Use the latest completed regular session and its observed row.'
        : null,
    ),
    gate(
      'G03',
      has([
        'NO_BARS',
        'CLOSE_INVALID',
        'DUPLICATE_DATES',
        'OHLC_INVALID',
        'DUPLICATE_SESSIONS',
        'MISSING_EXPECTED_SESSION',
        'BAR_AFTER_REFERENCE',
        'VOLUME_INVALID',
        'VOLUME_BASIS_MISMATCH',
        'PRICE_SOURCE_MISSING',
        'VOLUME_SOURCE_MISSING',
      ])
        ? 'FAIL'
        : 'PASS',
      ['canonical bars', 'session calendar'],
      'Resolve missing, duplicate, invalid, or conflicting daily rows.',
    ),
    gate(
      'G04',
      has(['ADJUSTED_CLOSE_MISSING']) ? 'FAIL' : input.adjustmentMode === 'split_only' ? 'WARN' : 'PASS',
      ['adjustmentMode', 'adjClose'],
      input.adjustmentMode === 'split_only' ? 'Cash-dividend adjustment is unavailable.' : null,
    ),
    gate(
      'G05',
      counts.closes < 260 || counts.completeOhlc < 150 || counts.recentVolume < 21 || counts.completedWeeks < 34
        ? 'WARN'
        : 'PASS',
      ['sample counts', 'calculatorVersion'],
      counts.closes < 200 ? 'SMA200 remains N/A.' : 'Full-sample thresholds are not met.',
    ),
    gate(
      'G06',
      has([
        'INCOMPLETE_SESSION',
        'SESSION_UNKNOWN',
        'SESSION_AFTER_AS_OF',
        'SESSION_COMPLETION_MISMATCH',
        'WEEK_FINAL_MISMATCH',
        'SESSION_TIMESTAMP_INVALID',
        'BAR_TIMESTAMP_INVALID',
      ])
        ? 'FAIL'
        : 'PASS',
      ['session calendar', 'bar.session'],
      'Use only completed regular sessions from the verified calendar.',
    ),
    gate('G07', 'N/A', ['structural levels', 'trade plans'], 'Checked when trade plans are derived.'),
    gate('G08', 'N/A', ['events'], 'Event timing is owned by the evidence module.'),
    gate('G09', 'N/A', ['source registry', 'claim records'], 'Citation support is owned by the QA module.'),
    gate('G10', 'N/A', ['report revision'], 'Cross-section contradiction checks are owned by the QA module.'),
  ]
  return { valid: errorCodes.size === 0, quality, issues, gates, counts }
}
