import type { AiReportLocale, AiReportPeriodType, BuildReportPeriodInput } from './period.js'

export type ReportSourceType = 'diary' | 'transaction' | 'discipline' | 'holding'
export type ReportMetricAvailability = 'available' | 'zero' | 'unavailable'
export type ReportSourceRole = 'direct' | 'ledger_dependency' | 'derived'

export interface ReportDiaryRow {
  id: string
  date: string
  title: string
  content: string
  tags: readonly string[]
  thesis: string | null
  risk: string | null
  execution: string | null
  reviewStatus: string | null
  reviewedAt: Date | string | null
  reviewOutcome: string | null
  reviewSummary: string | null
  reviewLearning: string | null
  reviewAdjustment: string | null
  createdAt: Date | string
  updatedAt: Date | string
}

export interface ReportTransactionRow {
  id: string
  diaryId: string
  symbol: string
  type: 'BUY' | 'SELL'
  quantity: string
  price: string
  tradeDate: Date | string
  notes: string | null
  strategy: string | null
  emotion: string | null
}

export interface ReportDisciplineRow {
  id: string
  content: string
  order: number
  createdAt: Date | string
}

export interface ReportContextRows {
  diaries: readonly ReportDiaryRow[]
  transactions: readonly ReportTransactionRow[]
  disciplines: readonly ReportDisciplineRow[]
}

export interface ReportContextInput extends BuildReportPeriodInput {
  userId: bigint
  locale: AiReportLocale
}

export interface ReportContextLimits {
  /** Maximum serialized context bytes sent to a provider. */
  maxRequestBytes?: number
  /** Maximum Unicode code points in all user text fields. */
  maxTextLength?: number
  /** Maximum period source rows in one snapshot. */
  maxRows?: number
  /**
   * Pre-period transaction rows read only to reconstruct the opening holding.
   * Kept separate from maxRows so a long-lived account can still produce a
   * report for a short period; the byte/token limits remain the hard ceiling.
   */
  maxDependencyRows?: number
  /** Conservative estimated input-token ceiling. */
  maxInputTokens?: number
  /** Bytes-per-token assumption used only for a conservative estimate. */
  bytesPerToken?: number
}

export const DEFAULT_REPORT_CONTEXT_LIMITS: Required<ReportContextLimits> = {
  maxRequestBytes: 2_000_000,
  maxTextLength: 500_000,
  maxRows: 10_000,
  maxDependencyRows: 50_000,
  maxInputTokens: 32_000,
  // One UTF-8 byte per token is a conservative upper estimate of token count
  // for mixed CJK/Latin text. Callers may raise this only with a provider tokenizer.
  bytesPerToken: 1,
}

export interface ReportPeriodWire {
  periodType: AiReportPeriodType
  periodStart: string
  periodEndExclusive: string
  isPartialPeriod: boolean
}

export interface ReportContextWindow {
  startInstant: string
  periodEndInstant: string
  effectiveEndInstant: string
  effectiveEndDateExclusive: string
}

export interface ReportSource {
  alias: string
  sourceType: ReportSourceType
  dependency: boolean
}

export interface ReportSourceManifestEntry extends ReportSource {
  sourceId: string
  contentHash: string
  ownerId: string
  role: ReportSourceRole
}

export interface ReportDiaryEntry {
  sourceId: string
  date: string
  title: string
  content: string
  tags: string[]
  thesis: string | null
  risk: string | null
  execution: string | null
  review: {
    status: string | null
    reviewedAt: string | null
    outcome: string | null
    summary: string | null
    learning: string | null
    adjustment: string | null
    hindsight: boolean
  }
  createdAt: string
  updatedAt: string
}

export interface ReportTransactionEntry {
  sourceId: string
  /** A report-local diary alias; null when the linked diary is outside the projection. */
  diaryId: string | null
  symbol: string
  type: 'BUY' | 'SELL'
  quantity: string
  price: string
  tradeDate: string
  notes: string | null
  strategy: string | null
  emotion: string | null
}

export interface ReportDisciplineEntry {
  sourceId: string
  content: string
  order: number
  createdAt: string
  createdAfterPeriod: boolean
  history: 'snapshot_at_generation_only'
}

export interface ReportHoldingEntry {
  sourceId: string
  symbol: string
  quantity: string
  avgCost: string
  totalCost: string
  asOf: string
  basis: 'recorded_transactions_only'
  sourceIds: string[]
}

export interface ReportOpeningHoldingEntry extends ReportHoldingEntry {
  asOf: string
}

export interface ReportClosedTradeEntry {
  sourceId: string
  symbol: string
  sellDate: string
  sellQuantity: string
  sellPrice: string
  avgCostBasis: string
  realizedPnL: string
  realizedPnLPct: string
}

export interface ReportMetric {
  id: string
  label: string
  value: number | string | null
  unit: string | null
  availability: ReportMetricAvailability
  definition: string
  sourceIds: string[]
}

export interface ReportCoverage {
  diaries: { count: number; available: boolean }
  transactions: { count: number; available: boolean }
  holdings: { count: number; available: boolean }
  disciplines: { count: number; available: boolean }
  notes: string[]
}

export interface ReportContext {
  schemaVersion: 'ai-report-context.v1'
  ownerScope: 'owner'
  period: ReportPeriodWire
  timezone: string
  locale: AiReportLocale
  snapshotCapturedAt: string
  window: ReportContextWindow
  coverage: ReportCoverage
  metrics: ReportMetric[]
  sources: ReportSource[]
  diaries: ReportDiaryEntry[]
  transactions: ReportTransactionEntry[]
  disciplines: ReportDisciplineEntry[]
  holdings: ReportHoldingEntry[]
  openingHoldings: ReportOpeningHoldingEntry[]
  closedTrades: ReportClosedTradeEntry[]
  limitations: string[]
}

export interface ReportContextBuildResult {
  context: ReportContext
  sourceManifest: ReportSourceManifestEntry[]
  /** Hash input intentionally excludes snapshotCapturedAt and other event metadata. */
  hashInput: unknown
  inputHash: string
}

export type ReportContextErrorCode = 'AI_REPORT_NO_DATA' | 'AI_REPORT_CONTEXT_TOO_LARGE'

export class ReportContextError extends Error {
  constructor(
    readonly code: ReportContextErrorCode,
    message: string,
  ) {
    super(message)
    this.name = 'ReportContextError'
  }
}

export class ReportContextNoDataError extends ReportContextError {
  constructor() {
    super('AI_REPORT_NO_DATA', 'No diary, transaction or recorded holding data is available for this period')
  }
}

export class ReportContextTooLargeError extends ReportContextError {
  constructor(
    readonly limit: keyof Required<ReportContextLimits>,
    readonly observed: number,
    readonly maximum: number,
  ) {
    super('AI_REPORT_CONTEXT_TOO_LARGE', `Report context exceeds the ${limit} limit`)
  }
}
