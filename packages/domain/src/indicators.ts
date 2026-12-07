/**
 * Pure technical indicators over OHLCV bars.
 *
 * These helpers deliberately know nothing about providers, storage or the UI:
 * callers pass ascending bars and receive arrays aligned to the timestamps
 * where each indicator becomes defined. Empty and short inputs yield empty
 * arrays rather than NaN so a chart can render without special cases.
 */
export interface OhlcvBarLike {
  timestamp: number
  open: number
  high: number
  low: number
  close: number
  volume?: number | null
}

export interface IndicatorPoint {
  timestamp: number
  value: number
}

export interface BollingerBandsPoint {
  timestamp: number
  upper: number
  middle: number
  lower: number
}

export interface MacdPoint {
  timestamp: number
  macd: number
  signal: number
  histogram: number
}

function validPeriod(period: number) {
  return Number.isInteger(period) && period > 0
}

/** Simple moving average of closes, emitted from the first full window. */
export function computeSma(bars: readonly OhlcvBarLike[], period: number): IndicatorPoint[] {
  if (!validPeriod(period) || bars.length < period) return []
  const points: IndicatorPoint[] = []
  let sum = 0
  for (let index = 0; index < bars.length; index += 1) {
    const bar = bars[index]!
    sum += bar.close
    if (index >= period) sum -= bars[index - period]!.close
    if (index >= period - 1) points.push({ timestamp: bar.timestamp, value: sum / period })
  }
  return points
}

/**
 * Exponential moving average seeded with the SMA of the first `period` closes.
 * Returns one value per bar from the seed onwards.
 */
export function computeEma(bars: readonly OhlcvBarLike[], period: number): IndicatorPoint[] {
  if (!validPeriod(period) || bars.length < period) return []
  const multiplier = 2 / (period + 1)
  let sum = 0
  for (let index = 0; index < period; index += 1) sum += bars[index]!.close
  let previous = sum / period
  const points: IndicatorPoint[] = [{ timestamp: bars[period - 1]!.timestamp, value: previous }]
  for (let index = period; index < bars.length; index += 1) {
    const bar = bars[index]!
    previous = bar.close * multiplier + previous * (1 - multiplier)
    points.push({ timestamp: bar.timestamp, value: previous })
  }
  return points
}

function emaValues(values: readonly number[], period: number): Array<number | null> {
  const result: Array<number | null> = values.map(() => null)
  if (!validPeriod(period) || values.length < period) return result
  const multiplier = 2 / (period + 1)
  let sum = 0
  for (let index = 0; index < period; index += 1) sum += values[index]!
  let previous = sum / period
  result[period - 1] = previous
  for (let index = period; index < values.length; index += 1) {
    previous = values[index]! * multiplier + previous * (1 - multiplier)
    result[index] = previous
  }
  return result
}

/** Bollinger Bands using a population standard deviation over the close window. */
export function computeBollingerBands(
  bars: readonly OhlcvBarLike[],
  period = 20,
  stdDevMultiplier = 2,
): BollingerBandsPoint[] {
  if (!validPeriod(period) || bars.length < period) return []
  const points: BollingerBandsPoint[] = []
  let sum = 0
  let sumSquares = 0
  for (let index = 0; index < bars.length; index += 1) {
    const close = bars[index]!.close
    sum += close
    sumSquares += close * close
    if (index >= period) {
      const removed = bars[index - period]!.close
      sum -= removed
      sumSquares -= removed * removed
    }
    if (index >= period - 1) {
      const middle = sum / period
      const variance = Math.max(0, sumSquares / period - middle * middle)
      const deviation = Math.sqrt(variance) * stdDevMultiplier
      points.push({ timestamp: bars[index]!.timestamp, upper: middle + deviation, middle, lower: middle - deviation })
    }
  }
  return points
}

/**
 * Relative Strength Index with Wilder smoothing. A flat series resolves to 50;
 * all gains resolve to 100 and all losses to 0, never NaN.
 */
