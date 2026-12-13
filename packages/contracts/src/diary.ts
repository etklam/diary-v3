import { z } from 'zod'
import { alertDraftSchema, alertResponseSchema } from './alerts.js'
import { calendarDateSchema, serializedIdSchema, utcInstantSchema } from './common.js'
import {
  ledgerTransactionInputSchema,
  ledgerTransactionResponseSchema,
  ledgerTransactionUpdateInputSchema,
} from './ledger.js'
import { linkedTradePlanResponseSchema } from './trade-plan.js'

const diaryTagsSchema = z
  .array(z.string().trim().min(1).max(100))
  .max(50)
  .transform(tags => [...new Set(tags)])
const nullableDiaryTextSchema = z.string().max(10_000).nullable().optional()
export const diaryAlertInputSchema = alertDraftSchema.extend({ id: serializedIdSchema.optional() }).strict()
export const MAX_DIARY_STOCK_SYMBOLS = 10
const diaryWriteFields = {
  alerts: z.array(diaryAlertInputSchema).max(50).optional(),
  title: z.string().trim().min(1).max(500),
  content: z.string().min(1).max(500_000),
  tags: diaryTagsSchema.optional(),
  date: calendarDateSchema.optional(),
  thesis: nullableDiaryTextSchema,
  risk: nullableDiaryTextSchema,
  execution: nullableDiaryTextSchema,
  reviewDueAt: utcInstantSchema.nullable().optional(),
  stockSymbols: z
    .array(
      z
        .string()
        .trim()
        .min(1)
        .max(20)
        .transform(value => value.toUpperCase())
        .pipe(z.string().regex(/^[A-Z0-9][A-Z0-9. -]*$/)),
    )
    .max(20)
    .transform(values => [...new Set(values)])
    .pipe(z.array(z.string()).max(MAX_DIARY_STOCK_SYMBOLS))
    .optional(),
}

export const createDiaryRequestSchema = z
  .object({
    ...diaryWriteFields,
    transactions: z.array(ledgerTransactionInputSchema).max(100).optional(),
    appendToToday: z.boolean().optional(),
  })
  .strict()
const updateDiaryFields = {
  ...diaryWriteFields,
  expectedRevision: z.number().int().positive().optional(),
  transactions: z
    .array(ledgerTransactionUpdateInputSchema)
    .max(100)
    .superRefine((rows, context) => {
      const seen = new Set<string>()
      rows.forEach((row, index) => {
        if (row.id === undefined) return
        if (seen.has(row.id))
          context.addIssue({
            code: 'custom',
            path: [index, 'id'],
            message: 'Transaction id must not be duplicated',
          })
        seen.add(row.id)
      })
    })
    .optional(),
}
/** Existing /api replacement input remains compatible with clients that do not send a revision. */
export const updateDiaryRequestSchema = z.object(updateDiaryFields).strict()
/** Versioned replacement requires optimistic concurrency. */
export const updateDiaryV2RequestSchema = updateDiaryRequestSchema
  .extend({
    expectedRevision: z.number().int().positive(),
  })
  .strict()
export const deleteDiaryResponseSchema = z.object({ success: z.literal(true) }).strict()

export const diaryResponseSchema = z
  .object({
    id: serializedIdSchema,
    revision: z.number().int().positive(),
    userId: serializedIdSchema,
    title: z.string(),
    content: z.string().nullable(),
    tags: z.array(z.string()),
    tagsString: z.string().nullable(),
    createdVia: z.enum(['WEB', 'API_KEY', 'TELEGRAM_BOT']),
    createdByLabel: z.string().nullable(),
    date: calendarDateSchema,
    createdAt: utcInstantSchema,
    updatedAt: utcInstantSchema,
    transactions: z.array(ledgerTransactionResponseSchema).optional(),
    alerts: z.array(alertResponseSchema).optional(),
    tradePlans: z.array(linkedTradePlanResponseSchema).optional(),
    tradePlanSummary: z
      .object({
        total: z.number().int().nonnegative(),
        statuses: z.array(
          z
            .object({
              status: z.enum(['draft', 'active', 'closed', 'cancelled']),
              count: z.number().int().positive(),
            })
            .strict(),
        ),
      })
      .strict()
      .optional(),
    thesis: z.string().nullable().optional(),
    risk: z.string().nullable().optional(),
    execution: z.string().nullable().optional(),
    reviewDueAt: utcInstantSchema.nullable().optional(),
    reviewStatus: z.enum(['none', 'pending', 'reviewed']).nullable().optional(),
    reviewedAt: utcInstantSchema.nullable().optional(),
    reviewOutcome: z.enum(['INTACT', 'PARTIAL', 'INVALIDATED', 'UNCLEAR']).nullable().optional(),
    reviewSummary: z.string().nullable().optional(),
    reviewLearning: z.string().nullable().optional(),
    reviewAdjustment: z.string().nullable().optional(),
    stockSymbols: z.array(z.string()),
  })
  .strict()

export const diaryByDateQuerySchema = z.object({ date: calendarDateSchema }).strict()
export const diaryByDateResponseSchema = diaryResponseSchema.nullable()

export type CreateDiaryRequest = z.infer<typeof createDiaryRequestSchema>
export type UpdateDiaryRequest = z.infer<typeof updateDiaryRequestSchema>
export type UpdateDiaryV2Request = z.infer<typeof updateDiaryV2RequestSchema>
export type DiaryResponse = z.infer<typeof diaryResponseSchema>
