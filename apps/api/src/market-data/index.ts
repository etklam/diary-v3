import { assertUsSessionSymbol, parseDailyMarketPrices } from './daily-prices.js'
import {
  normalizeMarketSymbol,
  marketSymbolSchema,
  marketRangeSchema,
  marketQuoteSchema,
  marketHistoricalSchema,
  marketIntervalSchema,
  marketOhlcvSchema,
  type MarketQuote,
  type MarketHistorical,
  type MarketInterval,
  type MarketOhlcv,
  type MarketOhlcvBar,
  type MarketRange,
} from '../../../../packages/contracts/src/market'
import { createYahooQueue, MarketDataError } from './queue'
import { getMarketDataCacheTtlSeconds } from './ttl'
import { calendarDateInTimezone } from '@diary/domain'
export { MarketDataError } from './queue'
export { getMarketDataCacheTtlSeconds } from './ttl'

export type YahooUpstream = {
  summary?(symbol: string, signal: AbortSignal): Promise<unknown>
  quote(symbol: string, signal: AbortSignal): Promise<unknown>
  chart(
    symbol: string,
    options: {
      period1: Date
      period2: Date
      interval: '1d' | '1wk' | '5m' | '1mo'
      return: 'array'
      includePrePost?: boolean
    },
    signal: AbortSignal,
  ): Promise<unknown>
}
export type MonthlyQuote = {
  timestamp: number
  open: number
  high: number
  low: number
  close: number
  adjClose: number
  volume: number | null
}
export type IntradayQuote = {
  timestamp: number
  open: number | null
  high: number | null
  low: number | null
  close: number
  volume: number | null
}
export type CompleteDailyResearchBar = {
  symbol: string
  date: string
  open: number | null
  high: number | null
  low: number | null
  close: number | null
  adjustedClose: number | null
  volume: number | null
  priceSourceId: 'YAHOO_CHART'
  volumeSourceId: 'YAHOO_CHART' | null
  adjustmentBasis: 'total_return_rebased' | 'unavailable'
  volumeBasis: 'raw' | 'unavailable'
  session: 'regular'
  dataAsOf: string | null
  retrievedAt: string
}
export type MarketRead<T> = { data: T; source: 'upstream' | 'cache' | 'stale'; fetchedAt: string }
function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {}
}
const finite = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null)
function instant(value: unknown) {
  return value instanceof Date && Number.isFinite(value.getTime()) ? value.toISOString() : null
}
function quoteData(raw: unknown, symbol: string): MarketQuote {
  const quote = object(raw)
  const price = finite(quote.regularMarketPrice)
  if (price === null) throw new MarketDataError('Yahoo quote unavailable', 'not-found')
  if (typeof quote.symbol !== 'string' || normalizeMarketSymbol(quote.symbol) !== symbol)
    throw new MarketDataError('Yahoo returned an unexpected symbol')
  const previousClose = finite(quote.regularMarketPreviousClose)
  const change = previousClose === null ? null : finite(price - previousClose)
  return marketQuoteSchema.parse({
    symbol,
    regularMarketPrice: price,
    previousClose,
    change,
    changePercent:
      previousClose === null || previousClose === 0 || change === null ? null : finite((change / previousClose) * 100),
    currency: typeof quote.currency === 'string' ? quote.currency : null,
    marketState: typeof quote.marketState === 'string' ? quote.marketState : null,
    lastUpdateTime: instant(quote.regularMarketTime),
  })
}
function historicalData(raw: unknown): MarketHistorical {
  const quotes = object(raw).quotes
  if (!Array.isArray(quotes)) throw new MarketDataError('Yahoo historical response malformed')
  return marketHistoricalSchema.parse(
    quotes.flatMap(raw => {
      const quote = object(raw)
      const date = instant(quote.date)
      const close = finite(quote.close)
      return date === null || close === null ? [] : [{ timestamp: Math.floor(Date.parse(date) / 1000), close }]
    }),
  )
}

