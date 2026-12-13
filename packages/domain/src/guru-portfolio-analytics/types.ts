import type { Fraction } from '../decimal.js'

/** Scale for persisted USD values, reportable percentages and ratios. */
export const VALUE_SCALE = 8

/** Scale for portfolio weight percentages. */
export const WEIGHT_SCALE = 8

export type GuruAction = 'NEW' | 'STRONG_ADD' | 'ADD' | 'UNCHANGED' | 'REDUCE' | 'STRONG_REDUCE' | 'EXIT'
export type GuruQuantityType = 'SH' | 'PRN'
export type GuruPutCall = 'PUT' | 'CALL' | null
export type GuruMappingStatus = 'MATCHED' | 'MANUAL_OVERRIDE' | 'AMBIGUOUS' | 'UNRESOLVED'

export interface GuruAnalyticsHolding {
  sourceRowKey: string
  securityId: string | null
  ticker: string | null
  company: string
  sector: string | null
  industry: string | null
  quantityType: GuruQuantityType
  putCall: GuruPutCall
  quantity: string
  reportedValue: string
  reportedValueUnit: 'USD' | 'THOUSANDS_USD'
  mappingStatus: GuruMappingStatus
}

export interface GuruAnalyticsSnapshot {
  periodEnd: string
  status: 'READY' | 'PARTIAL' | 'ERROR' | 'SUPERSEDED'
  holdings: readonly GuruAnalyticsHolding[]
}

export interface GuruSecurityIdentityEvent {
  id: string
  supersedesEventId: string | null
  kind: 'TICKER_CHANGE' | 'MERGER' | 'SPIN_OFF' | 'DELISTING' | 'STOCK_SPLIT' | 'SHARE_CLASS_CONTINUITY'
  fromSecurityId: string
  toSecurityId: string | null
  effectiveOn: string
  newSharesPerOldShare: string | null
  comparable: boolean
}

export interface GuruActionThresholds {
  strongAddPercent: string
  addPercent: string
  reducePercent: string
  strongReducePercent: string
}

export const DEFAULT_GURU_ACTION_THRESHOLDS: Readonly<GuruActionThresholds> = Object.freeze({
  strongAddPercent: '50',
  addPercent: '5',
  reducePercent: '-5',
  strongReducePercent: '-50',
})

export const GURU_PORTFOLIO_ANALYTICS_VERSION = 'guru-portfolio-analytics-v1'

export interface GuruPortfolioChange {
  positionKey: string
  securityId: string | null
  ticker: string | null
  company: string
  quantityType: GuruQuantityType
  putCall: GuruPutCall
  action: GuruAction
  previousQuantity: string | null
  comparablePreviousQuantity: string | null
  currentQuantity: string | null
  quantityChange: string
  quantityChangePercent: string | null
  quantityAdjustmentFactor: string | null
  corporateActionEventIds: string[]
  previousWeightPercent: string | null
  currentWeightPercent: string | null
  weightChangePercentagePoints: string | null
  previousRank: number | null
  currentRank: number | null
  rankChange: number | null
  previousReportedValueUsd: string | null
  currentReportedValueUsd: string | null
  reportedValueChangeUsd: string | null
}

export interface GuruLargestPosition {
  positionKey: string
  securityId: string | null
  ticker: string | null
  company: string
  quantityType: GuruQuantityType
  putCall: GuruPutCall
  quantity: string
  reportedValueUsd: string
  weightPercent: string
  rank: number
}

export interface GuruPortfolioAnalytics {
  version: typeof GURU_PORTFOLIO_ANALYTICS_VERSION
  periodEnd: string
  comparisonStatus:
    | 'BASELINE'
    | 'PREVIOUS_NOT_READY'
    | 'NON_ADJACENT_QUARTER'
    | 'COMPARABLE'
    | 'MAPPING_INCOMPLETE'
    | 'CORPORATE_ACTION_INCOMPLETE'
  portfolio: {
    reportedValueUsd: string
    holdingCount: number
    sourceRowCount: number
    mappedRowCount: number
    mappingCoveragePercent: string
    topOneConcentrationPercent: string
    topFiveConcentrationPercent: string
    topTenConcentrationPercent: string
    hhi: string
    largestPosition: GuruLargestPosition | null
    topHoldings: GuruLargestPosition[]
    sectorAllocation: AllocationBucket[]
    unclassifiedSector: AllocationResidual
    industryAllocation: AllocationBucket[]
    unclassifiedIndustry: AllocationResidual
  }
  changes: GuruPortfolioChange[]
  actionCounts: Record<GuruAction, number>
  largestAdds: GuruPortfolioChange[]
  largestReductions: GuruPortfolioChange[]
  disclosedWeightTurnoverPercent: string | null
  turnoverBand: 'LOW' | 'MODERATE' | 'HIGH' | null
  turnoverUnavailableReason:
    | 'BASELINE'
    | 'PREVIOUS_NOT_READY'
    | 'NON_ADJACENT_QUARTER'
    | 'MAPPING_INCOMPLETE'
    | 'CORPORATE_ACTION_INCOMPLETE'
    | 'ZERO_REPORTED_VALUE'
    | null
}

export interface AllocationBucket {
  name: string
  reportedValueUsd: string
  weightPercent: string
}

export interface AllocationResidual {
  reportedValueUsd: string
  weightPercent: string
}

export interface Position {
  key: string
  securityId: string | null
  ticker: string | null
  company: string
  sector: string | null
  industry: string | null
  quantityType: GuruQuantityType
  putCall: GuruPutCall
  quantity: bigint
  reportedValueUsd: bigint
  sourceRowCount: number
  rank: number
}

export interface IdentityMatch {
  factor: Fraction
  eventIds: string[]
}

export interface PositionPairing {
  pairsByCurrent: Map<string, { previous: Position; identity: IdentityMatch }>
  candidateCurrentKeys: Set<string>
  candidatePreviousKeys: Set<string>
  blockedCurrentKeys: Set<string>
  blockedPreviousKeys: Set<string>
  hasAmbiguousCandidates: boolean
  hasNonComparableEvents: boolean
}
