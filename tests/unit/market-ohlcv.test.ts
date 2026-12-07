import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMarketData, MarketDataError, type YahooUpstream } from '../../apps/api/src/market-data'

const now = new Date('2026-09-04T15:00:00Z')

function upstream(chart: YahooUpstream['chart']): YahooUpstream {
  return {
    quote: async symbol => ({ symbol, regularMarketPrice: 100 }),
    chart,
  }
}

afterEach(() => vi.useRealTimers())

describe('OHLCV market reads', () => {
  it('normalizes missing and inconsistent OHLC values and preserves nullable volume', async () => {
    const chart = vi.fn<YahooUpstream['chart']>(async () => ({
      quotes: [
        // Missing open defaults to close; high below close is raised to include it.
        { date: new Date('2026-09-01T15:00:00Z'), high: 9, low: 8, close: 10 },
        // Inconsistent high/low are tightened around open and close.
        { date: new Date('2026-09-02T15:00:00Z'), open: 12, high: 11, low: 13, close: 10, volume: 0 },
        // Negative and non-finite volume become null.
        { date: new Date('2026-09-03T15:00:00Z'), open: 10, high: 11, low: 9, close: 10, volume: -5 },
        {
          date: new Date('2026-09-04T15:00:00Z'),
          open: 10,
          high: 11,
          low: 9,
          close: 10,
          volume: Number.POSITIVE_INFINITY,
        },
      ],
    }))
    const market = createMarketData({ upstream: upstream(chart), now: () => now })
    const read = await market.ohlcv('AAPL', '1mo', '1d')
    expect(read.source).toBe('upstream')
    expect(read.data).toEqual([
      { timestamp: 1788274800, open: 10, high: 10, low: 8, close: 10, volume: null },
      { timestamp: 1788361200, open: 12, high: 12, low: 10, close: 10, volume: 0 },
      { timestamp: 1788447600, open: 10, high: 11, low: 9, close: 10, volume: null },
      { timestamp: 1788534000, open: 10, high: 11, low: 9, close: 10, volume: null },
    ])
  })

  it('skips non-finite timestamps and closes, sorts ascending and keeps the latest duplicate', async () => {
    const chart = vi.fn<YahooUpstream['chart']>(async () => ({
      quotes: [
        { date: new Date('2026-09-03T15:00:00Z'), open: 1, high: 2, low: 1, close: 2, volume: 10 },
        { date: new Date('invalid'), open: 1, high: 2, low: 1, close: 2, volume: 10 },
        { date: new Date('2026-09-02T15:00:00Z'), close: null },
        // Duplicate timestamp: keep the later entry.
        { date: new Date('2026-09-03T15:00:00Z'), open: 3, high: 4, low: 2, close: 3, volume: 20 },
        { date: new Date('2026-09-01T15:00:00Z'), open: 1, high: 2, low: 1, close: 1, volume: 5 },
      ],
    }))
    const market = createMarketData({ upstream: upstream(chart), now: () => now })
    const { data } = await market.ohlcv('AAPL', '1mo', '1d')
    expect(data.map(bar => [bar.timestamp, bar.close])).toEqual([
      [1788274800, 1],
      [1788447600, 3],
    ])
    expect(data[1]?.volume).toBe(20)
  })

  it('passes the interval through and caches per range and interval', async () => {
    const chart = vi.fn<YahooUpstream['chart']>(async () => ({ quotes: [] }))
    const market = createMarketData({ upstream: upstream(chart), now: () => now })

    expect((await market.ohlcv('AAPL', '1y', '1wk')).source).toBe('upstream')
    expect(chart).toHaveBeenCalledTimes(1)
    expect(chart.mock.calls[0]?.[1]).toMatchObject({ interval: '1wk' })

    expect((await market.ohlcv('AAPL', '1y', '1wk')).source).toBe('cache')
    expect(chart).toHaveBeenCalledTimes(1)

    expect((await market.ohlcv('AAPL', '1y', '1mo')).source).toBe('upstream')
    expect(chart).toHaveBeenCalledTimes(2)
    expect(chart.mock.calls[1]?.[1]).toMatchObject({ interval: '1mo' })

    expect((await market.ohlcv('AAPL', '1y', '1wk', true)).source).toBe('upstream')
    expect(chart).toHaveBeenCalledTimes(3)
  })

  it('serves stale cached bars when a later provider read fails', async () => {
    let failing = false
    const chart = vi.fn<YahooUpstream['chart']>(async () => {
      if (failing) throw new MarketDataError('Synthetic OHLCV failure', 'not-found')
      return {
        quotes: [{ date: new Date('2026-09-01T15:00:00Z'), open: 1, high: 2, low: 1, close: 1, volume: 5 }],
      }
    })
    let clock = new Date(now)
    const market = createMarketData({ upstream: upstream(chart), now: () => clock })
    const first = await market.ohlcv('AAPL', '1y', '1d')
    expect(first.source).toBe('upstream')
    clock = new Date(clock.getTime() + 86_400_001)
    failing = true
    const stale = await market.ohlcv('AAPL', '1y', '1d')
    expect(stale.source).toBe('stale')
    expect(stale.fetchedAt).toBe(first.fetchedAt)
    expect(stale.data).toEqual(first.data)
  })

  it('rejects a malformed provider payload instead of returning invented bars', async () => {
    const chart = vi.fn<YahooUpstream['chart']>(async () => ({ notQuotes: true }))
    const market = createMarketData({ upstream: upstream(chart), now: () => now })
    await expect(market.ohlcv('AAPL', '1y', '1d')).rejects.toBeInstanceOf(MarketDataError)
  })
})
