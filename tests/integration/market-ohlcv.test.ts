import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { serve } from '@hono/node-server'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../../apps/api/src/app'
import { createMarketData, MarketDataError, type YahooUpstream } from '../../apps/api/src/market-data'
import { provisionTestDatabase } from '../support/database'

let database: Awaited<ReturnType<typeof provisionTestDatabase>>
let server: ReturnType<typeof serve>
let baseUrl: string
let chart: ReturnType<typeof vi.fn<YahooUpstream['chart']>>

const clock = new Date('2026-09-04T15:00:00Z')

beforeAll(async () => {
  database = await provisionTestDatabase('market_ohlcv')
})
beforeEach(async () => {
  chart = vi.fn<YahooUpstream['chart']>(async (symbol, options) => {
    if (symbol === 'UNKNOWN') throw new MarketDataError('Synthetic unavailable OHLCV', 'not-found')
    const spacing = options.interval === '1d' ? 1 : options.interval === '1wk' ? 7 : 30
    const close = options.interval === '1d' ? 10 : options.interval === '1wk' ? 20 : 30
    return {
      quotes: [
        {
          date: new Date('2026-09-01T15:00:00Z'),
          open: close - 1,
          high: close + 2,
          low: close - 2,
          close,
          volume: 1_000,
        },
        {
          date: new Date(Date.UTC(2026, 8, 1 + spacing, 15)),
          open: close,
          high: close + 3,
          low: close - 1,
          close: close + 1,
          volume: 2_000,
        },
      ],
    }
  })
  const app = createApp({
    db: database.db,
    marketData: createMarketData({
      upstream: { quote: async symbol => ({ symbol, regularMarketPrice: 100 }), chart },
      now: () => clock,
    }),
    now: () => clock,
    config: {
      jwtSecret: 'market-ohlcv-test-secret-with-at-least-32-characters',
      nodeEnv: 'test',
      trustProxy: false,
      webOrigin: 'http://127.0.0.1',
    },
  })
  server = serve({ fetch: app.fetch, hostname: '127.0.0.1', port: 0 })
  await once(server, 'listening')
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
afterEach(async () => {
  server.close()
  await once(server, 'close')
})
afterAll(async () => {
  await database?.dispose()
})

describe('public OHLCV HTTP route', () => {
  it('serves guests normalized OHLCV bars with freshness metadata', async () => {
    const response = await fetch(`${baseUrl}/api/market/ohlcv?symbol=AAPL&range=1mo`)
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('x-market-data-source')).toBe('upstream')
    expect(response.headers.get('x-market-data-fetched-at')).toBe(clock.toISOString())
    expect(await response.json()).toEqual([
      { timestamp: 1788274800, open: 9, high: 12, low: 8, close: 10, volume: 1_000 },
      { timestamp: 1788361200, open: 10, high: 13, low: 9, close: 11, volume: 2_000 },
    ])
    expect(chart.mock.calls[0]?.[1]).toMatchObject({ interval: '1d' })
  })

  it('passes week and month intervals through and caches per interval', async () => {
    const daily = await fetch(`${baseUrl}/api/market/ohlcv?symbol=AAPL&range=1y&interval=1d`)
    expect((await daily.json())[0].close).toBe(10)
    expect(
      (await fetch(`${baseUrl}/api/market/ohlcv?symbol=AAPL&range=1y&interval=1d`)).headers.get('x-market-data-source'),
    ).toBe('cache')
    const weekly = await fetch(`${baseUrl}/api/market/ohlcv?symbol=AAPL&range=1y&interval=1wk`)
    expect((await weekly.json())[0].close).toBe(20)
    expect(chart.mock.calls.at(-1)?.[1]).toMatchObject({ interval: '1wk' })
    const monthly = await fetch(`${baseUrl}/api/market/ohlcv?symbol=AAPL&range=1y&interval=1mo`)
    expect((await monthly.json())[0].close).toBe(30)
    expect(chart.mock.calls.at(-1)?.[1]).toMatchObject({ interval: '1mo' })
    expect(chart).toHaveBeenCalledTimes(3)
  })

  it('rejects invalid symbols, ranges, intervals and unknown query keys', async () => {
    for (const path of [
      '/api/market/ohlcv',
      '/api/market/ohlcv?symbol=AAPL&range=invalid',
      '/api/market/ohlcv?symbol=AAPL&interval=5m',
      '/api/market/ohlcv?symbol=AAPL&nocache=1',
      '/api/market/ohlcv?symbol=bad%20symbol',
    ]) {
      const response = await fetch(baseUrl + path)
      expect(response.status).toBe(400)
      expect((await response.json()).data.code).toBe('SYS_VALIDATION_ERROR')
    }
    expect(chart).not.toHaveBeenCalled()
  })

  it('sanitizes upstream failures into the shared error envelope', async () => {
    const response = await fetch(`${baseUrl}/api/market/ohlcv?symbol=UNKNOWN`)
    expect(response.status).toBe(502)
    const error = await response.json()
    expect(error.data.code).toBe('SYS_EXTERNAL_SERVICE_ERROR')
    expect(JSON.stringify(error)).not.toContain('Synthetic')
  })
})
