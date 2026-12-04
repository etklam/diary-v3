import { z } from 'zod'
import { calendarDateSchema, serializedIdSchema } from './common.js'
import { ledgerTransactionInputSchema } from './ledger.js'

export const DIARY_EXPORT_MAX_ENTRIES = 5000
export const TRADE_IMPORT_MAX_ROWS = 500

export const diaryExportQuerySchema = z
  .object({
    format: z.enum(['json', 'markdown']).default('json'),
  })
  .strict()

export const tradeImportRowSchema = ledgerTransactionInputSchema.extend({
  date: calendarDateSchema,
  /**
   * Set by the CSV mapper when the source cell named a calendar day without a
   * time. The API materializes such a row at a deterministic instant in the
   * account timezone instead of keeping the client's UTC-midnight guess.
   */
  dateOnly: z.boolean().optional(),
})

export const tradeImportRequestSchema = z
  .object({
    trades: z.array(tradeImportRowSchema).min(1).max(TRADE_IMPORT_MAX_ROWS),
    defaultTitlePrefix: z.string().trim().max(100).optional(),
  })
  .strict()

export const tradeImportResponseSchema = z
  .object({
    importedTrades: z.number().int().nonnegative(),
    createdDiaries: z.number().int().nonnegative(),
    updatedDiaries: z.number().int().nonnegative(),
    diaryIds: z.array(serializedIdSchema),
  })
  .strict()

export type DiaryExportQuery = z.infer<typeof diaryExportQuerySchema>
export type TradeImportRow = z.infer<typeof tradeImportRowSchema>
export type TradeImportRequest = z.infer<typeof tradeImportRequestSchema>
export type TradeImportResponse = z.infer<typeof tradeImportResponseSchema>
