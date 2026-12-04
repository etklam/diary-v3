import { describe, expect, it } from 'vitest'
import { calculateRsi } from '../../packages/domain/src/market-rotation/indicators'

describe('market rotation RSI on a flat series', () => {
  it('returns neutral 50, matching Research Studio, instead of 100', () => {
    expect(calculateRsi(Array.from({ length: 20 }, () => 100))).toBe(50)
  })
})
