import type { PortfolioValuationResponse } from '@diary/contracts/portfolio'
import type { PortfolioLedgerResponse } from '@diary/contracts/portfolio-overview'

export type HoldingLedgerRow = PortfolioLedgerResponse['holdings'][number]
export type HoldingsSortKey = 'symbol' | 'totalCost' | 'value' | 'pnl' | 'returnPct' | 'weightPct'
export type SortDirection = 'asc' | 'desc'
export type HoldingsSort = { key: HoldingsSortKey; direction: SortDirection } | null

export type HoldingDisplayRow = {
  row: HoldingLedgerRow
  symbol: string
  totalCost: number
  price: number | undefined
  value: number | null
  pnl: number | null
  returnPct: number | null
  weightPct: number | null
  stale: boolean
  quoteAsOf: string | undefined
}

const STALE_QUOTE_WINDOW_MS = 72 * 3600_000

/** Build holdings display rows without turning missing quotes into zero. */
export function buildHoldingDisplayRows(
  holdings: readonly HoldingLedgerRow[],
  valuation: PortfolioValuationResponse | null,
  nowMs = Date.now(),
): HoldingDisplayRow[] {
  const totalMarketValue = valuation?.valuation.currentMarketValue ?? null
  return holdings.map(row => {
    const quantityNum = Number(row.quantity)
    const totalCostNum = Number(row.totalCost)
    const quote = valuation?.holdings.find(item => item.symbol === row.symbol)
    const compatible = Boolean(quote && quote.quantity === quantityNum && quote.totalCost === totalCostNum)
    const price = compatible ? quote?.price : undefined
    const value = price === undefined ? null : price * quantityNum
    const pnl = value === null ? null : value - totalCostNum
    const returnPct = pnl !== null && totalCostNum > 0 ? (pnl / totalCostNum) * 100 : null
    const weightPct =
      value !== null && totalMarketValue !== null && totalMarketValue > 0 ? (value / totalMarketValue) * 100 : null
    const stale = Boolean(
      quote?.source === 'stale' || (quote?.quoteAsOf && nowMs - Date.parse(quote.quoteAsOf) > STALE_QUOTE_WINDOW_MS),
    )
    return {
      row,
      symbol: row.symbol,
      totalCost: totalCostNum,
      price,
      value,
      pnl,
      returnPct,
      weightPct,
      stale,
      quoteAsOf: quote?.quoteAsOf,
    }
  })
}

/** Cycle sort state cleanly: symbol starts ascending; numeric figures start descending. */
export function nextHoldingsSort(current: HoldingsSort, key: HoldingsSortKey): HoldingsSort {
  if (current?.key === key) {
    return { key, direction: current.direction === 'asc' ? 'desc' : 'asc' }
  }
  return { key, direction: key === 'symbol' ? 'asc' : 'desc' }
}

/** Filter holdings by symbol substring and sort while keeping null values last. */
export function filterAndSortHoldings(
  rows: readonly HoldingDisplayRow[],
  filter: string,
  sort: HoldingsSort,
): HoldingDisplayRow[] {
  const needle = filter.trim().toUpperCase()
  const filtered = needle ? rows.filter(item => item.symbol.toUpperCase().includes(needle)) : [...rows]
  if (!sort) return filtered
  const { key, direction } = sort
  return filtered.sort((a, b) => {
    if (key === 'symbol') {
      const cmp = a.symbol.localeCompare(b.symbol)
      return direction === 'asc' ? cmp : -cmp
    }
    const av = a[key]
    const bv = b[key]
    if (av === null && bv === null) return a.symbol.localeCompare(b.symbol)
    if (av === null) return 1
    if (bv === null) return -1
    const diff = direction === 'asc' ? av - bv : bv - av
    return diff !== 0 ? diff : a.symbol.localeCompare(b.symbol)
  })
}
