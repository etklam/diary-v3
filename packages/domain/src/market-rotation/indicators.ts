/**
 * Technical indicator pure functions for Market Rotation Monitor.
 *
 * All functions are stateless — no Prisma, no IO, no side effects.
 * Input: price arrays or price pairs. Output: computed values or null.
 */

import { emaSeries, rmaSeries, smaSeries, type NullableNumber } from '../indicator-math.js'

// ─── RSI (Wilder's smoothing) ────────────────────────────────────

/**
 * Calculate RSI using Wilder's smoothing method.
 *
 * @param prices  Close prices array (oldest first, latest last).
 * @param period  Lookback period (default 14).
 * @returns RSI value 0–100, or null if insufficient data.
 *          Requires at least `period + 1` data points.
 */
export function calculateRsi(prices: number[], period = 14): number | null {
  if (prices.length < period + 1) return null

  // Compute price changes
  const gains: NullableNumber[] = []
  const losses: NullableNumber[] = []
  for (let i = 1; i < prices.length; i++) {
    const current = prices[i]
    const previous = prices[i - 1]
    if (current === undefined || previous === undefined) continue

    const change = current - previous
    gains.push(change >= 0 ? change : 0)
    losses.push(change < 0 ? Math.abs(change) : 0)
  }

  // Wilder's smoothing for the whole change series
  const avgGain = rmaSeries(gains, period).at(-1) ?? null
  const avgLoss = rmaSeries(losses, period).at(-1) ?? null
  if (avgGain === null || avgLoss === null) return null

  // Frozen rotation behaviour: zero average loss is reported as 100, including
  // a flat series. Research Studio uses 50; the parity fixtures pin the
  // difference, so do not "fix" one side without a product decision.
  if (avgLoss === 0) return 100
  const rs = avgGain / avgLoss
  return 100 - 100 / (1 + rs)
}

// ─── EMA (Exponential Moving Average) ────────────────────────────

/**
 * Calculate the latest EMA value.
 *
 * Seed: SMA of first `period` prices.
 * Recurrence: EMA = price * k + prevEMA * (1 - k),  k = 2 / (period + 1)
 *
 * @param prices  Prices array (oldest first).
 * @param period  EMA period.
 * @returns Latest EMA value, or null if insufficient data.
 */
export function calculateEma(prices: number[], period: number): number | null {
  if (prices.length < period) return null
  return emaSeries(prices, period).at(-1) ?? null
}

// ─── SMA (Simple Moving Average) ─────────────────────────────────

/**
 * Calculate SMA from the last `period` prices.
 *
 * @param prices  Prices array (oldest first).
 * @param period  Number of prices to average.
 * @returns Average of the last `period` prices, or null if insufficient data.
 */
export function calculateSma(prices: number[], period: number): number | null {
  if (prices.length < period) return null
  return smaSeries(prices, period).at(-1) ?? null
}

// ─── Rolling High ────────────────────────────────────────────────

/**
 * Find the highest price in the last `lookback` prices.
 * If lookback exceeds array length, returns the max of the entire array.
 *
 * @param prices    Prices array (oldest first).
 * @param lookback  Number of prices to consider from the end.
 * @returns Highest value in the window, or null for empty input.
 */
export function calculateRollingHigh(prices: number[], lookback: number): number | null {
  if (prices.length === 0) return null

  const start = Math.max(0, prices.length - lookback)
  let max = prices[start]
  if (max === undefined) return null

  for (let i = start + 1; i < prices.length; i++) {
    const price = prices[i]
    if (price !== undefined && price > max) max = price
  }
  return max
}

// ─── Performance ─────────────────────────────────────────────────

/**
 * Calculate percentage change between two prices.
 *
 * @param oldPrice  Original price.
 * @param newPrice  New price.
 * @returns Percentage change (e.g. 10 for +10%).
 */
export function calculatePerformance(oldPrice: number, newPrice: number): number {
  // Never emit Infinity/NaN into numeric columns or JSON: a missing/zero prior
  // close is missing data, not a 0% move but also not a batch-killing overflow.
  if (!Number.isFinite(oldPrice) || !Number.isFinite(newPrice) || oldPrice <= 0) return 0
  return ((newPrice - oldPrice) / oldPrice) * 100
}
