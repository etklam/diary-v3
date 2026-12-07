import { describe, expect, it } from 'vitest'
import type { PortfolioValuationResponse } from '@diary/contracts/portfolio'
import type { PortfolioLedgerResponse } from '@diary/contracts/portfolio-overview'
import {
  buildHoldingDisplayRows,
  filterAndSortHoldings,
  nextHoldingsSort,
  type HoldingDisplayRow,
} from '../../apps/web/app/holdings-view'

type LedgerHolding = PortfolioLedgerResponse['holdings'][number]
type QuoteHolding = PortfolioValuationResponse['holdings'][number]

function ledger(symbol: string, quantity: string, totalCost: string): LedgerHolding {
  return { symbol, quantity, avgCost: totalCost, totalCost }
}

function quote(
  symbol: string,
  quantity: number,
  totalCost: number,
  price: number | undefined,
  extra: Pick<QuoteHolding, 'source' | 'quoteAsOf'> = {},
): QuoteHolding {
  return { symbol, quantity, avgCost: totalCost, totalCost, price, ...extra }
}

function valuation(holdings: QuoteHolding[], currentMarketValue: number | null): PortfolioValuationResponse {
  return {
    holdings,
    valuation: {
      totalHoldings: holdings.length,
      totalCost: holdings.reduce((sum, row) => sum + row.totalCost, 0),
      currentMarketValue,
      unrealizedAmount: null,
      unrealizedPct: null,
      totalDayChange: null,
      totalDayChangePercent: null,
      largestPositionPct: null,
      top3ConcentrationPct: null,
      activePositionCount: holdings.length,
      concentrationWarning: false,
      largestPositionSymbol: null,
      pricedPositionCount: holdings.filter(row => row.price !== undefined).length,
      unpricedPositionCount: holdings.filter(row => row.price === undefined).length,
      pricedCostBasis: 0,
      unpricedCostBasis: 0,
      quoteCoveragePct: 0,
      valuationAsOf: null,
      staleQuoteCount: 0,
      valuationStatus: holdings.length ? 'complete' : 'empty',
      unsupportedMetrics: ['ytdReturn', 'realCashPercentage', 'sectorConcentration'],
    },
    quoteErrors: [],
    marketState: 'REGULAR',
  }
}

const fixedNow = Date.parse('2026-09-05T12:00:00.000Z')
const recentQuote = '2026-09-05T11:00:00.000Z'
const ancientQuote = '2026-08-01T10:00:00.000Z'

function fixtureRows(): HoldingDisplayRow[] {
  const holdings = [ledger('AAA', '2', '100'), ledger('BBB', '1', '50'), ledger('CCC', '3', '30')]
  const quotes = valuation(
    [quote('AAA', 2, 100, 60, { quoteAsOf: recentQuote }), quote('BBB', 1, 50, 40, { quoteAsOf: recentQuote })],
    160,
  )
  return buildHoldingDisplayRows(holdings, quotes, fixedNow)
}

describe('buildHoldingDisplayRows', () => {
  it('derives value, gain/loss, return and weight from priced positions only', () => {
    const [aaa, bbb, ccc] = fixtureRows()
    expect(aaa).toMatchObject({
      symbol: 'AAA',
      totalCost: 100,
      price: 60,
      value: 120,
      pnl: 20,
      returnPct: 20,
      weightPct: 75,
      stale: false,
    })
    expect(bbb).toMatchObject({ symbol: 'BBB', value: 40, pnl: -10, returnPct: -20, weightPct: 25 })
    // An unpriced position stays absent rather than becoming a zero figure.
    expect(ccc).toMatchObject({ symbol: 'CCC', price: undefined, value: null, pnl: null, returnPct: null })
    expect(ccc?.weightPct).toBeNull()
  })

  it('guards the return calculation when the cost basis is zero', () => {
    const rows = buildHoldingDisplayRows(
      [ledger('ZERO', '1', '0')],
      valuation([quote('ZERO', 1, 0, 5, { quoteAsOf: recentQuote })], 5),
      fixedNow,
    )
    expect(rows[0]).toMatchObject({ value: 5, pnl: 5, returnPct: null, weightPct: 100 })
  })

  it('ignores a quote whose quantity or cost no longer matches the ledger row', () => {
    const rows = buildHoldingDisplayRows(
      [ledger('AAA', '2', '100')],
      valuation([quote('AAA', 3, 100, 60, { quoteAsOf: recentQuote })], 180),
      fixedNow,
    )
    expect(rows[0]).toMatchObject({ price: undefined, value: null, pnl: null, returnPct: null, weightPct: null })
  })

  it('marks provider-stale and aged quotes without hiding their figures', () => {
    const rows = buildHoldingDisplayRows(
      [ledger('STALE', '1', '50'), ledger('OLD', '1', '50')],
      valuation(
        [
          quote('STALE', 1, 50, 60, { source: 'stale', quoteAsOf: recentQuote }),
          quote('OLD', 1, 50, 60, { quoteAsOf: ancientQuote }),
        ],
        120,
      ),
      fixedNow,
    )
    expect(rows.map(row => row.stale)).toEqual([true, true])
    expect(rows[1]?.quoteAsOf).toBe(ancientQuote)
  })
})

