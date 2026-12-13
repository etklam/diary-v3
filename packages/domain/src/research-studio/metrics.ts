import { emaSeries, percentChange, rmaSeries, smaSeries, valid, type NullableNumber } from '../indicator-math.js'
import { RESEARCH_CALCULATOR_VERSION } from './method-bundle.js'
import { ResearchNormalizationError } from './normalization.js'
import { finiteNonNegative, finitePositive, isoWeekKey, sortBars } from './validation.js'
import type {
  AdjustmentMode,
  CompletedWeek,
  ConfirmedPivot,
  IndicatorSnapshot,
  PriceGap,
  RelativeReturnWindow,
  ResearchBar,
  ResearchCalculationInput,
  ResearchMetrics,
  ResearchSession,
} from './types.js'

function slope(values: readonly NullableNumber[], lookback: number, index: number): number | null {
  if (index < lookback) return null
  return percentChange(values[index] ?? null, values[index - lookback] ?? null)
}

function maxValid(values: readonly number[]): number | null {
  return values.length ? Math.max(...values) : null
}

function minValid(values: readonly number[]): number | null {
  return values.length ? Math.min(...values) : null
}

function latestValue(values: readonly NullableNumber[]): number | null {
  return values.at(-1) ?? null
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
}

function subtractCalendarMonths(date: string, months: number): string {
  const value = new Date(`${date}T00:00:00Z`)
  const year = value.getUTCFullYear()
  const month = value.getUTCMonth() - months
  const day = Math.min(value.getUTCDate(), daysInMonth(year, month))
  const target = new Date(Date.UTC(year, month, day))
  return target.toISOString().slice(0, 10)
}