function ohlcvData(raw: unknown): MarketOhlcv {
  const quotes = object(raw).quotes
  if (!Array.isArray(quotes)) throw new MarketDataError('Yahoo OHLCV response malformed')
  // A Map keeps the latest entry for duplicate timestamps while sorting below
  // rebuilds ascending order regardless of provider ordering.
  const byTimestamp = new Map<number, MarketOhlcvBar>()
  for (const value of quotes) {
    const bar = object(value)
    const date = instant(bar.date)
    const close = finite(bar.close)
    if (date === null || close === null) continue
    const timestamp = Math.floor(Date.parse(date) / 1000)
    if (!Number.isFinite(timestamp)) continue
    const open = finite(bar.open) ?? close
    // Providers can emit inconsistent high/low. Normalize so the OHLC shape
    // always contains the open and close, without inventing missing prices.
    const high = Math.max(finite(bar.high) ?? close, open, close)
    const low = Math.min(finite(bar.low) ?? close, open, close)
    const rawVolume = finite(bar.volume)
    byTimestamp.set(timestamp, {
      timestamp,
      open,
      high,
      low,
      close,
      volume: rawVolume !== null && rawVolume >= 0 ? rawVolume : null,
    })
  }
  return marketOhlcvSchema.parse([...byTimestamp.values()].sort((a, b) => a.timestamp - b.timestamp))
}

export function rangeStart(range: MarketRange, now: Date) {
  if (range === 'max') return new Date('1970-01-01T00:00:00.000Z')
  const months = { '1mo': 1, '3mo': 3, '6mo': 6, '1y': 12, '5y': 60 }[range]
  const date = new Date(now)
  const day = date.getUTCDate()
  date.setUTCDate(1)
  date.setUTCMonth(date.getUTCMonth() - months)
  const end = new Date(date)
  end.setUTCMonth(end.getUTCMonth() + 1, 0)
  date.setUTCDate(Math.min(day, end.getUTCDate()))
  return date
}

