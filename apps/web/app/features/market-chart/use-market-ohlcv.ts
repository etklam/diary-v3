import { useCallback, useEffect, useState } from 'react'
import { marketOhlcvSchema, type MarketInterval, type MarketOhlcvBar, type MarketRange } from '@diary/contracts/market'
import { api } from '../../api-client'

export type MarketOhlcvState = {
  bars: MarketOhlcvBar[]
  loading: boolean
  failed: boolean
  stale: boolean
  /** Increments when the reader asks for another attempt. */
  reloadToken: number
  retry: () => void
}

/**
 * Load OHLCV bars for the current symbol/range/interval.
 *
 * The previous selection's bars are cleared as soon as the request starts so
 * drawing tools can never persist levels against another symbol's prices.
 */
export function useMarketOhlcv(symbol: string, range: MarketRange, interval: MarketInterval): MarketOhlcvState {
  const [bars, setBars] = useState<MarketOhlcvBar[]>([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [stale, setStale] = useState(false)
  const [reloadToken, setReloadToken] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setFailed(false)
    setStale(false)
    // Never leave the previous selection's bars on screen: until the new
    // request resolves they would show another symbol/interval's prices and
    // the drawing tools would persist levels against the wrong bars.
    setBars([])

    api
      .GET('/api/market/ohlcv', {
        params: { query: { symbol, range, interval } },
        signal: controller.signal,
      })
      .then(result => {
        if (controller.signal.aborted) return
        const parsed = marketOhlcvSchema.safeParse(result.data)
        if (!result.response.ok || !parsed.success) {
          setFailed(true)
          setBars([])
          return
        }
        setBars(parsed.data)
        setStale(result.response.headers.get('x-market-data-source') === 'stale')
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setFailed(true)
          setBars([])
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    return () => controller.abort()
  }, [symbol, range, interval, reloadToken])

  const retry = useCallback(() => setReloadToken(value => value + 1), [])

  return { bars, loading, failed, stale, reloadToken, retry }
}
