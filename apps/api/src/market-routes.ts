import type { Context, Hono } from 'hono'
import type { z } from 'zod'
import type { ErrorCode } from '@diary/contracts'
import {
  marketHistoricalQuerySchema,
  marketOhlcvQuerySchema,
  marketQuoteQuerySchema,
  marketSymbolSchema,
  spxSessionSummarySchema,
} from '@diary/contracts/market'
import type { AppEnv } from './app-context.js'
import { fail as apiFail, validationError as apiValidationError } from './app-context.js'
import { MarketDataError, type createMarketData, type MarketRead } from './market-data/index.js'
import { buildSpxSessionSummary } from './market-data/session.js'
import { RATE_LIMIT_POLICIES } from './rate-limit/policies.js'
import type { RateLimitPolicy } from './rate-limit/types.js'

type MarketRouteDependencies = {
  market: ReturnType<typeof createMarketData>
  consume: (context: Context<AppEnv>, policy: RateLimitPolicy, scope: string, identity: string) => Promise<void>
  clientIp: (context: Context<AppEnv>) => string
  fail?: (status: number, code: ErrorCode, message: string) => never
  validationError?: (error: z.ZodError) => never
}

/** Register after the shared credential resolver: public reads still reject invalid explicit credentials. */
export function registerMarketRoutes(app: Hono<AppEnv>, dependencies: MarketRouteDependencies) {
  const { market, consume, clientIp, fail = apiFail, validationError = apiValidationError } = dependencies
  function parse<T>(schema: z.ZodType<T>, input: unknown): T {
    const result = schema.safeParse(input)
    if (!result.success) return validationError(result.error)
    return result.data
  }
  async function limit(context: Context<AppEnv>) {
    context.header('cache-control', 'no-store')
    await consume(context, RATE_LIMIT_POLICIES.marketIp, 'ip', clientIp(context))
  }
  function metadata(context: Context<AppEnv>, result: MarketRead<unknown>) {
    context.header('x-market-data-source', result.source)
    context.header('x-market-data-fetched-at', result.fetchedAt)
  }
  app.get('/api/market/quote/:symbol', async context => {
    const symbol = parse(marketSymbolSchema, context.req.param('symbol'))
    const query = parse(marketQuoteQuerySchema, context.req.query())
    await limit(context)
    try {
      const result = await market.quote(
        symbol,
        query.nocache === '1' || query.nocache === 'true',
        context.req.raw.signal,
      )
      metadata(context, result)
      return context.json(result.data)
    } catch {
      return fail(502, 'SYS_EXTERNAL_SERVICE_ERROR', 'Quote unavailable. Please try again later.')
    }
  })
  app.get('/api/market/historical', async context => {
    const query = parse(marketHistoricalQuerySchema, context.req.query())
    await limit(context)
    try {
      const result = await market.historical(
        query.symbol,
        query.range,
        query.nocache === '1' || query.nocache === 'true',
        context.req.raw.signal,
      )
      metadata(context, result)
      return context.json(result.data)
    } catch {
      return fail(502, 'SYS_EXTERNAL_SERVICE_ERROR', 'Historical data unavailable. Please try again later.')
    }
  })
  app.get('/api/market/ohlcv', async context => {
    const query = parse(marketOhlcvQuerySchema, context.req.query())
    await limit(context)
    try {
      const result = await market.ohlcv(query.symbol, query.range, query.interval, false, context.req.raw.signal)
      metadata(context, result)
      return context.json(result.data)
    } catch {
      return fail(502, 'SYS_EXTERNAL_SERVICE_ERROR', 'OHLCV data unavailable. Please try again later.')
    }
  })
  app.get('/api/market/spx-session', async context => {
    if (!context.get('user')) return fail(401, 'AUTH_UNAUTHORIZED', 'Authentication required')
    await limit(context)
    try {
      let [quote, intraday] = await Promise.all([
        market.quote('SPX', false, context.req.raw.signal),
        market.intraday('SPX', context.req.raw.signal),
      ])
      let summary
      try {
        summary = buildSpxSessionSummary(quote.data, intraday.data)
      } catch (error) {
        // A cached quote can predate the current session boundary while fresh
        // intraday bars already belong to it. Bypass the cache once before
        // failing: the TTL fix prevents new entries from crossing an open, but
        // a process that was already running can still hold an old value.
        if (!(error instanceof MarketDataError)) throw error
        ;[quote, intraday] = await Promise.all([
          market.quote('SPX', true, context.req.raw.signal),
          market.intraday('SPX', context.req.raw.signal),
        ])
        summary = buildSpxSessionSummary(quote.data, intraday.data)
      }
      const parsed = spxSessionSummarySchema.parse(summary)
      const source =
        quote.source === 'stale' || intraday.source === 'stale'
          ? 'stale'
          : quote.source === 'upstream' || intraday.source === 'upstream'
            ? 'upstream'
            : 'cache'
      metadata(context, {
        data: parsed,
        source,
        fetchedAt: quote.fetchedAt < intraday.fetchedAt ? quote.fetchedAt : intraday.fetchedAt,
      })
      return context.json(parsed)
    } catch {
      return fail(502, 'SYS_EXTERNAL_SERVICE_ERROR', 'SPX session unavailable. Please try again later.')
    }
  })
}
