import { z } from 'zod'
import { calendarDateSchema, serializedIdSchema, utcInstantSchema } from './common.js'
import { currentInvestmentThesisSchema, thesisReviewRecordSchema } from './investment-thesis.js'
import { priceAlertMovingAverageDirectionSchema, priceAlertTypeSchema } from './price-alerts.js'
import { tradePlanStatusSchema } from './trade-plan.js'
import { stockSymbolSchema } from './watchlist.js'
import { stockTimelineSourceTypeSchema } from './stock-timeline-source.js'

const marketReadSourceSchema = z.enum(['upstream', 'cache', 'stale'])

export const companyHoldingStateSchema = z.enum(['held', 'closed', 'research_only', 'untracked'])

export const companyHubPositionSchema = z
  .object({
    state: companyHoldingStateSchema,
    quantity: z.number().finite().nonnegative(),
    averageCost: z.number().finite().nonnegative().nullable(),
    totalCost: z.number().finite().nonnegative(),
    price: z.number().finite().nonnegative().nullable(),
    marketValue: z.number().finite().nonnegative().nullable(),
    concentrationPct: z.number().finite().nonnegative().nullable(),
    concentrationBasis: z.enum(['cost_basis', 'unavailable']),
    quoteStatus: z.enum(['priced', 'missing']),
    // `quoteAsOf` is the exchange-provided time. These fields describe how the
    // provider supplied the value and when that successful read was fetched.
    quoteAsOf: utcInstantSchema.nullable().optional(),
    source: marketReadSourceSchema.nullable().optional(),
    fetchedAt: utcInstantSchema.nullable().optional(),
  })
  .strict()

export const companyHubDiarySchema = z
  .object({
    id: serializedIdSchema,
    title: z.string(),
    date: calendarDateSchema,
    transactionCount: z.number().int().nonnegative(),
    relation: z.enum(['explicit_context', 'transaction']),
  })
  .strict()

export const companyHubNoteSchema = z
  .object({
    id: serializedIdSchema,
    title: z.string(),
    content: z.string(),
    date: utcInstantSchema,
    createdVia: z.enum(['USER', 'AGENT']),
    createdByLabel: z.string().nullable(),
    source: z.enum(['owner', 'partner']),
    sourceName: z.string().nullable(),
  })
  .strict()

export const companyHubEvidenceSchema = z
  .object({
    id: serializedIdSchema,
    summary: z.string(),
    sourceType: stockTimelineSourceTypeSchema,
    sourceTitle: z.string().nullable(),
    sourceUrl: z.string().url().nullable(),
    occurredAt: utcInstantSchema,
    createdByLabel: z.string().nullable(),
  })
  .strict()

/**
 * Decision-overlay projections. They intentionally expose only safe metadata:
 * no diary bodies, trade notes, alert messages, or thesis text.
 */
export const companyHubTradeSchema = z
  .object({
    id: z.string(),
    diaryId: z.string().nullable(),
    type: z.enum(['BUY', 'SELL']),
    quantity: z.string(),
    price: z.string(),
    tradeDate: z.string(),
  })
  .strict()

export const companyHubTradePlanSchema = z
  .object({
    id: z.string(),
    status: tradePlanStatusSchema,
    setupType: z.string().nullable(),
    entryPrice: z.string().nullable(),
    entryZoneLow: z.string().nullable(),
    entryZoneHigh: z.string().nullable(),
    stopLoss: z.string().nullable(),
    targetPrice: z.string().nullable(),
  })
  .strict()

export const companyHubPriceAlertSchema = z
  .object({
    id: z.string(),
    type: priceAlertTypeSchema,
    threshold: z.string().nullable(),
    movingAverageDirection: priceAlertMovingAverageDirectionSchema.nullable(),
    isTriggered: z.boolean(),
  })
  .strict()

export const companyHubResponseSchema = z
  .object({
    company: z
      .object({
        id: serializedIdSchema.nullable(),
        symbol: stockSymbolSchema,
        name: z.string().nullable(),
        currency: z.string().nullable(),
        watchStatus: z.enum(['WATCHING', 'ARCHIVED']).nullable(),
      })
      .strict(),
    position: companyHubPositionSchema,
    thesis: currentInvestmentThesisSchema.nullable(),
    latestReview: thesisReviewRecordSchema.nullable(),
    reviews: z.array(thesisReviewRecordSchema).max(100),
    notes: z.array(companyHubNoteSchema).max(10),
    evidence: z.array(companyHubEvidenceSchema).max(10),
    relatedDiaries: z.array(companyHubDiarySchema).max(10),
    // Optional so existing consumers and route mocks with the older hub shape
    // keep parsing; a server that omits them is still valid.
    trades: z.array(companyHubTradeSchema).max(200).optional(),
    tradePlans: z.array(companyHubTradePlanSchema).max(20).optional(),
    priceAlerts: z.array(companyHubPriceAlertSchema).max(50).optional(),
  })
  .strict()

export type CompanyHoldingState = z.infer<typeof companyHoldingStateSchema>
export type CompanyHubPosition = z.infer<typeof companyHubPositionSchema>
export type CompanyHubDiary = z.infer<typeof companyHubDiarySchema>
export type CompanyHubTrade = z.infer<typeof companyHubTradeSchema>
export type CompanyHubTradePlan = z.infer<typeof companyHubTradePlanSchema>
export type CompanyHubPriceAlert = z.infer<typeof companyHubPriceAlertSchema>
export type CompanyHubResponse = z.infer<typeof companyHubResponseSchema>
