/** Calendar dates represent a day, never an instant in a local timezone. */
export function currentUtcDate(now = new Date()): string {
  return now.toISOString().slice(0, 10)
}

export { calculateFinancialFreedom, calculateFireNumber, withdrawalRatePresets } from './fire'
export type { FinancialFreedomInput, FinancialFreedomResult, YearlyProjection, WithdrawalRatePreset } from './fire'
export { calendarDateInTimezone } from './calendar-date'
export { zonedPartsToUtc } from './zoned-time'
export * from './ai-reports/period'
export * from './ai-reports/context'
export * from './us-equity-calendar'
export * from './research-studio'
export * from './guru-consensus'

export * from './quick-types'
export * from './quick-localization'
export * from './quick-template'
export * from './quick-snippets'
export { deriveQuickTitle, mergeQuickTemplate } from './quick-composer'
export { mergeTimelineEntries, groupTimelineEntries, projectTimelineEntry, diaryExcerpt } from './timeline'
export { mergeActivityEvents, groupActivityEvents, groupActivityDays } from './activity-timeline'
export { calculatePositionSizing, positionSizingStrategies, validatePositionSizingRatios } from './position-sizing'
export { calculateTradePlanExecution } from './trade-plan-execution'
export { computeTradePlanMetrics } from './trade-plan-metrics'
export type { TradePlanMetricInput, TradePlanMetrics } from './trade-plan-metrics'
export {
  computeSma,
  computeEma,
  computeBollingerBands,
  computeRsi,
  computeMacd,
  computeAtr,
  computeHeikinAshi,
} from './indicators'
export type { OhlcvBarLike, IndicatorPoint, BollingerBandsPoint, MacdPoint } from './indicators'
export { parseCsvRecords, inferTradeCsvColumns, mapTradeCsvRows } from './trade-csv'
export type { TradeCsvColumnMapping, TradeCsvField, TradeCsvParseResult, TradeCsvRowError } from './trade-csv'
export type {
  TradePlanExecutionCalculation,
  TradePlanExecutionSnapshot,
  TradePlanExecutionTransaction,
} from './trade-plan-execution'
export type {
  PositionSizingBatch,
  PositionSizingInput,
  PositionSizingOutput,
  PositionSizingRounding,
  PositionSizingStrategy,
  PositionSizingStrategyId,
  PositionSizingSummary,
} from './position-sizing'
