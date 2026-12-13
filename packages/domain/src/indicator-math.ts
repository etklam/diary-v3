/**
 * Reusable moving-average and change helpers shared by the technical
 * indicator calculators.
 *
 * Values are nullable because a series can contain holes; every helper resets
 * its accumulator across a hole so a later value is never seeded from stale
 * data. The arithmetic matches the frozen Research Studio and Market Rotation
 * contracts exactly, including the seed window and summation order.
 */

export type NullableNumber = number | null

export function valid(value: NullableNumber): value is number {
  return value !== null && Number.isFinite(value)
}

/** Simple moving average over each complete window. */
export function smaSeries(values: readonly NullableNumber[], period: number): NullableNumber[] {
  const result: NullableNumber[] = Array.from({ length: values.length }, () => null)
  for (let index = period - 1; index < values.length; index += 1) {
    const window = values.slice(index - period + 1, index + 1)
    if (window.length === period && window.every(valid))
      result[index] = (window as number[]).reduce((sum, item) => sum + item, 0) / period
  }
  return result
}

/**
 * Exponential moving average seeded with the average of the first complete
 * window. A hole clears the seed and the recurrence restarts afterwards.
 */
export function emaSeries(values: readonly NullableNumber[], period: number): NullableNumber[] {
  const result: NullableNumber[] = Array.from({ length: values.length }, () => null)
  const alpha = 2 / (period + 1)
  let seed: number[] = []
  let ema: number | null = null
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index] ?? null
    if (!valid(value)) {
      seed = []
      ema = null
      continue
    }
    if (ema === null) {
      seed.push(value)
      if (seed.length === period) {
        ema = seed.reduce((sum, item) => sum + item, 0) / period
        result[index] = ema
      }
      continue
    }
    ema = alpha * value + (1 - alpha) * ema
    result[index] = ema
  }
  return result
}

/**
 * Wilder's smoothing (RMA): the seed is the average of the first complete
 * window and each later value is `((period - 1) * previous + value) / period`.
 */
export function rmaSeries(values: readonly NullableNumber[], period: number): NullableNumber[] {
  const result: NullableNumber[] = Array.from({ length: values.length }, () => null)
  let seed: number[] = []
  let rma: number | null = null
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index] ?? null
    if (!valid(value)) {
      seed = []
      rma = null
      continue
    }
    if (rma === null) {
      seed.push(value)
      if (seed.length === period) {
        rma = seed.reduce((sum, item) => sum + item, 0) / period
        result[index] = rma
      }
      continue
    }
    rma = ((period - 1) * rma + value) / period
    result[index] = rma
  }
  return result
}

/** Percentage change, or null when either side is missing or the base is zero. */
export function percentChange(current: NullableNumber, previous: NullableNumber): number | null {
  return valid(current) && valid(previous) && previous !== 0 ? 100 * (current / previous - 1) : null
}
