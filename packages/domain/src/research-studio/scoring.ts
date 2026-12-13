import { percentChange, valid } from '../indicator-math.js'
import type { DirectionScore, DirectionScoreOptions, RelativeReturnWindow, ResearchMetrics } from './types.js'

function scoreLabel(score: number | null): DirectionScore['label'] {
  if (score === null) return 'N/A'
  if (score >= 80) return 'strong_bullish'
  if (score >= 65) return 'bullish'
  if (score >= 50) return 'neutral'
  if (score >= 35) return 'bearish'
  return 'strong_bearish'
}

export function calculateDirectionScore(
  metrics: ResearchMetrics,
  relativeStrength: readonly RelativeReturnWindow[] = [],
  options: DirectionScoreOptions = {},
): DirectionScore {
  const latest = metrics.latest
  const evidence: Record<string, boolean | null> = {}
  const missing: string[] = []
  const add = (key: string, value: boolean | null) => {
    evidence[key] = value
    if (value === null) missing.push(key)
  }
  add('closeAboveSma200', valid(latest.sma200) ? latest.close > latest.sma200 : null)
  add('sma200SlopePositive', valid(latest.sma200Slope20Pct) ? latest.sma200Slope20Pct > 0 : null)
  const weekCloseAboveSma30 =
    valid(latest.sma30Week) && metrics.completedWeeks.length > 0
      ? metrics.completedWeeks.at(-1)!.close > latest.sma30Week
      : null
  const weekSlopePct =
    metrics.weekSma30.length >= 5
      ? percentChange(metrics.weekSma30.at(-1) ?? null, metrics.weekSma30.at(-5) ?? null)
      : null
  const weekSlopePositive = weekSlopePct === null ? null : weekSlopePct > 0
  add('weekCloseAboveSma30', weekCloseAboveSma30)
  add('weekSlopePositive', weekSlopePositive)
  add(
    'weeklyTrendConfirmed',
    weekCloseAboveSma30 === null || weekSlopePositive === null ? null : weekCloseAboveSma30 && weekSlopePositive,
  )
  add('closeAboveSma50', valid(latest.sma50) ? latest.close > latest.sma50 : null)
  add('sma50SlopePositive', valid(latest.sma50Slope5Pct) ? latest.sma50Slope5Pct > 0.1 : null)
  add(
    'emaStack',
    valid(latest.ema10) && valid(latest.ema20) && valid(latest.sma50)
      ? latest.ema10 > latest.ema20 && latest.ema20 > latest.sma50
      : null,
  )
  add('rsiAtLeast50', valid(latest.rsi14) ? latest.rsi14 >= 50 : null)
  add('macdAboveSignal', valid(latest.macd) && valid(latest.macdSignal) ? latest.macd > latest.macdSignal : null)
  add(
    'plusDiAboveMinusDi',
    valid(latest.plusDi14) && valid(latest.minusDi14) ? latest.plusDi14 > latest.minusDi14 : null,
  )
  const windows = relativeStrength ?? []
  const relativeBenchmarks =
    options.relativeBenchmarks === undefined && metrics.symbol === 'SOXX'
      ? ['SPY', 'QQQ', 'SMH']
      : options.relativeBenchmarks?.length === 3
        ? [...options.relativeBenchmarks]
        : ['configuredBenchmark1', 'configuredBenchmark2', 'configuredBenchmark3']
  for (const benchmark of relativeBenchmarks) {
    if (metrics.symbol === benchmark) {
      add(`20dOutperforms${benchmark}`, null)
      continue
    }
    const window = windows.find(
      item =>
        item.window === '20_session' &&
        item.benchmark === benchmark &&
        item.benchmarkReturnPct !== null &&
        item.outperformancePp !== null &&
        item.endDate !== null &&
        item.startDate !== null,
    )
    add(
      `20dOutperforms${benchmark}`,
      window?.outperformancePp === null || window === undefined ? null : window.outperformancePp > 0,
    )
  }
  const threeMonthBenchmark = options.threeMonthBenchmark ?? (metrics.symbol === 'SOXX' ? 'SPY' : null)
  const threeMonth = threeMonthBenchmark
    ? windows.find(item => item.window === '3_calendar_month' && item.benchmark === threeMonthBenchmark)
    : undefined
  add(
    `3mOutperforms${threeMonthBenchmark ?? 'configuredBenchmark'}`,
    threeMonth?.outperformancePp === null || threeMonth === undefined ? null : threeMonth.outperformancePp > 0,
  )
  const highs = metrics.pivots.filter(pivot => pivot.type === 'high').slice(-2)
  const lows = metrics.pivots.filter(pivot => pivot.type === 'low').slice(-2)
  add(
    'higherHighs',
    highs.length === 2 && valid(latest.atr14) ? highs[1]!.price - highs[0]!.price >= 0.25 * latest.atr14 : null,
  )
  add(
    'higherLows',
    lows.length === 2 && valid(latest.atr14) ? lows[1]!.price - lows[0]!.price >= 0.25 * latest.atr14 : null,
  )
  add('adxCapVerified', latest.adx14 === null ? null : true)
  if (missing.length > 0) return { rawScore: null, caps: [], finalScore: null, label: 'N/A', evidence, missing }
  const weights: Array<[string, number]> = [
    ['closeAboveSma200', 10],
    ['sma200SlopePositive', 10],
    ['weeklyTrendConfirmed', 10],
    ['closeAboveSma50', 10],
    ['sma50SlopePositive', 10],
    ['emaStack', 5],
    ['rsiAtLeast50', 5],
    ['macdAboveSignal', 5],
    ['plusDiAboveMinusDi', 5],
    ...relativeBenchmarks.map(benchmark => [`20dOutperforms${benchmark}`, 5] as [string, number]),
    [`3mOutperforms${threeMonthBenchmark ?? 'configuredBenchmark'}`, 5],
    ['higherHighs', 5],
    ['higherLows', 5],
  ]
  const rawScore = weights.reduce((sum, [key, weight]) => sum + (evidence[key] === true ? weight : 0), 0)
  const caps: string[] = []
  let finalScore = rawScore
  if (latest.adx14 !== null && latest.adx14 < 20) {
    finalScore = Math.min(finalScore, 79)
    caps.push('adx_below_20')
  }
  if (
    latest.sma200 !== null &&
    latest.sma200Slope20Pct !== null &&
    latest.close < latest.sma200 &&
    latest.sma200Slope20Pct < 0
  ) {
    finalScore = Math.min(finalScore, 49)
    caps.push('below_declining_sma200')
  }
  return { rawScore, caps, finalScore, label: scoreLabel(finalScore), evidence, missing }
}