function completedWeekBars(bars: readonly ResearchBar[], sessions: readonly ResearchSession[]): CompletedWeek[] {
  const sessionsByDate = new Map(sessions.map(session => [session.date, session]))
  const grouped = new Map<string, ResearchBar[]>()
  for (const bar of bars) {
    const group = grouped.get(isoWeekKey(bar.date)) ?? []
    group.push(bar)
    grouped.set(isoWeekKey(bar.date), group)
  }
  const output: CompletedWeek[] = []
  for (const [week, group] of [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const rows = [...group].sort((a, b) => a.date.localeCompare(b.date))
    const last = rows.at(-1)
    const expectedDates = sessions
      .filter(session => session.isCompleted && isoWeekKey(session.date) === week)
      .map(session => session.date)
    const rowDates = new Set(rows.map(row => row.date))
    if (
      !last ||
      sessions.length === 0 ||
      expectedDates.length === 0 ||
      expectedDates.some(date => !rowDates.has(date)) ||
      sessionsByDate.get(last.date)?.isWeekFinal !== true
    )
      continue
    const volumes = rows.map(row => row.volume)
    const allOpen = rows.every(row => finitePositive(row.open))
    const allHigh = rows.every(row => finitePositive(row.high))
    const allLow = rows.every(row => finitePositive(row.low))
    output.push({
      week,
      startDate: rows[0]?.date ?? last.date,
      endDate: last.date,
      open: allOpen ? (rows[0]?.open ?? null) : null,
      high: allHigh ? maxValid(rows.map(row => row.high).filter((value): value is number => value !== null)) : null,
      low: allLow ? minValid(rows.map(row => row.low).filter((value): value is number => value !== null)) : null,
      close: last.close,
      volume: volumes.every((volume): volume is number => finiteNonNegative(volume))
        ? volumes.reduce((sum, volume) => sum + volume, 0)
        : null,
      isWeekFinal: true,
    })
  }
  return output
}

function makeIndicatorBars(bars: readonly ResearchBar[], mode: AdjustmentMode): ResearchBar[] {
  return bars.map(bar => ({ ...bar, adjustmentBasis: mode }))
}

function buildTr(bars: readonly ResearchBar[]): NullableNumber[] {
  return bars.map((bar, index) => {
    const previous = bars[index - 1]
    if (!previous || !finitePositive(bar.high) || !finitePositive(bar.low) || !finitePositive(previous.close))
      return null
    return Math.max(bar.high - bar.low, Math.abs(bar.high - previous.close), Math.abs(bar.low - previous.close))
  })
}

function buildDmi(bars: readonly ResearchBar[], tr: readonly NullableNumber[]) {
  const plusDm: NullableNumber[] = Array.from({ length: bars.length }, () => null)
  const minusDm: NullableNumber[] = Array.from({ length: bars.length }, () => null)
  for (let index = 1; index < bars.length; index += 1) {
    const current = bars[index]
    const previous = bars[index - 1]
    if (
      !current ||
      !previous ||
      !finitePositive(current.high) ||
      !finitePositive(current.low) ||
      !finitePositive(previous.high) ||
      !finitePositive(previous.low)
    )
      continue
    const up = current.high - previous.high
    const down = previous.low - current.low
    plusDm[index] = up > down && up > 0 ? up : 0
    minusDm[index] = down > up && down > 0 ? down : 0
  }
  const plusSmoothed = rmaSeries(plusDm, 14)
  const minusSmoothed = rmaSeries(minusDm, 14)
  const smoothedTr = rmaSeries(tr, 14)
  const plusDi = plusSmoothed.map((value, index) => {
    const denominator = smoothedTr[index] ?? null
    return valid(value) && valid(denominator) ? (denominator === 0 ? 0 : (100 * value) / denominator) : null
  })
  const minusDi = minusSmoothed.map((value, index) => {
    const denominator = smoothedTr[index] ?? null
    return valid(value) && valid(denominator) ? (denominator === 0 ? 0 : (100 * value) / denominator) : null
  })
  const dx = plusDi.map((plus, index) => {
    const minus = minusDi[index] ?? null
    if (!valid(plus) || !valid(minus)) return null
    const sum = plus + minus
    return sum === 0 ? 0 : (100 * Math.abs(plus - minus)) / sum
  })
  return { plusDm, minusDm, plusDi, minusDi, dx, adx: rmaSeries(dx, 14) }
}

export function findConfirmedPivots(
  bars: readonly ResearchBar[],
  rsi14: readonly NullableNumber[] = [],
  macd: readonly NullableNumber[] = [],
): ConfirmedPivot[] {
  const pivots: ConfirmedPivot[] = []
  for (let index = 2; index < bars.length - 2; index += 1) {
    const center = bars[index]
    const left = bars.slice(index - 2, index)
    const right = bars.slice(index + 1, index + 3)
    if (
      !center ||
      left.length !== 2 ||
      right.length !== 2 ||
      ![center, ...left, ...right].every(bar => finitePositive(bar.high) && finitePositive(bar.low))
    )
      continue
    const centerHigh = center.high!
    const centerLow = center.low!
    const leftHigh = left.map(bar => bar.high!).filter(Number.isFinite)
    const rightHigh = right.map(bar => bar.high!).filter(Number.isFinite)
    const leftLow = left.map(bar => bar.low!).filter(Number.isFinite)
    const rightLow = right.map(bar => bar.low!).filter(Number.isFinite)
    const pivotHigh = centerHigh >= Math.max(...leftHigh) && centerHigh > Math.max(...rightHigh)
    const pivotLow = centerLow <= Math.min(...leftLow) && centerLow < Math.min(...rightLow)
    if (pivotHigh)
      pivots.push({
        type: 'high',
        date: center.date,
        confirmedOn: bars[index + 2]?.date ?? center.date,
        price: centerHigh,
        index,
        rsi14: rsi14[index] ?? null,
        macd: macd[index] ?? null,
      })
    if (pivotLow)
      pivots.push({
        type: 'low',
        date: center.date,
        confirmedOn: bars[index + 2]?.date ?? center.date,
        price: centerLow,
        index,
        rsi14: rsi14[index] ?? null,
        macd: macd[index] ?? null,
      })
  }
  return pivots
}

export function findGaps(bars: readonly ResearchBar[], limit = 120): PriceGap[] {
  const start = Math.max(1, bars.length - limit)
  const gaps: PriceGap[] = []
  for (let index = start; index < bars.length; index += 1) {
    const previous = bars[index - 1]
    const current = bars[index]
    if (
      !previous ||
      !current ||
      !finitePositive(previous.high) ||
      !finitePositive(previous.low) ||
      !finitePositive(current.high) ||
      !finitePositive(current.low)
    )
      continue
    let type: 'up' | 'down' | null = null
    let lower = 0
    let upper = 0
    if (current.low > previous.high) {
      type = 'up'
      lower = previous.high
      upper = current.low
    } else if (current.high < previous.low) {
      type = 'down'
      lower = current.high
      upper = previous.low
    }
    if (!type) continue
    let status: PriceGap['status'] = 'open'
    for (const later of bars.slice(index + 1)) {
      const penetration = type === 'up' ? later.low : later.high
      if (!finitePositive(penetration)) continue
      if (type === 'up') {
        if (penetration <= lower) status = 'filled'
        else if (penetration < upper && status === 'open') status = 'partial'
      } else if (penetration >= upper) status = 'filled'
      else if (penetration > lower && status === 'open') status = 'partial'
    }
    gaps.push({ type, date: current.date, index, lower, upper, status, basis: 'indicator_ohlc' })
  }
  return gaps
}

export function calculateResearchMetrics(
  input:
    | ResearchCalculationInput
    | {
        bars: readonly ResearchBar[]
        referenceSession?: string
        adjustmentMode?: AdjustmentMode
        sessions?: readonly ResearchSession[]
      },
): ResearchMetrics {
  const bars = sortBars(input.bars)
  if (bars.length === 0) throw new ResearchNormalizationError('NO_BARS', 'At least one canonical bar is required.')
  const mode = input.adjustmentMode ?? 'split_only'
  const referenceSession = input.referenceSession ?? bars.at(-1)?.date ?? ''
  const indicatorBars = makeIndicatorBars(bars, mode)
  const closes = indicatorBars.map(bar => bar.close)
  const ema10 = emaSeries(closes, 10)
  const ema20 = emaSeries(closes, 20)
  const sma10 = smaSeries(closes, 10)
  const sma50 = smaSeries(closes, 50)
  const sma200 = smaSeries(closes, 200)
  const ema12 = emaSeries(closes, 12)
  const ema26 = emaSeries(closes, 26)
  const rsi14 = calculateRsi14(closes)
  const macd = ema12.map((value, index) =>
    valid(value) && valid(ema26[index] ?? null) ? value - (ema26[index] as number) : null,
  )
  const macdSignal = emaSeries(macd, 9)
  const macdHistogram = macd.map((value, index) =>
    valid(value) && valid(macdSignal[index] ?? null) ? value - (macdSignal[index] as number) : null,
  )
  const tr = buildTr(indicatorBars)
  const smoothedTr = rmaSeries(tr, 14)
  const atr14 = smoothedTr
  const dmi = buildDmi(indicatorBars, tr)
  const bollingerMid = smaSeries(closes, 20)
  const bollingerUpper: NullableNumber[] = Array.from({ length: closes.length }, () => null)
  const bollingerLower: NullableNumber[] = Array.from({ length: closes.length }, () => null)
  const bollingerWidthPct: NullableNumber[] = Array.from({ length: closes.length }, () => null)
  for (let index = 19; index < closes.length; index += 1) {
    const window = closes.slice(index - 19, index + 1)
    const mid = bollingerMid[index] ?? null
    if (!valid(mid) || window.some(value => !Number.isFinite(value))) continue
    const std = Math.sqrt(window.reduce((sum, value) => sum + (value - mid) ** 2, 0) / 20)
    bollingerUpper[index] = mid + 2 * std
    bollingerLower[index] = mid - 2 * std
    bollingerWidthPct[index] = mid === 0 ? null : (100 * (2 * 2 * std)) / mid
  }
  const priorVolumeMean20: NullableNumber[] = Array.from({ length: indicatorBars.length }, () => null)
  const rvol20: NullableNumber[] = Array.from({ length: indicatorBars.length }, () => null)
  for (let index = 20; index < indicatorBars.length; index += 1) {
    const priorBars = indicatorBars.slice(index - 20, index)
    const prior = priorBars.map(bar => bar.volume)
    const firstSource = priorBars[0]?.volumeSourceId ?? null
    const firstBasis = priorBars[0]?.volumeBasis ?? null
    const sameVolumeBasis =
      firstSource !== null &&
      firstBasis !== null &&
      priorBars.every(bar => bar.volumeSourceId === firstSource && bar.volumeBasis === firstBasis)
    if (
      prior.length === 20 &&
      sameVolumeBasis &&
      prior.every((volume): volume is number => finiteNonNegative(volume))
    ) {
      const mean = prior.reduce((sum, volume) => sum + volume, 0) / 20
      priorVolumeMean20[index] = mean
      const currentVolume = indicatorBars[index]?.volume
      rvol20[index] =
        mean === 0 ||
        currentVolume === null ||
        currentVolume === undefined ||
        indicatorBars[index]?.volumeSourceId !== firstSource ||
        indicatorBars[index]?.volumeBasis !== firstBasis
          ? null
          : currentVolume / mean
    }
  }
  const highLowMean5: NullableNumber[] = Array.from({ length: indicatorBars.length }, () => null)
  const highLowMean20: NullableNumber[] = Array.from({ length: indicatorBars.length }, () => null)
  for (let index = 0; index < indicatorBars.length; index += 1) {
    for (const [period, result] of [
      [5, highLowMean5],
      [20, highLowMean20],
    ] as const) {
      if (index < period - 1) continue
      const window = indicatorBars.slice(index - period + 1, index + 1)
      if (window.every(bar => finitePositive(bar.high) && finitePositive(bar.low)))
        result[index] = window.reduce((sum, bar) => sum + bar.high! - bar.low!, 0) / period
    }
  }
  const weeks = completedWeekBars(indicatorBars, input.sessions ?? [])
  const weekCloses = weeks.map(week => week.close)
  const weekSma30 = smaSeries(weekCloses, 30)
  const pivots = findConfirmedPivots(indicatorBars, rsi14, macd)
  const gaps = findGaps(indicatorBars)
  const lastIndex = indicatorBars.length - 1
  const latest: IndicatorSnapshot = {
    close: indicatorBars[lastIndex]?.close ?? 0,
    ema10: latestValue(ema10),
    ema20: latestValue(ema20),
    sma50: latestValue(sma50),
    sma200: latestValue(sma200),
    sma30Week: latestValue(weekSma30),
    sma10Slope5Pct: slope(sma10, 5, lastIndex),
    ema10Slope5Pct: slope(ema10, 5, lastIndex),
    ema20Slope5Pct: slope(ema20, 5, lastIndex),
    sma50Slope5Pct: slope(sma50, 5, lastIndex),
    sma200Slope20Pct: slope(sma200, 20, lastIndex),
    rsi14: latestValue(rsi14),
    macd: latestValue(macd),
    macdSignal: latestValue(macdSignal),
    macdHistogram: latestValue(macdHistogram),
    atr14: latestValue(atr14),
    atrPct:
      valid(latestValue(atr14)) && (closes[lastIndex] ?? 0) !== 0
        ? (100 * (latestValue(atr14) as number)) / (closes[lastIndex] ?? 0)
        : null,
    plusDi14: latestValue(dmi.plusDi),
    minusDi14: latestValue(dmi.minusDi),
    adx14: latestValue(dmi.adx),
    bollingerMid: latestValue(bollingerMid),
    bollingerUpper: latestValue(bollingerUpper),
    bollingerLower: latestValue(bollingerLower),
    bollingerWidthPct: latestValue(bollingerWidthPct),
    rvol20: latestValue(rvol20),
  }
  return {
    calculatorVersion: RESEARCH_CALCULATOR_VERSION,
    symbol: indicatorBars[0]?.symbol ?? '',
    referenceSession,
    adjustmentMode: mode,
    bars,
    closes,
    indicatorOhlc: indicatorBars,
    ema10,
    ema20,
    sma50,
    sma200,
    ema12,
    ema26,
    rsi14,
    macd,
    macdSignal,
    macdHistogram,
    tr,
    atr14,
    plusDm14: dmi.plusDm,
    minusDm14: dmi.minusDm,
    plusDi14: dmi.plusDi,
    minusDi14: dmi.minusDi,
    dx14: dmi.dx,
    adx14: dmi.adx,
    bollingerMid,
    bollingerUpper,
    bollingerLower,
    bollingerWidthPct,
    priorVolumeMean20,
    rvol20,
    highLowMean5,
    highLowMean20,
    completedWeeks: weeks,
    weekSma30,
    pivots,
    gaps,
    latest,
    warnings: mode === 'split_only' ? ['split_only: cash-dividend adjustment is unavailable.'] : [],
  }
}

/**
 * RSI14 over Wilder's RMA, per the v1 indicator contract: the first value lands
 * on the fifteenth close, and a zero average gain or loss resolves to 0, 100 or
 * 50 rather than dividing by zero.
 */
export function calculateRsi14(closes: readonly number[]): NullableNumber[] {
  const change = (close: number, index: number, direction: 1 | -1) =>
    index === 0 ? null : Math.max((close - (closes[index - 1] ?? close)) * direction, 0)
  const avgGain = rmaSeries(
    closes.map((close, index) => change(close, index, 1)),
    14,
  )
  const avgLoss = rmaSeries(
    closes.map((close, index) => change(close, index, -1)),
    14,
  )
  return avgGain.map((gain, index) => {
    const loss = avgLoss[index] ?? null
    if (!valid(gain) || !valid(loss)) return null
    if (loss === 0 && gain > 0) return 100
    if (gain === 0 && loss > 0) return 0
    if (gain === 0 && loss === 0) return 50
    return 100 - 100 / (1 + gain / loss)
  })
}

export const calculateSmaSeries = smaSeries
export const calculateEmaSeries = emaSeries
export const calculateRmaSeries = rmaSeries

export function calculateRelativeStrength(
  targetBars: readonly ResearchBar[],
  benchmarkBars: readonly ResearchBar[],
  benchmark = 'benchmark',
  referenceSession?: string,
): RelativeReturnWindow[] {
  const target = new Map(targetBars.map(bar => [bar.date, bar.close]))
  const benchmarkByDate = new Map(benchmarkBars.map(bar => [bar.date, bar.close]))
  const dates = [...target.keys()].sort()
  const endDate = referenceSession ?? dates.at(-1) ?? null
  if (!endDate || !target.has(endDate))
    return (['5_session', '20_session', '3_calendar_month'] as const).map(window => ({
      window,
      benchmark,
      startDate: null,
      endDate,
      targetReturnPct: null,
      benchmarkReturnPct: null,
      outperformancePp: null,
      relativeRatioReturnPct: null,
    }))
  const endIndex = dates.indexOf(endDate)
  const build = (window: RelativeReturnWindow['window'], startDate: string | null): RelativeReturnWindow => {
    if (!startDate || !target.has(startDate) || !benchmarkByDate.has(startDate) || !benchmarkByDate.has(endDate))
      return {
        window,
        startDate,
        endDate,
        targetReturnPct: null,
        benchmarkReturnPct: null,
        outperformancePp: null,
        relativeRatioReturnPct: null,
      }
    const targetReturnPct = percentChange(target.get(endDate) ?? null, target.get(startDate) ?? null)
    const benchmarkReturnPct = percentChange(
      benchmarkByDate.get(endDate) ?? null,
      benchmarkByDate.get(startDate) ?? null,
    )
    return {
      window,
      startDate,
      endDate,
      targetReturnPct,
      benchmarkReturnPct,
      outperformancePp:
        targetReturnPct !== null && benchmarkReturnPct !== null ? targetReturnPct - benchmarkReturnPct : null,
      relativeRatioReturnPct:
        targetReturnPct !== null &&
        benchmarkReturnPct !== null &&
        benchmarkByDate.get(startDate) &&
        target.get(startDate)
          ? 100 *
            (target.get(endDate)! /
              target.get(startDate)! /
              (benchmarkByDate.get(endDate)! / benchmarkByDate.get(startDate)!) -
              1)
          : null,
    }
  }
  const threeMonthDate = subtractCalendarMonths(endDate, 3)
  const threeMonthStart = dates.filter(date => date <= threeMonthDate).at(-1) ?? null
  return [
    build('5_session', dates[endIndex - 5] ?? null),
    build('20_session', dates[endIndex - 20] ?? null),
    build('3_calendar_month', threeMonthStart),
  ].map(window => ({ ...window, benchmark }))
}
