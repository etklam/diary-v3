import { z } from 'zod'
import { serializedIdSchema, utcInstantSchema } from './common.js'

/**
 * Attention is a display projection over symbols the owner already stored.
 * Ledger and Diary symbol fields intentionally allow a wider vocabulary than
 * the stock-registry routes (for example `BRK-B` or a space-separated tag), so
 * validating this response against the stricter registry rule turned a display
 * item into a 500. Keep the projection bounded but do not re-impose a rule the
 * write paths never applied.
 */
export const attentionSymbolSchema = z.string().trim().min(1).max(32)

export const PORTFOLIO_ATTENTION_REASONS = [
  'invalidated_thesis_while_held',
  'overdue_thesis_review',
  'overdue_diary_review',
  'position_concentration',
  'missing_thesis',
] as const

export const portfolioAttentionReasonSchema = z.enum(PORTFOLIO_ATTENTION_REASONS)

const portfolioAttentionEvidenceSchema = z
  .object({
    concentrationPct: z.number().finite().nullable().optional(),
    reviewDueAt: utcInstantSchema.nullable().optional(),
    latestOutcome: z.string().trim().min(1).max(64).nullable().optional(),
    title: z.string().max(280).optional(),
  })
  .strict()

const stockAttentionItemSchema = z
  .object({
    id: z.string().trim().min(1).max(256),
    reason: portfolioAttentionReasonSchema,
    targetKind: z.literal('stock'),
    targetId: attentionSymbolSchema,
    symbol: attentionSymbolSchema,
    priority: z.number().int().nonnegative(),
    action: z.string().trim().min(1).max(1_024),
    evidence: portfolioAttentionEvidenceSchema,
    asOf: utcInstantSchema,
  })
  .strict()

const diaryAttentionItemSchema = z
  .object({
    id: z.string().trim().min(1).max(256),
    reason: portfolioAttentionReasonSchema,
    targetKind: z.literal('diary'),
    targetId: serializedIdSchema,
    symbol: attentionSymbolSchema.nullable(),
    priority: z.number().int().nonnegative(),
    action: z.string().trim().min(1).max(1_024),
    evidence: portfolioAttentionEvidenceSchema,
    asOf: utcInstantSchema,
  })
  .strict()

export const portfolioAttentionItemSchema = z.discriminatedUnion('targetKind', [
  stockAttentionItemSchema,
  diaryAttentionItemSchema,
])

export const portfolioAttentionQuerySchema = z.object({}).strict()

export const portfolioAttentionResponseSchema = z
  .object({
    items: z.array(portfolioAttentionItemSchema).max(50),
    asOf: utcInstantSchema,
    coverage: z
      .object({
        valuationStatus: z.enum(['empty', 'complete', 'partial', 'unavailable']),
        complete: z.boolean(),
        priced: z.number().int().nonnegative(),
        total: z.number().int().nonnegative(),
      })
      .strict(),
  })
  .strict()

export type PortfolioAttentionReason = z.infer<typeof portfolioAttentionReasonSchema>
export type PortfolioAttentionItem = z.infer<typeof portfolioAttentionItemSchema>
export type PortfolioAttentionQuery = z.infer<typeof portfolioAttentionQuerySchema>
export type PortfolioAttentionResponse = z.infer<typeof portfolioAttentionResponseSchema>
