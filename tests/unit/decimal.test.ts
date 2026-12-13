import { describe, expect, it } from 'vitest'
import {
  addFraction,
  compareFractions,
  compareScaled,
  decimalToScaled,
  divFraction,
  formatDecimal,
  formatScaled,
  fraction,
  gcd,
  mulFraction,
  negateFraction,
  parseDecimal,
  parseDecimalOrNull,
  parseDecimalOrZero,
  parseScaled,
  roundRatio,
  roundScaledRatio,
  scaledToDecimal,
  subFraction,
} from '../../packages/domain/src/decimal'

describe('decimal fractions', () => {
  it('computes a positive gcd for signed and zero inputs', () => {
    expect(gcd(12n, 18n)).toBe(6n)
    expect(gcd(-12n, 18n)).toBe(6n)
    expect(gcd(12n, -18n)).toBe(6n)
    expect(gcd(-12n, -18n)).toBe(6n)
    expect(gcd(0n, 0n)).toBe(1n)
    expect(gcd(0n, 7n)).toBe(7n)
  })

  it('reduces fractions and moves the denominator sign to the numerator', () => {
    expect(fraction(2n, 4n)).toEqual({ numerator: 1n, denominator: 2n })
    expect(fraction(-2n, -4n)).toEqual({ numerator: 1n, denominator: 2n })
    expect(fraction(2n, -4n)).toEqual({ numerator: -1n, denominator: 2n })
    expect(fraction(0n, -4n)).toEqual({ numerator: 0n, denominator: 1n })
    expect(fraction(5n)).toEqual({ numerator: 5n, denominator: 1n })
    expect(() => fraction(1n, 0n)).toThrow('Division by zero')
  })

  it('adds, subtracts, multiplies, divides and negates exactly', () => {
    const half = fraction(1n, 2n)
    const third = fraction(1n, 3n)
    expect(addFraction(half, third)).toEqual({ numerator: 5n, denominator: 6n })
    expect(subFraction(half, third)).toEqual({ numerator: 1n, denominator: 6n })
    expect(mulFraction(half, third)).toEqual({ numerator: 1n, denominator: 6n })
    expect(divFraction(half, third)).toEqual({ numerator: 3n, denominator: 2n })
    expect(negateFraction(half)).toEqual({ numerator: -1n, denominator: 2n })
    expect(() => divFraction(half, fraction(0n))).toThrow('Division by zero')
  })

  it('compares fractions by cross multiplication', () => {
    expect(compareFractions(fraction(1n, 2n), fraction(1n, 3n))).toBe(1)
    expect(compareFractions(fraction(1n, 3n), fraction(1n, 2n))).toBe(-1)
    expect(compareFractions(fraction(2n, 4n), fraction(1n, 2n))).toBe(0)
  })
})

describe('decimal parsing and formatting', () => {
  it('parses signed decimals at the requested scale', () => {
    expect(parseDecimal('1')).toBe(100_000_000n)
    expect(parseDecimal('1.5')).toBe(150_000_000n)
    expect(parseDecimal('-1.05')).toBe(-105_000_000n)
    expect(parseDecimal('1', 2)).toBe(100n)
    expect(() => parseDecimal('1.5', 0)).toThrow('Invalid decimal value')
    expect(() => parseDecimal('1.234567891')).toThrow('Invalid decimal value')
    expect(() => parseDecimal('1.')).toThrow('Invalid decimal value')
    expect(() => parseDecimal('+1')).toThrow('Invalid decimal value')
    expect(() => parseDecimal('')).toThrow('Invalid decimal value')
  })

  it('formats scaled integers with trailing zeros stripped', () => {
    expect(formatDecimal(100_000_000n)).toBe('1')
    expect(formatDecimal(150_000_000n)).toBe('1.5')
    expect(formatDecimal(-105_000_000n)).toBe('-1.05')
    expect(formatDecimal(0n)).toBe('0')
    expect(formatDecimal(100n, 2)).toBe('1')
    expect(formatDecimal(150n, 2)).toBe('1.5')
    expect(formatDecimal(123n, 0)).toBe('123')
  })

  it('parses non-negative fixed-scale user input after trimming', () => {
    expect(parseScaled(' 10 ', 4)).toBe(100_000n)
    expect(parseScaled('10.25', 4)).toBe(102_500n)
    expect(parseScaled('10', 0)).toBe(10n)
    expect(() => parseScaled('10.25', 1)).toThrow('Invalid decimal')
    expect(() => parseScaled('-10', 4)).toThrow('Invalid decimal')
    expect(() => parseScaled('nope', 4)).toThrow('Invalid decimal')
    expect(formatScaled(102_500n, 4)).toBe('10.25')
    expect(formatScaled(10n, 0)).toBe('10')
  })

  it('exposes explicit scaled conversion aliases', () => {
    expect(decimalToScaled('1.5')).toBe(150_000_000n)
    expect(scaledToDecimal(150_000_000n)).toBe('1.5')
  })

  it('compares non-negative decimal strings and treats a missing side as equal', () => {
    expect(compareScaled('1.5', '1.50', 2)).toBe(0)
    expect(compareScaled('1.5', '2', 2)).toBe(-1)
    expect(compareScaled('3', '2', 2)).toBe(1)
    expect(compareScaled(null, '2')).toBe(0)
    expect(compareScaled('2', null)).toBe(0)
    expect(compareScaled(null, null)).toBe(0)
  })
})

describe('decimal rounding', () => {
  it('rounds a rational half away from zero', () => {
    expect(roundRatio(5n, 2n)).toBe(3n)
    expect(roundRatio(-5n, 2n)).toBe(-3n)
    expect(roundRatio(4n, 2n)).toBe(2n)
    expect(roundRatio(1n, 3n)).toBe(0n)
    expect(roundRatio(2n, 3n)).toBe(1n)
    expect(roundRatio(0n, 5n)).toBe(0n)
    expect(() => roundRatio(1n, 0n)).toThrow('Invalid denominator')
    expect(() => roundRatio(1n, -1n)).toThrow('Invalid denominator')
  })

  it('rounds a rational to a fixed scale and renders it', () => {
    expect(roundScaledRatio(1n, 3n, 4)).toBe('0.3333')
    expect(roundScaledRatio(2n, 3n, 4)).toBe('0.6667')
    expect(roundScaledRatio(-2n, 3n, 4)).toBe('-0.6667')
    expect(roundScaledRatio(2n, -3n, 4)).toBe('-0.6667')
    expect(roundScaledRatio(1n, 8n)).toBe('0.125')
    expect(roundScaledRatio(1n, 8n, 0)).toBe('0')
    expect(roundScaledRatio(3n, 8n, 0)).toBe('0')
    expect(roundScaledRatio(5n, 8n, 0)).toBe('1')
    expect(() => roundScaledRatio(1n, 0n)).toThrow('Division by zero')
  })

  it('parses tolerant presentation values and optionally falls back to zero', () => {
    expect(parseDecimalOrNull('1.234567899', 8)).toBe(123_456_789n)
    expect(parseDecimalOrNull('-1.5')).toBe(-150_000_000n)
    expect(parseDecimalOrNull('7', 0)).toBe(7n)
    expect(parseDecimalOrNull('1.')).toBeNull()
    expect(parseDecimalOrNull('nope')).toBeNull()
    expect(parseDecimalOrNull(null)).toBeNull()
    expect(parseDecimalOrNull(undefined)).toBeNull()
    expect(parseDecimalOrZero('1.5')).toBe(150_000_000n)
    expect(parseDecimalOrZero('nope')).toBe(0n)
    expect(parseDecimalOrZero(null)).toBe(0n)
  })
})
