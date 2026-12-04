import { marketUniverse, type Database } from '@diary/db'
import { and, eq, inArray } from 'drizzle-orm'
import type { Pool, PoolClient } from 'pg'
import { MARKET_STATE_SYMBOLS, MARKET_STATE_UNIVERSE_KEY } from './market-state-universe.js'
import { upsertMarketUniverseItem } from './market-state-persistence.js'

type QuoteRead = { source: 'upstream' | 'cache' | 'stale'; data: unknown }
type MarketQuoteProvider = { quote: (symbol: string, bypass?: boolean) => Promise<QuoteRead> }

export interface MarketStateSeedResult {
  universeKey: string
  symbolCount: number
  successCount: number
  failedCount: number
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {}
}

export async function runMarketStateSeed(dependencies: {
  db: Database
  pool?: Pick<Pool, 'connect'>
  market: MarketQuoteProvider
}): Promise<MarketStateSeedResult> {
  let lock: PoolClient | null = null
  const lockKey = `diary:market-state:${MARKET_STATE_UNIVERSE_KEY}`
  let acquired = false
  let successCount = 0
  let failedCount = 0
  try {
    lock = dependencies.pool ? await dependencies.pool.connect() : null
    if (lock) {
      acquired =
        (await lock.query('SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS acquired', [lockKey])).rows[0]
          ?.acquired === true
      if (!acquired) throw new Error('This market state universe is already updating')
    }
    for (const symbol of MARKET_STATE_SYMBOLS) {
      let raw: Record<string, unknown>
      try {
        const read = await dependencies.market.quote(symbol, true)
        if (read.source === 'stale') throw new Error('Stale quote')
        raw = record(read.data)
      } catch {
        failedCount += 1
        continue
      }
      // The normalized market quote intentionally exposes no provider metadata;
      // the configured basket remains explicit and gets safe fallback labels.
      await upsertMarketUniverseItem(dependencies.db, {
        symbol,
        name:
          typeof raw.longName === 'string' && raw.longName.trim()
            ? raw.longName.trim()
            : typeof raw.shortName === 'string' && raw.shortName.trim()
              ? raw.shortName.trim()
              : symbol,
        exchange:
          typeof raw.fullExchangeName === 'string' && raw.fullExchangeName.trim()
            ? raw.fullExchangeName.trim()
            : typeof raw.exchange === 'string' && raw.exchange.trim()
              ? raw.exchange.trim()
              : 'UNKNOWN',
      })
      successCount += 1
    }
    // The batch reads every active stock in this table, so a symbol removed
    // from the configured basket must not silently stay in the universe. Only
    // deactivate when at least one symbol succeeded, so a provider outage does
    // not empty the universe.
    if (successCount > 0) {
      const keep = new Set<string>(MARKET_STATE_SYMBOLS)
      const active = await dependencies.db
        .select({ symbol: marketUniverse.symbol })
        .from(marketUniverse)
        .where(and(eq(marketUniverse.isActive, true), eq(marketUniverse.assetType, 'stock')))
      const stale = active.map(row => row.symbol).filter(symbol => !keep.has(symbol))
      if (stale.length > 0)
        await dependencies.db
          .update(marketUniverse)
          .set({ isActive: false, updatedAt: new Date() })
          .where(inArray(marketUniverse.symbol, stale))
    }
  } finally {
    if (lock) {
      let discard = false
      try {
        if (acquired) await lock.query('SELECT pg_advisory_unlock(hashtextextended($1,0))', [lockKey])
      } catch {
        discard = true
      } finally {
        lock.release(discard)
      }
    }
  }
  return { universeKey: MARKET_STATE_UNIVERSE_KEY, symbolCount: MARKET_STATE_SYMBOLS.length, successCount, failedCount }
}
