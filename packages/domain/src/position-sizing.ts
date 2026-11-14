export type PositionSizingRounding = 'down' | 'nearest' | 'up'

export interface PositionSizingStrategy {
  id: 'pyramid' | 'pyramid-variant' | 'rectangular' | 'inverted-pyramid'
  ratios: readonly number[]
}

export const positionSizingStrategies = [
  { id: 'pyramid', ratios: [40, 30, 20, 10] },
  { id: 'pyramid-variant', ratios: [20, 20, 30, 20, 10] },
  { id: 'rectangular', ratios: [30, 30, 30, 10] },
  { id: 'inverted-pyramid', ratios: [10, 20, 30, 40] },
] as const satisfies readonly PositionSizingStrategy[]

export type PositionSizingStrategyId = (typeof positionSizingStrategies)[number]['id']

export interface PositionSizingInput {
  capital: number
  stockPrice: number
  ratios: readonly number[]
  reserveCashPercent: number
  roundingMode: PositionSizingRounding
}

export interface PositionSizingBatch {
  ratio: number
  amount: number
  shares: number
  actualAmount: number
  cumulativeShares: number
  cumulativeAmount: number
}

export interface PositionSizingSummary {
  totalShares: number
  totalInvested: number
  avgPrice: number
  reservedCash: number
  unallocatedCash: number
  totalRemainingCash: number
  utilizationRate: number
  isOverBudget: boolean
  overBudgetAmount: number
}

export interface PositionSizingOutput {
  results: PositionSizingBatch[]
  summary: PositionSizingSummary | null
  warnings: string[]
}

export function validatePositionSizingRatios(ratios: readonly number[]): { sum: number; isValid: boolean } {
  const sum = ratios.reduce((total, ratio) => total + ratio, 0)
  return { sum, isValid: Math.abs(sum - 100) < 0.01 }
}

function validateInput(input: PositionSizingInput) {
  const finite = [input.capital, input.stockPrice, input.reserveCashPercent, ...input.ratios]
  if (finite.some(value => !Number.isFinite(value))) throw new RangeError('Position sizing values must be finite')
  if (input.ratios.length === 0 || input.ratios.some(ratio => ratio < 0))
    throw new RangeError('Position sizing ratios must be non-negative')
  if (input.reserveCashPercent < 0 || input.reserveCashPercent > 100)
    throw new RangeError('Reserve cash must be between 0 and 100 percent')
  if (!['down', 'nearest', 'up'].includes(input.roundingMode))
    throw new RangeError('Unknown position sizing rounding mode')
}

/**
 * Money and price inputs are scaled to integer millionths before any division.
 * Binary floating point turns an exact budget into a fraction of a share:
 * `1100 / 1.1` is `999.9999999999999`, which floors to 999 shares, and
 * `243 * 2.06` is `500.58000000000004`, which reports a false budget overrun.
 */
const UNIT_SCALE = 6
const UNIT_FACTOR = 10n ** BigInt(UNIT_SCALE)
const PERCENT_DIVISOR = 100n * UNIT_FACTOR

function toUnits(value: number): bigint {
  return BigInt(Math.round(value * Number(UNIT_FACTOR)))
}

function fromUnits(units: bigint): number {
  return Number(units) / Number(UNIT_FACTOR)
}

function floorDiv(numerator: bigint, denominator: bigint): bigint {
  const quotient = numerator / denominator
  return numerator % denominator !== 0n && numerator < 0n !== denominator < 0n ? quotient - 1n : quotient
}

function roundHalfUp(numerator: bigint, denominator: bigint): bigint {
  const quotient = numerator / denominator
  return (numerator % denominator) * 2n >= denominator ? quotient + 1n : quotient
}

/** Apply a percentage to a scaled amount without leaving integer arithmetic. */
function percentOf(amount: bigint, percent: number): bigint {
  return roundHalfUp(amount * toUnits(percent), PERCENT_DIVISOR)
}

function calculateShares(amount: bigint, price: bigint, mode: PositionSizingRounding): number {
  if (price <= 0n) return 0
  const whole = amount / price
  const shares =
    mode === 'down' ? whole : mode === 'up' ? whole + (amount % price > 0n ? 1n : 0n) : roundHalfUp(amount, price)
  return Number(shares > 0n ? shares : 0n)
}

/** Frozen source formula: reserve first, split by ratio, round whole shares. */
export function calculatePositionSizing(input: PositionSizingInput): PositionSizingOutput {
  validateInput(input)
  const { capital, stockPrice, ratios, reserveCashPercent, roundingMode } = input
  const warnings: string[] = []

  if (capital <= 0 || stockPrice <= 0)
    return { results: [], summary: null, warnings: ['Invalid capital or stock price'] }

  const ratioValidation = validatePositionSizingRatios(ratios)
  if (!ratioValidation.isValid) warnings.push(`Strategy ratios total ${ratioValidation.sum.toFixed(1)}%, not 100%`)

  const capitalUnits = toUnits(capital)
  const priceUnits = toUnits(stockPrice)
  const reservedUnits = percentOf(capitalUnits, reserveCashPercent)
  const availableUnits = capitalUnits - reservedUnits
  const results: PositionSizingBatch[] = []
  let cumulativeShares = 0
  let cumulativeUnits = 0n

  for (const [index, ratio] of ratios.entries()) {
    const amountUnits = percentOf(availableUnits, ratio)
    let shares = calculateShares(amountUnits, priceUnits, roundingMode)
    if (index === ratios.length - 1 && roundingMode === 'up') {
      // The frozen formula leaves a negative allowance unadjusted, which is
      // what lets an up-rounded batch report the budget overrun it caused.
      const maxShares = Number(floorDiv(availableUnits - cumulativeUnits, priceUnits))
      if (shares > maxShares && maxShares >= 0) {
        shares = maxShares
        warnings.push('Final batch shares were adjusted to avoid exceeding the budget')
      }
    }
    const actualUnits = BigInt(shares) * priceUnits
    cumulativeShares += shares
    cumulativeUnits += actualUnits
    results.push({
      ratio,
      amount: fromUnits(amountUnits),
      shares,
      actualAmount: fromUnits(actualUnits),
      cumulativeShares,
      cumulativeAmount: fromUnits(cumulativeUnits),
    })
  }

  const totalShares = cumulativeShares
  const totalInvested = fromUnits(cumulativeUnits)
  const availableCapital = fromUnits(availableUnits)
  const reservedCash = fromUnits(reservedUnits)
  const avgPrice = totalShares > 0 ? totalInvested / totalShares : 0
  const isOverBudget = cumulativeUnits > availableUnits
  const overBudgetAmount = isOverBudget ? fromUnits(cumulativeUnits - availableUnits) : 0
  const unallocatedCash = isOverBudget ? 0 : fromUnits(availableUnits - cumulativeUnits)
  const totalRemainingCash = reservedCash + unallocatedCash

  if (stockPrice > availableCapital)
    warnings.push('Stock price is too high to buy one whole share with available capital')
  else if (totalShares === 0) warnings.push('Available capital cannot buy one whole share in any batch')

  return {
    results,
    summary: {
      totalShares,
      totalInvested,
      avgPrice,
      reservedCash,
      unallocatedCash,
      totalRemainingCash,
      utilizationRate: (totalInvested / capital) * 100,
      isOverBudget,
      overBudgetAmount,
    },
    warnings,
  }
}
