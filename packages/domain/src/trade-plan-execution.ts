import { compareScaled, formatScaled, parseScaled, roundRatio } from './decimal.js'

export type TradePlanExecutionSnapshot = {
  symbol: string
  entryPrice: string | null
  entryZoneLow: string | null
  entryZoneHigh: string | null
  maxPositionSize: string | null
}

export type TradePlanExecutionTransaction = {
  type: 'BUY' | 'SELL'
  quantity: string
  price: string
}

export type TradePlanExecutionCalculation = {
  comparisonStatus: 'unconfirmed' | 'ready' | 'unavailable' | 'outdated'
  buyQuantity: string | null
  averageExecutionPrice: string | null
  entryPriceDelta: string | null
  entryPriceDeltaPercent: string | null
  entryZoneRelation: 'inside' | 'below' | 'above' | 'unavailable'
}

const QUANTITY_SCALE = 4
const PRICE_SCALE = 6
const PERCENT_SCALE = 2

/**
 * Calculates a comparison from a confirmed snapshot and manually selected
 * transactions. All arithmetic uses integer decimal units so a JS Number
 * never changes a persisted price or quantity.
 */
export function calculateTradePlanExecution(input: {
  baseline: TradePlanExecutionSnapshot | null
  baselineIsOutdated: boolean
  transactions: readonly TradePlanExecutionTransaction[]
}): TradePlanExecutionCalculation {
  let quantity = 0n
  let weightedPrice = 0n
  for (const transaction of input.transactions) {
    if (transaction.type !== 'BUY') continue
    const transactionQuantity = parseScaled(transaction.quantity, QUANTITY_SCALE)
    const transactionPrice = parseScaled(transaction.price, PRICE_SCALE)
    quantity += transactionQuantity
    weightedPrice += transactionQuantity * transactionPrice
  }

  const average = quantity === 0n ? null : roundRatio(weightedPrice, quantity)
  const averageText = average === null ? null : formatScaled(average, PRICE_SCALE)
  const buyQuantity = quantity === 0n ? null : formatScaled(quantity, QUANTITY_SCALE)
  const entryPrice = input.baseline?.entryPrice ?? null
  const entryPriceDelta =
    average === null || entryPrice === null
      ? null
      : formatScaled(average - parseScaled(entryPrice, PRICE_SCALE), PRICE_SCALE)
  const entryPriceDeltaPercent =
    average === null || entryPrice === null || parseScaled(entryPrice, PRICE_SCALE) === 0n
      ? null
      : formatScaled(
          roundRatio(
            (average - parseScaled(entryPrice, PRICE_SCALE)) * 100n * 10n ** BigInt(PERCENT_SCALE),
            parseScaled(entryPrice, PRICE_SCALE),
          ),
          PERCENT_SCALE,
        )

  let entryZoneRelation: TradePlanExecutionCalculation['entryZoneRelation'] = 'unavailable'
  if (average !== null && input.baseline) {
    if (
      input.baseline.entryZoneLow !== null &&
      compareScaled(averageText, input.baseline.entryZoneLow, PRICE_SCALE) < 0
    )
      entryZoneRelation = 'below'
    else if (
      input.baseline.entryZoneHigh !== null &&
      compareScaled(averageText, input.baseline.entryZoneHigh, PRICE_SCALE) > 0
    )
      entryZoneRelation = 'above'
    else if (input.baseline.entryZoneLow !== null || input.baseline.entryZoneHigh !== null) entryZoneRelation = 'inside'
  }

  return {
    comparisonStatus:
      input.baseline === null
        ? 'unconfirmed'
        : input.baselineIsOutdated
          ? 'outdated'
          : average === null
            ? 'unavailable'
            : 'ready',
    buyQuantity,
    averageExecutionPrice: averageText,
    entryPriceDelta,
    entryPriceDeltaPercent,
    entryZoneRelation,
  }
}