describe('nextHoldingsSort', () => {
  it('starts symbols ascending and figures descending, then toggles', () => {
    expect(nextHoldingsSort(null, 'symbol')).toEqual({ key: 'symbol', direction: 'asc' })
    expect(nextHoldingsSort(null, 'returnPct')).toEqual({ key: 'returnPct', direction: 'desc' })
    expect(nextHoldingsSort({ key: 'symbol', direction: 'asc' }, 'symbol')).toEqual({
      key: 'symbol',
      direction: 'desc',
    })
    expect(nextHoldingsSort({ key: 'value', direction: 'desc' }, 'value')).toEqual({ key: 'value', direction: 'asc' })
    expect(nextHoldingsSort({ key: 'value', direction: 'asc' }, 'pnl')).toEqual({ key: 'pnl', direction: 'desc' })
  })
})

describe('filterAndSortHoldings', () => {
  it('filters by symbol substring without regard to case or surrounding space', () => {
    const rows = fixtureRows()
    expect(filterAndSortHoldings(rows, 'bb', null).map(row => row.symbol)).toEqual(['BBB'])
    expect(filterAndSortHoldings(rows, '  a  ', null).map(row => row.symbol)).toEqual(['AAA'])
    expect(filterAndSortHoldings(rows, 'zzz', null)).toEqual([])
    // Filtering never mutates the source order.
    expect(rows.map(row => row.symbol)).toEqual(['AAA', 'BBB', 'CCC'])
  })

  it('keeps unpriced positions last in both directions', () => {
    const rows = fixtureRows()
    expect(filterAndSortHoldings(rows, '', { key: 'returnPct', direction: 'desc' }).map(row => row.symbol)).toEqual([
      'AAA',
      'BBB',
      'CCC',
    ])
    expect(filterAndSortHoldings(rows, '', { key: 'returnPct', direction: 'asc' }).map(row => row.symbol)).toEqual([
      'BBB',
      'AAA',
      'CCC',
    ])
    expect(filterAndSortHoldings(rows, '', { key: 'weightPct', direction: 'desc' }).map(row => row.symbol)).toEqual([
      'AAA',
      'BBB',
      'CCC',
    ])
  })

  it('sorts symbols both ways and breaks numeric ties by symbol', () => {
    const rows = fixtureRows()
    expect(filterAndSortHoldings(rows, '', { key: 'symbol', direction: 'asc' }).map(row => row.symbol)).toEqual([
      'AAA',
      'BBB',
      'CCC',
    ])
    expect(filterAndSortHoldings(rows, '', { key: 'symbol', direction: 'desc' }).map(row => row.symbol)).toEqual([
      'CCC',
      'BBB',
      'AAA',
    ])

    const tied = buildHoldingDisplayRows(
      [ledger('ZZZ', '1', '100'), ledger('AAA', '1', '100')],
      valuation(
        [quote('ZZZ', 1, 100, 110, { quoteAsOf: recentQuote }), quote('AAA', 1, 100, 110, { quoteAsOf: recentQuote })],
        220,
      ),
      fixedNow,
    )
    expect(filterAndSortHoldings(tied, '', { key: 'returnPct', direction: 'desc' }).map(row => row.symbol)).toEqual([
      'AAA',
      'ZZZ',
    ])
    expect(filterAndSortHoldings(tied, '', { key: 'returnPct', direction: 'asc' }).map(row => row.symbol)).toEqual([
      'AAA',
      'ZZZ',
    ])
  })
})