export function createMarketData(options: {
  upstream: YahooUpstream
  now?: () => Date
  timeoutMs?: number
  attemptTimeoutMs?: number
  queueWaitTimeoutMs?: number
  overallTimeoutMs?: number
}) {
  const now = options.now ?? (() => new Date())
  const queue = createYahooQueue({
    attemptTimeoutMs: options.attemptTimeoutMs ?? options.timeoutMs,
    queueWaitTimeoutMs: options.queueWaitTimeoutMs,
    overallTimeoutMs: options.overallTimeoutMs,
  })
  const CACHE_MAX_ENTRIES = 500
  // Entry-count-only bounds let a handful of `range=max` histories reach the
  // pod's memory limit. Charge an approximate retained size and evict from the
  // oldest end until both the count and the byte budget fit.
  const CACHE_MAX_BYTES = 128 * 1024 * 1024
  const cache = new Map<string, { data: unknown; fetchedAt: string; expiresAt: number; bytes: number }>()
  let cacheBytes = 0
  const estimateBytes = (data: unknown) => {
    if (Array.isArray(data)) {
      const sample = data[0]
      // OHLCV bars retain six numeric fields, roughly double a historical
      // `{ timestamp, close }` point, so size the cache budget accordingly.
      const perBar =
        sample !== null &&
        typeof sample === 'object' &&
        'open' in sample &&
        'high' in sample &&
        'low' in sample &&
        'close' in sample
          ? 96
          : 48
      return 64 + data.length * perBar
    }
    return 512
  }
  const evictOldest = () => {
    const oldest = cache.keys().next().value
    if (oldest === undefined) return
    const entry = cache.get(oldest)
    if (entry) cacheBytes -= entry.bytes
    cache.delete(oldest)
  }
  async function read<T>(
    key: string,
    kind: 'quote' | 'historical',
    fetcher: (signal: AbortSignal) => Promise<T>,
    bypass = false,
    ttlSeconds?: number,
    consumerSignal?: AbortSignal,
  ): Promise<MarketRead<T>> {
    if (consumerSignal?.aborted) throw new MarketDataError('Market request cancelled', 'cancelled')
    const cached = cache.get(key)
    if (!bypass && cached && now().getTime() < cached.expiresAt)
      return { data: cached.data as T, source: 'cache', fetchedAt: cached.fetchedAt }
    try {
      const data = await queue.run(key, fetcher, consumerSignal)
      const at = now()
      const bytes = estimateBytes(data)
      // Keep stale entries until capacity eviction; unrelated writes must not erase fallback data.
      if (bytes > CACHE_MAX_BYTES) {
        // A single oversized value is not worth caching; still return it.
      } else {
        const existing = cache.get(key)
        if (existing) cacheBytes -= existing.bytes
        while (cache.size > 0 && (cache.size >= CACHE_MAX_ENTRIES || cacheBytes + bytes > CACHE_MAX_BYTES)) {
          evictOldest()
        }
        cache.set(key, {
          data,
          fetchedAt: at.toISOString(),
          expiresAt: at.getTime() + (ttlSeconds ?? getMarketDataCacheTtlSeconds(kind, at)) * 1000,
          bytes,
        })
        cacheBytes += bytes
      }
      return { data, source: 'upstream', fetchedAt: at.toISOString() }
    } catch (error) {
      if (error instanceof MarketDataError && error.kind === 'cancelled') throw error
      if (cached) return { data: cached.data as T, source: 'stale', fetchedAt: cached.fetchedAt }
      throw error
    }
  }
  function quote(input: string, bypass = false, signal?: AbortSignal) {
    const symbol = marketSymbolSchema.parse(input)
    return read(
      `quote:${symbol}`,
      'quote',
      async signal => quoteData(await options.upstream.quote(symbol, signal), symbol),
      bypass,
      undefined,
      signal,
    )
  }
  function historical(input: string, rangeInput: MarketRange = '1y', bypass = false, signal?: AbortSignal) {
    const symbol = marketSymbolSchema.parse(input)
    const range = marketRangeSchema.parse(rangeInput)
    return read(
      `historical:${symbol}:${range}`,
      'historical',
      async signal => {
        const at = now()
        return historicalData(
          await options.upstream.chart(
            symbol,
            { period1: rangeStart(range, at), period2: at, interval: '1d', return: 'array' },
            signal,
          ),
        )
      },
      bypass,
      undefined,
      signal,
    )
  }
  function ohlcv(
    input: string,
    rangeInput: MarketRange = '1y',
    intervalInput: MarketInterval = '1d',
    bypass = false,
    signal?: AbortSignal,
  ): Promise<MarketRead<MarketOhlcv>> {
    const symbol = marketSymbolSchema.parse(input)
    const range = marketRangeSchema.parse(rangeInput)
    const interval = marketIntervalSchema.parse(intervalInput)
    return read(
      `ohlcv:${symbol}:${range}:${interval}`,
      'historical',
      async upstreamSignal => {
        const at = now()
        return ohlcvData(
          await options.upstream.chart(
            symbol,
            { period1: rangeStart(range, at), period2: at, interval, return: 'array' },
            upstreamSignal,
          ),
        )
      },
      bypass,
      undefined,
      signal,
    )
  }
  function intraday(input: string, consumerSignal?: AbortSignal): Promise<MarketRead<IntradayQuote[]>> {
    const symbol = marketSymbolSchema.parse(input)
    return read(
      `intraday:${symbol}:3:5m`,
      'historical',
      async signal => {
        const at = now()
        const raw = object(
          await options.upstream.chart(
            symbol,
            {
              period1: new Date(at.getTime() - 3 * 86400000),
              period2: at,
              interval: '5m',
              return: 'array',
              // SPX open/high/low must describe the regular session; Yahoo's
              // default includes pre/post bars.
              includePrePost: false,
            },
            signal,
          ),
        )
        if (!Array.isArray(raw.quotes)) throw new MarketDataError('Yahoo intraday response malformed')
        return raw.quotes.flatMap(value => {
          const bar = object(value)
          const date = instant(bar.date)
          const close = finite(bar.close)
          return !date || close === null
            ? []
            : [
                {
                  timestamp: Math.floor(Date.parse(date) / 1000),
                  open: finite(bar.open),
                  high: finite(bar.high),
                  low: finite(bar.low),
                  close,
                  volume: finite(bar.volume),
                },
              ]
        })
      },
      false,
      300,
      consumerSignal,
    )
  }
  function dailyPrices(input: string, rangeInput: MarketRange = '1y', consumerSignal?: AbortSignal) {
    const symbol = marketSymbolSchema.parse(input),
      range = marketRangeSchema.parse(rangeInput)
    assertUsSessionSymbol(symbol)
    return read(
      `daily-prices:${symbol}:${range}`,
      'historical',
      async signal => {
        const at = now(),
          raw = object(
            await options.upstream.chart(
              symbol,
              { period1: rangeStart(range, at), period2: at, interval: '1d', return: 'array' },
              signal,
            ),
          )
        if (!Array.isArray(raw.quotes)) throw new MarketDataError('Yahoo daily response malformed')
        const rows = parseDailyMarketPrices(symbol, raw.quotes)
        if (!rows.length) throw new MarketDataError('Yahoo daily prices unavailable', 'not-found')
        return rows
      },
      true,
      undefined,
      consumerSignal,
    )
  }
  function dailyResearch(
    input: string,
    consumerSignal?: AbortSignal,
  ): Promise<MarketRead<import('@diary/domain/etf-risk').EtfDailyBar[]>> {
    const symbol = marketSymbolSchema.parse(input)
    return read(
      `research-daily:${symbol}:5y`,
      'historical',
      async signal => {
        const at = now(),
          raw = object(
            await options.upstream.chart(
              symbol,
              { period1: rangeStart('5y', at), period2: at, interval: '1d', return: 'array' },
              signal,
            ),
          )
        if (!Array.isArray(raw.quotes)) throw new MarketDataError('Yahoo daily research response malformed')
        return raw.quotes.flatMap(value => {
          const bar = object(value),
            date = instant(bar.date),
            close = finite(bar.close),
            volume = finite(bar.volume)
          return !date || close === null || close <= 0
            ? []
            : [
                {
                  date: date.slice(0, 10),
                  close,
                  high: finite(bar.high),
                  low: finite(bar.low),
                  volume: volume !== null && volume >= 0 && Number.isSafeInteger(volume) ? volume : null,
                },
              ]
        })
      },
      false,
      900,
      consumerSignal,
    )
  }
  /** Complete research contract; the legacy dailyResearch shape intentionally remains unchanged. */
  function dailyResearchBars(
    input: string,
    rangeInput: MarketRange = '5y',
    consumerSignal?: AbortSignal,
  ): Promise<MarketRead<CompleteDailyResearchBar[]>> {
    const symbol = marketSymbolSchema.parse(input),
      range = marketRangeSchema.parse(rangeInput)
    return read(
      `research-daily-bars:${symbol}:${range}`,
      'historical',
      async signal => {
        const at = now(),
          raw = object(
            await options.upstream.chart(
              symbol,
              { period1: rangeStart(range, at), period2: at, interval: '1d', return: 'array' },
              signal,
            ),
          )
        if (!Array.isArray(raw.quotes)) throw new MarketDataError('Yahoo complete daily research response malformed')
        const dates = new Set<string>()
        const rows: CompleteDailyResearchBar[] = []
        for (const value of raw.quotes) {
          const bar = object(value),
            instantValue = instant(bar.date)
          if (!instantValue) throw new MarketDataError('Yahoo complete daily research date malformed')
          const date = calendarDateInTimezone(new Date(instantValue), 'America/New_York')
          if (dates.has(date)) throw new MarketDataError(`Yahoo complete daily research duplicate session ${date}`)
          dates.add(date)
          const nullable = (candidate: unknown) => finite(candidate)
          const adjustedClose = nullable(bar.adjclose ?? bar.adjustedClose)
          const volume = nullable(bar.volume)
          rows.push({
            symbol,
            date,
            open: nullable(bar.open),
            high: nullable(bar.high),
            low: nullable(bar.low),
            close: nullable(bar.close),
            adjustedClose,
            volume,
            priceSourceId: 'YAHOO_CHART',
            volumeSourceId: volume === null ? null : 'YAHOO_CHART',
            adjustmentBasis: adjustedClose === null ? 'unavailable' : 'total_return_rebased',
            volumeBasis: volume === null ? 'unavailable' : 'raw',
            session: 'regular',
            dataAsOf: instantValue,
            retrievedAt: at.toISOString(),
          })
        }
        rows.sort((a, b) => a.date.localeCompare(b.date))
        if (!rows.length) throw new MarketDataError('Yahoo complete daily research data unavailable', 'not-found')
        return rows
      },
      false,
      undefined,
      consumerSignal,
    )
  }
  function fundValuation(input: string, consumerSignal?: AbortSignal) {
    const symbol = marketSymbolSchema.parse(input)
    return read(
      `fund-valuation:${symbol}`,
      'quote',
      async signal => {
        if (!options.upstream.summary) throw new MarketDataError('Fund summary provider unavailable', 'not-found')
        const raw = object(await options.upstream.summary(symbol, signal)),
          detail = object(raw.summaryDetail),
          stats = object(raw.defaultKeyStatistics),
          fees = object(object(raw.fundProfile).feesExpensesInvestment)
        const pick = (...values: unknown[]) => {
          for (const value of values) {
            const n = finite(value)
            if (n !== null && n >= 0) return n
          }
          return null
        }
        const expense = pick(fees.annualReportExpenseRatio, stats.annualReportExpenseRatio),
          yieldRatio = pick(detail.yield, detail.dividendYield, stats.yield)
        return {
          aum: pick(detail.totalAssets, stats.totalAssets),
          expenseRatioPct: expense === null ? null : expense * 100,
          pe: pick(detail.trailingPE),
          pb: pick(stats.priceToBook),
          dividendYieldPct: yieldRatio === null ? null : yieldRatio * 100,
          currency: typeof detail.currency === 'string' ? detail.currency : null,
        }
      },
      false,
      900,
      consumerSignal,
    )
  }
  function monthly(input: string, consumerSignal?: AbortSignal): Promise<MarketRead<MonthlyQuote[]>> {
    const symbol = marketSymbolSchema.parse(input)
    return read(
      `monthly:${symbol}:5y`,
      'historical',
      async signal => {
        const at = now()
        const raw = object(
          await options.upstream.chart(
            symbol,
            { period1: rangeStart('5y', at), period2: at, interval: '1mo', return: 'array' },
            signal,
          ),
        )
        if (!Array.isArray(raw.quotes)) throw new MarketDataError('Yahoo monthly response malformed')
        const byDate = new Map<string, MonthlyQuote>()
        for (const value of raw.quotes) {
          const bar = object(value),
            date = instant(bar.date),
            close = finite(bar.close)
          if (close === null) continue
          if (!date) throw new MarketDataError('Yahoo monthly date malformed')
          const volume = finite(bar.volume)
          if (volume !== null && (!Number.isSafeInteger(volume) || volume < 0))
            throw new MarketDataError('Yahoo monthly volume malformed')
          const row = {
            timestamp: Math.floor(Date.parse(date) / 1000),
            open: finite(bar.open) ?? close,
            high: finite(bar.high) ?? close,
            low: finite(bar.low) ?? close,
            close,
            adjClose: finite(bar.adjclose) ?? close,
            volume,
          }
          if (
            [row.open, row.high, row.low, row.close, row.adjClose].some(
              price => price < 0 || Number(price.toFixed(4)) >= 1000000,
            )
          )
            throw new MarketDataError('Yahoo monthly price out of range')
          byDate.set(date.slice(0, 10), row)
        }
        const rows = [...byDate.values()].sort((a, b) => a.timestamp - b.timestamp)
        if (!rows.length) throw new MarketDataError('Yahoo monthly data unavailable')
        return rows
      },
      true,
      undefined,
      consumerSignal,
    )
  }
  async function quotes(inputs: string[], consumerSignal?: AbortSignal) {
    const symbols = [...new Set(inputs.map(input => marketSymbolSchema.parse(input)))]
    if (symbols.length > 25) throw new RangeError('Quote batch supports at most 25 unique symbols')
    const result = new Map<string, MarketRead<MarketQuote>>()
    const errors: string[] = []
    const remaining = [...symbols]
    await Promise.all(
      Array.from({ length: Math.min(3, remaining.length) }, async () => {
        for (let symbol = remaining.shift(); symbol; symbol = remaining.shift()) {
          try {
            result.set(symbol, await quote(symbol, false, consumerSignal))
          } catch (error) {
            if (error instanceof MarketDataError && error.kind === 'cancelled') throw error
            errors.push(symbol)
          }
        }
      }),
    )
    return { quotes: result, errors }
  }
  return {
    quote,
    historical,
    ohlcv,
    intraday,
    monthly,
    dailyPrices,
    dailyResearch,
    dailyResearchBars,
    fundValuation,
    quotes,
    close: () => queue.close(),
  }
}

export { createYahooUpstream } from './yahoo'
export { createFixtureUpstream } from './fixture.js'
