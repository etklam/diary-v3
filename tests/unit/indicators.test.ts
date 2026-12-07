import { describe, expect, it } from 'vitest'
import {
  computeAtr,
  computeBollingerBands,
  computeEma,
  computeHeikinAshi,
  computeMacd,
  computeRsi,
  computeSma,
  type OhlcvBarLike,
} from '../../packages/domain/src/indicators'

const START = 1_700_000_000

function bars(closes: readonly number[], volume: number | null = 1_000): OhlcvBarLike[] {
  return closes.map((close, index) => ({
    timestamp: START + index * 86_400,
    open: close - 1,
    high: close + 1,
    low: close - 2,
    close,
    volume,
  }))
}

describe('technical indicators', () => {
  describe('simple moving average', () => {
    it('emits one point per full window', () => {
      expect(computeSma(bars([1, 2, 3, 4, 5]), 3)).toEqual([
        { timestamp: START + 2 * 86_400, value: 2 },
        { timestamp: START + 3 * 86_400, value: 3 },
        { timestamp: START + 4 * 86_400, value: 4 },
      ])
    })

    it('returns nothing for empty, short or invalid periods', () => {
      expect(computeSma([], 3)).toEqual([])
      expect(computeSma(bars([1, 2]), 3)).toEqual([])
      expect(computeSma(bars([1, 2, 3]), 0)).toEqual([])
      expect(computeSma(bars([1, 2, 3]), 1.5)).toEqual([])
    })

    it('handles a flat series', () => {
      expect(computeSma(bars([10, 10, 10, 10]), 2)).toEqual([
        { timestamp: START + 86_400, value: 10 },
        { timestamp: START + 2 * 86_400, value: 10 },
        { timestamp: START + 3 * 86_400, value: 10 },
      ])
    })
  })

  describe('exponential moving average', () => {
    it('seeds with the SMA and then applies the multiplier', () => {
      expect(computeEma(bars([1, 2, 3, 4, 5]), 3)).toEqual([
        { timestamp: START + 2 * 86_400, value: 2 },
        { timestamp: START + 3 * 86_400, value: 3 },
        { timestamp: START + 4 * 86_400, value: 4 },
      ])
    })

    it('returns nothing when the input cannot fill the period', () => {
      expect(computeEma([], 3)).toEqual([])
      expect(computeEma(bars([1, 2]), 3)).toEqual([])
    })

    it('is flat for a flat series', () => {
      expect(computeEma(bars([7, 7, 7]), 3)).toEqual([{ timestamp: START + 2 * 86_400, value: 7 }])
    })
  })

  describe('Bollinger Bands', () => {
    it('collapses to the mean when the window has no variance', () => {
      expect(computeBollingerBands(bars([10, 10, 10]), 3)).toEqual([
        { timestamp: START + 2 * 86_400, upper: 10, middle: 10, lower: 10 },
      ])
    })

    it('uses population standard deviation', () => {
      const [point] = computeBollingerBands(bars([1, 2, 3]), 3)
      const deviation = Math.sqrt(2 / 3)
      expect(point?.middle).toBe(2)
      expect(point?.upper).toBeCloseTo(2 + 2 * deviation, 10)
      expect(point?.lower).toBeCloseTo(2 - 2 * deviation, 10)
    })

    it('honours the multiplier and short input', () => {
      const [point] = computeBollingerBands(bars([1, 2, 3]), 3, 1)
      expect(point?.upper).toBeCloseTo(2 + Math.sqrt(2 / 3), 10)
      expect(computeBollingerBands(bars([1, 2]), 3)).toEqual([])
      expect(computeBollingerBands([], 20)).toEqual([])
    })
  })

  describe('relative strength index', () => {
    it('reports 100 for uninterrupted gains and 0 for uninterrupted losses', () => {
      const rising = Array.from({ length: 20 }, (_, index) => index + 1)
      expect(computeRsi(bars(rising), 14).at(-1)?.value).toBe(100)
      expect(computeRsi(bars([...rising].reverse()), 14).at(-1)?.value).toBe(0)
    })

    it('reports 50 for a flat series without NaN', () => {
      const points = computeRsi(bars(Array.from({ length: 20 }, () => 10)), 14)
      expect(points).toHaveLength(6)
      for (const point of points) expect(point.value).toBe(50)
    })

    it('returns nothing for empty or too-short input', () => {
      expect(computeRsi([], 14)).toEqual([])
      expect(computeRsi(bars(Array.from({ length: 14 }, () => 1)), 14)).toEqual([])
    })
  })

  describe('MACD', () => {
    it('emits aligned zero values for a flat series', () => {
      const points = computeMacd(bars(Array.from({ length: 40 }, () => 100)))
      expect(points).toHaveLength(7)
      for (const point of points) {
        expect(point.macd).toBeCloseTo(0, 10)
        expect(point.signal).toBeCloseTo(0, 10)
        expect(point.histogram).toBeCloseTo(0, 10)
      }
    })

    it('keeps histogram equal to macd minus signal', () => {
      const points = computeMacd(bars(Array.from({ length: 60 }, (_, index) => 100 + Math.sin(index / 3) * 5)))
      expect(points.length).toBeGreaterThan(0)
      for (const point of points) expect(point.histogram).toBeCloseTo(point.macd - point.signal, 10)
    })

    it('returns nothing when the input is shorter than the slow period', () => {
      expect(computeMacd([])).toEqual([])
      expect(computeMacd(bars(Array.from({ length: 25 }, () => 1)))).toEqual([])
      expect(computeMacd(bars(Array.from({ length: 40 }, () => 1)), 0)).toEqual([])
    })
  })

  describe('average true range', () => {
    it('uses the true range including gaps', () => {
      const input: OhlcvBarLike[] = [
        { timestamp: 1, open: 10, high: 12, low: 9, close: 11, volume: null },
        { timestamp: 2, open: 15, high: 16, low: 14, close: 15, volume: null },
        { timestamp: 3, open: 15, high: 17, low: 15, close: 16, volume: null },
      ]
      // TR1 = 3; TR2 = max(2, |16-11|, |14-11|) = 5; ATR(2) = 4 at bar 2.
      // TR3 = 2, so the Wilder update is (4 * 1 + 2) / 2 = 3.
      expect(computeAtr(input, 2)).toEqual([
        { timestamp: 2, value: 4 },
        { timestamp: 3, value: 3 },
      ])
    })

    it('returns nothing for empty or too-short input', () => {
      expect(computeAtr([], 14)).toEqual([])
      expect(computeAtr(bars([1, 2]), 14)).toEqual([])
    })

    it('is stable for a flat series', () => {
      const input = Array.from({ length: 20 }, (_, index) => ({
        timestamp: index,
        open: 10,
        high: 11,
        low: 9,
        close: 10,
        volume: 1,
      }))
      const points = computeAtr(input, 14)
      expect(points).toHaveLength(7)
      for (const point of points) expect(point.value).toBe(2)
    })
  })

  describe('Heikin-Ashi', () => {
    it('derives smoothed candles from the first bar', () => {
      const input: OhlcvBarLike[] = [{ timestamp: 1, open: 10, high: 12, low: 8, close: 11, volume: 500 }]
      expect(computeHeikinAshi(input)).toEqual([
        { timestamp: 1, open: 10.5, high: 12, low: 8, close: 10.25, volume: 500 },
      ])
    })

    it('carries the previous Heikin candle into the next open', () => {
      const input: OhlcvBarLike[] = [
        { timestamp: 1, open: 10, high: 12, low: 8, close: 11, volume: 500 },
        { timestamp: 2, open: 11, high: 14, low: 10, close: 13, volume: null },
      ]
      const result = computeHeikinAshi(input)
      expect(result[0]).toEqual({ timestamp: 1, open: 10.5, high: 12, low: 8, close: 10.25, volume: 500 })
      // haClose = (11 + 14 + 10 + 13) / 4 = 12; haOpen = (10.5 + 10.25) / 2 = 10.375.
      expect(result[1]).toEqual({ timestamp: 2, open: 10.375, high: 14, low: 10, close: 12, volume: null })
    })

    it('returns nothing for empty input', () => {
      expect(computeHeikinAshi([])).toEqual([])
    })
  })
})
