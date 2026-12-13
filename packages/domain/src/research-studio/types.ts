import type { NullableNumber } from '../indicator-math.js'
import type { RESEARCH_CALCULATOR_VERSION } from './method-bundle.js'

export type AdjustmentMode = 'total_return_rebased' | 'split_only'
export type ResearchQuality = 'FULL' | 'LIMITED' | 'STALE' | 'FAILED'
export type ValidationStatus = 'PASS' | 'WARN' | 'FAIL' | 'N/A'
export type ResearchGateId = 'G01' | 'G02' | 'G03' | 'G04' | 'G05' | 'G06' | 'G07' | 'G08' | 'G09' | 'G10'

export type ResearchInstrument = {
  symbol: string
  name: string
  exchange: string
  currency: string
  assetType: 'equity' | 'etf' | string
  benchmarkSymbols?: readonly string[]
  peerSymbols?: readonly string[]
}

export type ResearchSession = {
  date: string
  closeAt: string
  isCompleted: boolean
  isWeekFinal: boolean
  timezone?: string
  sourceId?: string
}

export type ResearchBar = {
  symbol: string
  date: string
  open: number | null
  high: number | null
  low: number | null
  close: number
  adjClose: number | null
  volume: number | null
  priceSourceId: string
  volumeSourceId: string | null
  adjustmentBasis: AdjustmentMode | string
  volumeBasis: string
  session: 'regular_close' | 'regular_intraday' | 'pre' | 'post' | 'overnight' | string
  dataAsOf: string | null
  retrievedAt: string | null
  isComplete?: boolean
  isWeekFinal?: boolean
}

/** A provider row before calculation filtering; null OHLC fields stay visible to validation. */
export type ResearchObservedBar = Omit<ResearchBar, 'open' | 'high' | 'low' | 'close' | 'priceSourceId'> & {
  open: number | null
  high: number | null
  low: number | null
  close: number | null
  priceSourceId: string | null
}

export type ResearchSource = {
  sourceId: string
  requestedUrl: string | null
  resolvedUrl: string | null
  publisher: string | null
  title: string | null
  retrievedAt: string | null
  dataAsOf: string | null
  retrievalStatus: 'success' | 'not_attempted' | 'failed' | string
}

export type ResearchCalculationInput = {
  instrument: ResearchInstrument
  bars: readonly ResearchBar[]
  /** All rows in the requested evidence window, including rows with missing OHLC. */
  observedBars?: readonly ResearchObservedBar[]
  sessions: readonly ResearchSession[]
  referenceSession: string
  asOf: string
  adjustmentMode: AdjustmentMode
  benchmarkSeries?: Readonly<Record<string, readonly ResearchBar[]>>
  sourceRegistry?: readonly ResearchSource[]
  sourceIds?: readonly string[]
  humanQaComplete?: boolean
}

export type ValidationIssue = {
  code: string
  message: string
  date?: string
  severity: 'warning' | 'error'
}

export type GateResult = {
  gateId: ResearchGateId
  status: ValidationStatus
  evidence: readonly string[]
  fixOrLimitation: string | null
}

export type ResearchValidation = {
  valid: boolean
  quality: ResearchQuality
  issues: readonly ValidationIssue[]
  gates: readonly GateResult[]
  counts: {
    rows: number
    closes: number
    completeOhlc: number
    recentVolume: number
    completedWeeks: number
  }
}

export type NormalizedResearchResult = {
  bars: readonly ResearchBar[]
  mode: AdjustmentMode
  warnings: readonly string[]
  factorAtReference: number | null
}

export type CompletedWeek = {
  week: string
  startDate: string
  endDate: string
  open: number | null
  high: number | null
  low: number | null
  close: number
  volume: number | null
  isWeekFinal: true
}

export type RelativeReturnWindow = {
  window: '5_session' | '20_session' | '3_calendar_month'
  benchmark?: string
  startDate: string | null
  endDate: string | null
  targetReturnPct: number | null
  benchmarkReturnPct: number | null
  outperformancePp: number | null
  relativeRatioReturnPct: number | null
}

export type ConfirmedPivot = {
  type: 'high' | 'low'
  date: string
  confirmedOn: string
  price: number
  index: number
  rsi14: number | null
  macd: number | null
}

export type PriceGap = {
  type: 'up' | 'down'
  date: string
  index: number
  lower: number
  upper: number
  status: 'open' | 'partial' | 'filled'
  basis: 'indicator_ohlc'
}

