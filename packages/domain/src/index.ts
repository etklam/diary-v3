/** Calendar dates represent a day, never an instant in a local timezone. */
export function currentUtcDate(now = new Date()): string {
  return now.toISOString().slice(0, 10)
}

export { calculateFinancialFreedom, calculateFireNumber, withdrawalRatePresets } from './fire.js'
export type { FinancialFreedomInput, FinancialFreedomResult, YearlyProjection, WithdrawalRatePreset } from './fire.js'
export { calendarDateInTimezone } from './calendar-date.js'
export { zonedPartsToUtc } from './zoned-time.js'
export * from './ai-reports/period.js'
export * from './us-equity-calendar.js'
export * from './guru-consensus.js'

export * from './quick-types.js'
export * from './quick-localization.js'
export * from './quick-template.js'
export * from './quick-snippets.js'
export { deriveQuickTitle, mergeQuickTemplate } from './quick-composer.js'
export { mergeTimelineEntries, groupTimelineEntries, projectTimelineEntry, diaryExcerpt } from './timeline.js'
export { mergeActivityEvents, groupActivityEvents, groupActivityDays } from './activity-timeline.js'
export { calculatePositionSizing, positionSizingStrategies, validatePositionSizingRatios } from './position-sizing.js'
export { calculateTradePlanExecution } from './trade-plan-execution.js'
export { computeTradePlanMetrics } from './trade-plan-metrics.js'
export type { TradePlanMetricInput, TradePlanMetrics } from './trade-plan-metrics.js'
export {
  computeSma,
  computeEma,
  computeBollingerBands,
  computeRsi,
  computeMacd,
  computeAtr,
  computeHeikinAshi,
} from './indicators.js'
export type { OhlcvBarLike, IndicatorPoint, BollingerBandsPoint, MacdPoint } from './indicators.js'
export { parseCsvRecords, inferTradeCsvColumns, mapTradeCsvRows } from './trade-csv.js'
export type { TradeCsvColumnMapping, TradeCsvField, TradeCsvParseResult, TradeCsvRowError } from './trade-csv.js'
export type {
  TradePlanExecutionCalculation,
  TradePlanExecutionSnapshot,
  TradePlanExecutionTransaction,
} from './trade-plan-execution.js'
export type {
  PositionSizingBatch,
  PositionSizingInput,
  PositionSizingOutput,
  PositionSizingRounding,
  PositionSizingStrategy,
  PositionSizingStrategyId,
  PositionSizingSummary,
} from './position-sizing.js'
