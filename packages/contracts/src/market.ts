import { z } from 'zod'

const aliases: Record<string, string> = { SPX: '^GSPC', DJI: '^DJI', IXIC: '^IXIC', NDX: '^NDX', RUT: '^RUT' }
export function normalizeMarketSymbol(symbol: string) {
  const normalized = symbol.trim().toUpperCase()
  return aliases[normalized] ?? normalized
}
export const marketSymbolSchema = z
  .string()
  .trim()
  .min(1)
  .max(32)
  .regex(/^[A-Za-z0-9^][A-Za-z0-9.^=-]*$/, 'Invalid market symbol')
  .transform(normalizeMarketSymbol)
export const marketRangeSchema = z.enum(['1mo', '3mo', '6mo', '1y', '5y', 'max'])
export const marketQuoteSchema = z
  .object({
    symbol: z.string(),
    regularMarketPrice: z.number().finite(),
    previousClose: z.number().finite().nullable(),
    change: z.number().finite().nullable(),
    changePercent: z.number().finite().nullable(),
    currency: z.string().nullable(),
    marketState: z.string().nullable(),
    lastUpdateTime: z.iso.datetime().nullable(),
  })
  .strict()
export const marketHistoricalSchema = z.array(
  z.object({ timestamp: z.number().int(), close: z.number().finite() }).strict(),
)
export const marketHistoricalQuerySchema = z.object({
  symbol: marketSymbolSchema,
  range: marketRangeSchema.default('1y'),
  nocache: z.enum(['1', 'true', '0', 'false']).optional(),
})
export const marketQuoteQuerySchema = z.object({ nocache: z.enum(['1', 'true', '0', 'false']).optional() })

/** Chart intervals for the additive OHLCV surface; daily historical stays separate. */
export const marketIntervalSchema = z.enum(['1d', '1wk', '1mo'])
export const marketOhlcvBarSchema = z
  .object({
    timestamp: z.number().int(),
    open: z.number(),
    high: z.number(),
    low: z.number(),
    close: z.number(),
    volume: z.number().nullable(),
  })
  .strict()
export const marketOhlcvSchema = z.array(marketOhlcvBarSchema)
export const marketOhlcvQuerySchema = z
  .object({
    symbol: marketSymbolSchema,
    range: marketRangeSchema.optional().default('1y'),
    interval: marketIntervalSchema.optional().default('1d'),
  })
  .strict()

export type MarketQuote = z.infer<typeof marketQuoteSchema>
export type MarketHistorical = z.infer<typeof marketHistoricalSchema>
export type MarketRange = z.infer<typeof marketRangeSchema>
export type MarketInterval = z.infer<typeof marketIntervalSchema>
export type MarketOhlcvBar = z.infer<typeof marketOhlcvBarSchema>
export type MarketOhlcv = z.infer<typeof marketOhlcvSchema>

export const spxSessionSummarySchema = z
  .object({
    symbol: z.literal('SPX'),
    sourceSymbol: z.string(),
    condition: z.enum([
      'gapDownRecovery',
      'gapDownAndGo',
      'gapUpAndGo',
      'gapUpFade',
      'choppySession',
      'strongUp',
      'slightUp',
      'strongDown',
      'slightDown',
      'rangeBound',
    ]),
    price: z.number().finite(),
    previousClose: z.number().finite(),
    open: z.number().finite(),
    high: z.number().finite().nullable(),
    low: z.number().finite().nullable(),
    change: z.number().finite(),
    changePercent: z.number().finite(),
    intradayMovePercent: z.number().finite(),
    openGapPercent: z.number().finite(),
    asOf: z.iso.datetime(),
  })
  .strict()
export type SpxSessionSummary = z.infer<typeof spxSessionSummarySchema>