export type IndicatorSnapshot = {
  close: number
  ema10: number | null
  ema20: number | null
  sma50: number | null
  sma200: number | null
  sma30Week: number | null
  sma10Slope5Pct: number | null
  ema10Slope5Pct: number | null
  ema20Slope5Pct: number | null
  sma50Slope5Pct: number | null
  sma200Slope20Pct: number | null
  rsi14: number | null
  macd: number | null
  macdSignal: number | null
  macdHistogram: number | null
  atr14: number | null
  atrPct: number | null
  plusDi14: number | null
  minusDi14: number | null
  adx14: number | null
  bollingerMid: number | null
  bollingerUpper: number | null
  bollingerLower: number | null
  bollingerWidthPct: number | null
  rvol20: number | null
}

export type ResearchMetrics = {
  calculatorVersion: typeof RESEARCH_CALCULATOR_VERSION
  symbol: string
  referenceSession: string
  adjustmentMode: AdjustmentMode
  bars: readonly ResearchBar[]
  closes: readonly number[]
  indicatorOhlc: readonly ResearchBar[]
  ema10: readonly NullableNumber[]
  ema20: readonly NullableNumber[]
  sma50: readonly NullableNumber[]
  sma200: readonly NullableNumber[]
  ema12: readonly NullableNumber[]
  ema26: readonly NullableNumber[]
  rsi14: readonly NullableNumber[]
  macd: readonly NullableNumber[]
  macdSignal: readonly NullableNumber[]
  macdHistogram: readonly NullableNumber[]
  tr: readonly NullableNumber[]
  atr14: readonly NullableNumber[]
  plusDm14: readonly NullableNumber[]
  minusDm14: readonly NullableNumber[]
  plusDi14: readonly NullableNumber[]
  minusDi14: readonly NullableNumber[]
  dx14: readonly NullableNumber[]
  adx14: readonly NullableNumber[]
  bollingerMid: readonly NullableNumber[]
  bollingerUpper: readonly NullableNumber[]
  bollingerLower: readonly NullableNumber[]
  bollingerWidthPct: readonly NullableNumber[]
  priorVolumeMean20: readonly NullableNumber[]
  rvol20: readonly NullableNumber[]
  highLowMean5: readonly NullableNumber[]
  highLowMean20: readonly NullableNumber[]
  completedWeeks: readonly CompletedWeek[]
  weekSma30: readonly NullableNumber[]
  pivots: readonly ConfirmedPivot[]
  gaps: readonly PriceGap[]
  latest: IndicatorSnapshot
  warnings: readonly string[]
}

export type StructuralAnchor = {
  anchorId: string
  type: 'pivot_high' | 'pivot_low' | 'gap' | 'moving_average'
  date: string
  lower: number
  upper: number
  center: number
  basis: string
  metricPath: string
  confirmed: boolean
}

export type StructuralLevel = {
  zoneId: string
  side: 'support' | 'resistance'
  lower: number
  upper: number
  center: number
  anchors: readonly string[]
  basis: string
  confirmedAsOf: string
  impact: string
}

export type RewardRiskResult = {
  valid: boolean
  reason: string | null
  entryMid: number | null
  stopMid: number | null
  targetMid: number | null
  riskMid: number | null
  rewardMid: number | null
  mid: number | null
  conservative: number | null
}

export type DirectionScore = {
  rawScore: number | null
  caps: readonly string[]
  finalScore: number | null
  label: 'strong_bullish' | 'bullish' | 'neutral' | 'bearish' | 'strong_bearish' | 'N/A'
  evidence: Readonly<Record<string, boolean | null>>
  missing: readonly string[]
}

export type DirectionScoreOptions = {
  relativeBenchmarks?: readonly string[]
  threeMonthBenchmark?: string
}

export type ResearchPlanZone = {
  zoneId: string
  lower: number
  upper: number
  anchors: readonly string[]
  basis: string
}

export type ResearchPlanStop = ResearchPlanZone & {
  rule: 'next_lower_support_zone'
  stopPrice: null
}

export type ResearchTradePlanCandidate = {
  planId: 'breakout' | 'pullback'
  setupType: 'breakout' | 'pullback'
  status: 'WATCH' | 'N_A'
  trigger: string | null
  triggerPrice: number | null
  confirmation: string | null
  entry: ResearchPlanZone | null
  structuralStop: ResearchPlanStop | null
  target1: ResearchPlanZone | null
  target2: ResearchPlanZone | null
  midRewardRisk: { target1: number | null; target2: number | null }
  conservativeRewardRisk: { target1: number | null; target2: number | null }
  eventStatus: 'UNVERIFIED'
  invalidation: string | null
  validUntilSession: string | null
  positionSize: null
  selectedZoneIds: readonly string[]
  availableZoneIds: readonly string[]
  requiresHumanReview: true
  reason: string
}

export type ResearchTradePlanContext = {
  referenceSession: string
  currentClose: number | null
  atr14: number | null
  /** Supplied only when the source adapter has verified a future calendar session. */
  validUntilSession?: string | null
}