export function computeRsi(bars: readonly OhlcvBarLike[], period = 14): IndicatorPoint[] {
  if (!validPeriod(period) || bars.length <= period) return []
  let gains = 0
  let losses = 0
  for (let index = 1; index <= period; index += 1) {
    const change = bars[index]!.close - bars[index - 1]!.close
    if (change > 0) gains += change
    else losses -= change
  }
  let averageGain = gains / period
  let averageLoss = losses / period
  const rsi = () => {
    if (averageGain === 0 && averageLoss === 0) return 50
    if (averageLoss === 0) return 100
    if (averageGain === 0) return 0
    return 100 - 100 / (1 + averageGain / averageLoss)
  }
  const points: IndicatorPoint[] = [{ timestamp: bars[period]!.timestamp, value: rsi() }]
  for (let index = period + 1; index < bars.length; index += 1) {
    const change = bars[index]!.close - bars[index - 1]!.close
    const gain = change > 0 ? change : 0
    const loss = change < 0 ? -change : 0
    averageGain = (averageGain * (period - 1) + gain) / period
    averageLoss = (averageLoss * (period - 1) + loss) / period
    points.push({ timestamp: bars[index]!.timestamp, value: rsi() })
  }
  return points
}

/** MACD line, signal line and histogram, aligned to the first defined signal. */
export function computeMacd(
  bars: readonly OhlcvBarLike[],
  fastPeriod = 12,
  slowPeriod = 26,
  signalPeriod = 9,
): MacdPoint[] {
  if (!validPeriod(fastPeriod) || !validPeriod(slowPeriod) || !validPeriod(signalPeriod)) return []
  if (bars.length < slowPeriod) return []
  const closes = bars.map(bar => bar.close)
  const fast = emaValues(closes, fastPeriod)
  const slow = emaValues(closes, slowPeriod)
  const macdLine: Array<{ timestamp: number; macd: number }> = []
  for (let index = 0; index < bars.length; index += 1) {
    const fastValue = fast[index]
    const slowValue = slow[index]
    if (fastValue === null || fastValue === undefined || slowValue === null || slowValue === undefined) continue
    macdLine.push({ timestamp: bars[index]!.timestamp, macd: fastValue - slowValue })
  }
  if (macdLine.length < signalPeriod) return []
  const signal = emaValues(
    macdLine.map(point => point.macd),
    signalPeriod,
  )
  const points: MacdPoint[] = []
  for (let index = 0; index < macdLine.length; index += 1) {
    const signalValue = signal[index]
    if (signalValue === null || signalValue === undefined) continue
    const { timestamp, macd } = macdLine[index]!
    points.push({ timestamp, macd, signal: signalValue, histogram: macd - signalValue })
  }
  return points
}

/** Average True Range with Wilder smoothing over the true range. */
export function computeAtr(bars: readonly OhlcvBarLike[], period = 14): IndicatorPoint[] {
  if (!validPeriod(period) || bars.length < period) return []
  const trueRanges: number[] = []
  for (let index = 0; index < bars.length; index += 1) {
    const bar = bars[index]!
    if (index === 0) {
      trueRanges.push(bar.high - bar.low)
      continue
    }
    const previousClose = bars[index - 1]!.close
    trueRanges.push(Math.max(bar.high - bar.low, Math.abs(bar.high - previousClose), Math.abs(bar.low - previousClose)))
  }
  let sum = 0
  for (let index = 0; index < period; index += 1) sum += trueRanges[index]!
  let previous = sum / period
  const points: IndicatorPoint[] = [{ timestamp: bars[period - 1]!.timestamp, value: previous }]
  for (let index = period; index < bars.length; index += 1) {
    previous = (previous * (period - 1) + trueRanges[index]!) / period
    points.push({ timestamp: bars[index]!.timestamp, value: previous })
  }
  return points
}

/** Heikin-Ashi candles preserving each source timestamp and volume. */
export function computeHeikinAshi(bars: readonly OhlcvBarLike[]): OhlcvBarLike[] {
  const result: OhlcvBarLike[] = []
  let previousOpen: number | null = null
  let previousClose: number | null = null
  for (const bar of bars) {
    const close = (bar.open + bar.high + bar.low + bar.close) / 4
    const open: number =
      previousOpen === null || previousClose === null ? (bar.open + bar.close) / 2 : (previousOpen + previousClose) / 2
    const high = Math.max(bar.high, open, close)
    const low = Math.min(bar.low, open, close)
    result.push({ timestamp: bar.timestamp, open, high, low, close, volume: bar.volume ?? null })
    previousOpen = open
    previousClose = close
  }
  return result
}
