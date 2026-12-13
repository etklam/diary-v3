import { describe, expect, it } from 'vitest'
import { emaSeries, percentChange, rmaSeries, smaSeries, valid } from '../../packages/domain/src/indicator-math'

describe('indicator math series helpers', () => {
  it('recognizes finite numbers and rejects holes', () => {
    expect(valid(0)).toBe(true)
    expect(valid(-1)).toBe(true)
    expect(valid(null)).toBe(false)
    expect(valid(Number.NaN)).toBe(false)
    expect(valid(Number.POSITIVE_INFINITY)).toBe(false)
  })

  it('emits a simple moving average only for complete windows', () => {
    expect(smaSeries([1, 2, 3], 2)).toEqual([null, 1.5, 2.5])
    expect(smaSeries([1, 2], 3)).toEqual([null, null])
    expect(smaSeries([1, null, 3, 4], 2)).toEqual([null, null, null, 3.5])
  })

  it('seeds an EMA with the first window and restarts after a hole', () => {
    const values = [1, 2, 3, 4]
    const result = emaSeries(values, 2)
    expect(result[0]).toBeNull()
    expect(result[1]).toBe(1.5)
    expect(result[2]).toBeCloseTo(2.5, 12)
    expect(result[3]).toBeCloseTo(3.5, 12)

    const withHole = emaSeries([1, 2, null, 4, 6], 2)
    expect(withHole[2]).toBeNull()
    expect(withHole[3]).toBeNull()
    expect(withHole[4]).toBe(5)
  })

  it('seeds an RMA with the first window and restarts after a hole', () => {
    const result = rmaSeries([1, 2, 3, 4], 2)
    expect(result[0]).toBeNull()
    expect(result[1]).toBe(1.5)
    expect(result[2]).toBe(2.25)
    expect(result[3]).toBe(3.125)

    const withHole = rmaSeries([1, 2, null, 4, 6], 2)
    expect(withHole[2]).toBeNull()
    expect(withHole[3]).toBeNull()
    expect(withHole[4]).toBe(5)
  })

  it('computes percentage change without dividing by zero', () => {
    expect(percentChange(110, 100)).toBeCloseTo(10, 12)
    expect(percentChange(90, 100)).toBeCloseTo(-10, 12)
    expect(percentChange(1, 0)).toBeNull()
    expect(percentChange(null, 100)).toBeNull()
    expect(percentChange(100, null)).toBeNull()
    expect(percentChange(100, Number.NaN)).toBeNull()
  })
})
