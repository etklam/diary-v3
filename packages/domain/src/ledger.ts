import {
  addFraction,
  divFraction,
  formatDecimal,
  fraction,
  mulFraction,
  roundRatio,
  subFraction,
  type Fraction,
} from './decimal.js'

const QUANTITY_SCALE = 4
const QUANTITY_FACTOR = 10n ** BigInt(QUANTITY_SCALE)
const COST_SCALE = 8

export interface LedgerEntry {
  id?: string
  symbol: string
  type: 'BUY' | 'SELL'
  quantity: string
  price: string
  tradeDate?: Date | string
  /** Persistence tie-breaker; omitted callers retain stable input order. */
  order?: bigint
}

export interface DecimalHolding {
  symbol: string
  quantity: string
  avgCost: string
  totalCost: string
}

export interface DecimalClosedTrade {
  id: string
  symbol: string
  sellDate: Date
  sellQuantity: string
  sellPrice: string
  avgCostBasis: string
  realizedPnL: string
  realizedPnLPct: string
}

export class LedgerValidationError extends Error {
  constructor(
    readonly symbol: string,
    message: string,
  ) {
    super(message)
  }
}

function multiply(left: Fraction, numerator: bigint, denominator = 1n): Fraction {
  return mulFraction(left, fraction(numerator, denominator))
}

/**
 * Exact fixed-point parse of a decimal string.
 *
 * The write path already constrains ledger input to `numeric(15,4)`, but this
 * is an exported calculation reachable from replayed persistence and from
 * callers that are not that schema. Two inputs would otherwise be converted
 * wrongly and silently: more fraction digits than `scale` are padded rather
 * than truncated, which multiplies the value, and a leading sign would apply
 * to the integer part alone, so `-1.5` would read as `-0.5`.
 */
function scaled(value: string, scale: number): bigint {
  const match = /^(-?)(\d+)(?:\.(\d*))?$/.exec(value)
  if (!match) throw new Error(`Invalid decimal string: ${value}`)
  const fraction = match[3] ?? ''
  if (fraction.length > scale) throw new Error(`Decimal has more than ${scale} fraction digits: ${value}`)
  const magnitude = BigInt(match[2]!) * 10n ** BigInt(scale) + BigInt(fraction.padEnd(scale, '0') || '0')
  return match[1] ? -magnitude : magnitude
}

function fractionDecimal(value: Fraction, scale: number): string {
  const scaled = multiply(value, 10n ** BigInt(scale))
  return formatDecimal(roundRatio(scaled.numerator, scaled.denominator), scale)
}

function costDecimal(value: Fraction): string {
  return formatDecimal(roundRatio(value.numerator, value.denominator), COST_SCALE)
}

export function roundDecimalString(value: string, scale: number): string {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value)
  if (!match) throw new Error('Invalid decimal string')
  const decimalPart = match[3] ?? ''
  const numerator = BigInt(`${match[2]}${decimalPart}`) * (match[1] ? -1n : 1n)
  return fractionDecimal(fraction(numerator, 10n ** BigInt(decimalPart.length)), scale)
}

/** Exact chronological average-cost replay. Invalid SELL rows fail the write path. */
export function replayLedger(entries: readonly LedgerEntry[]) {
  const ordered = entries
    .map((entry, index) => ({ entry, index }))
    .sort((left, right) => {
      const leftTime = left.entry.tradeDate ? new Date(left.entry.tradeDate).getTime() : 0
      const rightTime = right.entry.tradeDate ? new Date(right.entry.tradeDate).getTime() : 0
      const dateDifference = leftTime - rightTime
      if (dateDifference !== 0) return dateDifference
      if (left.entry.order !== undefined && right.entry.order !== undefined) {
        return left.entry.order < right.entry.order ? -1 : left.entry.order > right.entry.order ? 1 : 0
      }
      return left.index - right.index
    })
  const positions = new Map<string, { quantity: bigint; totalCost: Fraction }>()
  const closedTrades: DecimalClosedTrade[] = []

  for (const { entry, index } of ordered) {
    const symbol = entry.symbol.trim().toUpperCase()
    const quantity = scaled(entry.quantity, QUANTITY_SCALE)
    const price = scaled(entry.price, QUANTITY_SCALE)
    // This module is exported and can be reached without the API's positive
    // numeric schema. A negative SELL would increase the position and a zero
    // price would make a later cost-basis division throw a generic error.
    if (quantity <= 0n || price <= 0n)
      throw new LedgerValidationError(symbol, `Quantity and price must be positive for ${symbol}`)
    const position = positions.get(symbol) ?? { quantity: 0n, totalCost: fraction(0n) }
    if (entry.type === 'BUY') {
      position.quantity += quantity
      position.totalCost = addFraction(position.totalCost, fraction(quantity * price))
      positions.set(symbol, position)
      continue
    }
    if (position.quantity === 0n) {
      throw new LedgerValidationError(symbol, `No ${symbol} holding is available to sell`)
    }
    if (quantity > position.quantity) {
      throw new LedgerValidationError(symbol, `${symbol} sell quantity exceeds the available holding`)
    }
    const costBasis = multiply(position.totalCost, quantity, position.quantity)
    const proceeds = fraction(quantity * price)
    const realizedPnL = subFraction(proceeds, costBasis)
    const realizedPnLPct = multiply(divFraction(realizedPnL, costBasis), 100n)
    closedTrades.push({
      id: entry.id ?? String(index + 1),
      symbol,
      sellDate: new Date(entry.tradeDate ?? 0),
      sellQuantity: formatDecimal(quantity, QUANTITY_SCALE),
      sellPrice: formatDecimal(price, QUANTITY_SCALE),
      avgCostBasis: costDecimal(multiply(position.totalCost, QUANTITY_FACTOR, position.quantity)),
      realizedPnL: costDecimal(realizedPnL),
      realizedPnLPct: fractionDecimal(realizedPnLPct, COST_SCALE),
    })
    position.quantity -= quantity
    position.totalCost = subFraction(position.totalCost, costBasis)
    if (position.quantity === 0n) positions.delete(symbol)
    else positions.set(symbol, position)
  }

  const holdings: DecimalHolding[] = [...positions.entries()].map(([symbol, position]) => ({
    symbol,
    quantity: formatDecimal(position.quantity, QUANTITY_SCALE),
    totalCost: costDecimal(position.totalCost),
    avgCost: costDecimal(multiply(position.totalCost, QUANTITY_FACTOR, position.quantity)),
  }))
  return { holdings, closedTrades }
}
