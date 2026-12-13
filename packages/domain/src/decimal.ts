/**
 * Exact decimal and rational arithmetic shared by the domain calculators.
 *
 * Persisted financial decimals are strings and never pass through binary
 * floating point. The helpers below convert between a decimal string and a
 * scaled `bigint`, keep rational values exact until a final rounded render, and
 * pin the rounding policy (half away from zero) in one place.
 */

export const DEFAULT_DECIMAL_SCALE = 8

export interface Fraction {
  numerator: bigint
  denominator: bigint
}

/** Greatest common divisor, always positive; a zero input pair yields one. */
export function gcd(left: bigint, right: bigint): bigint {
  let a = left < 0n ? -left : left
  let b = right < 0n ? -right : right
  while (b !== 0n) [a, b] = [b, a % b]
  return a || 1n
}

/** Construct a reduced fraction; the denominator sign is moved to the numerator. */
export function fraction(numerator: bigint, denominator = 1n): Fraction {
  if (denominator === 0n) throw new Error('Division by zero')
  const sign = denominator < 0n ? -1n : 1n
  const divisor = gcd(numerator, denominator)
  return { numerator: (numerator / divisor) * sign, denominator: (denominator / divisor) * sign }
}

export function addFraction(left: Fraction, right: Fraction): Fraction {
  return fraction(
    left.numerator * right.denominator + right.numerator * left.denominator,
    left.denominator * right.denominator,
  )
}

export function subFraction(left: Fraction, right: Fraction): Fraction {
  return addFraction(left, fraction(-right.numerator, right.denominator))
}

export function mulFraction(left: Fraction, right: Fraction): Fraction {
  return fraction(left.numerator * right.numerator, left.denominator * right.denominator)
}

export function divFraction(left: Fraction, right: Fraction): Fraction {
  return fraction(left.numerator * right.denominator, left.denominator * right.numerator)
}

export function negateFraction(value: Fraction): Fraction {
  return fraction(-value.numerator, value.denominator)
}

export function compareFractions(left: Fraction, right: Fraction): number {
  const delta = left.numerator * right.denominator - right.numerator * left.denominator
  return delta < 0n ? -1 : delta > 0n ? 1 : 0
}

/**
 * Parse a signed decimal string into a scaled integer.
 *
 * More fraction digits than `scale` is an error rather than a silent
 * multiplication, which is why this parser validates before padding.
 */
export function parseDecimal(value: string, scale = DEFAULT_DECIMAL_SCALE): bigint {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value)
  if (!match || (match[3]?.length ?? 0) > scale) throw new Error(`Invalid decimal value: ${value}`)
  const magnitude = BigInt(match[2]!) * 10n ** BigInt(scale) + BigInt((match[3] ?? '').padEnd(scale, '0') || '0')
  return match[1] ? -magnitude : magnitude
}

/** Render a scaled integer with trailing fraction zeros stripped. */
export function formatDecimal(value: bigint, scale = DEFAULT_DECIMAL_SCALE): string {
  const negative = value < 0n
  const magnitude = negative ? -value : value
  const factor = 10n ** BigInt(scale)
  const whole = magnitude / factor
  const decimal = (magnitude % factor).toString().padStart(scale, '0').replace(/0+$/, '')
  return `${negative && magnitude !== 0n ? '-' : ''}${whole}${decimal ? `.${decimal}` : ''}`
}

/**
 * Parse a non-negative decimal string at a fixed scale.
 *
 * This is the input parser for user-entered quantities and prices: the value
 * must already fit `scale`, and negative signs are rejected so a caller can
 * never invert a position by accident.
 */
export function parseScaled(value: string, scale: number): bigint {
  const match = value.trim().match(/^(\d+)(?:\.(\d+))?$/)
  if (!match || (match[2]?.length ?? 0) > scale) throw new Error('Invalid decimal')
  return BigInt(match[1]!) * 10n ** BigInt(scale) + BigInt((match[2] ?? '').padEnd(scale, '0') || '0')
}

/** Render a fixed-scale integer, stripping trailing fraction zeros. */
export function formatScaled(value: bigint, scale: number): string {
  return formatDecimal(value, scale)
}

/**
 * Round a rational to the nearest integer, half away from zero.
 *
 * The denominator must be positive because call sites treat it as a count or
 * magnitude; a non-positive value is a programming error, not a silent zero.
 */
export function roundRatio(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) throw new Error('Invalid denominator')
  const sign = numerator < 0n ? -1n : 1n
  const absolute = numerator < 0n ? -numerator : numerator
  return sign * ((absolute + denominator / 2n) / denominator)
}

/** Round a rational to `scale` decimal places (half away from zero) and render it. */
export function roundScaledRatio(numerator: bigint, denominator: bigint, scale = DEFAULT_DECIMAL_SCALE): string {
  if (denominator === 0n) throw new Error('Division by zero')
  const negative = numerator < 0n !== denominator < 0n
  const top = (numerator < 0n ? -numerator : numerator) * 10n ** BigInt(scale)
  const bottom = denominator < 0n ? -denominator : denominator
  const quotient = top / bottom
  const remainder = top % bottom
  return formatDecimal((negative ? -1n : 1n) * (quotient + (remainder * 2n >= bottom ? 1n : 0n)), scale)
}

/** Alias retained for callers that name the scaled-integer conversion explicitly. */
export function decimalToScaled(value: string, scale = DEFAULT_DECIMAL_SCALE): bigint {
  return parseDecimal(value, scale)
}

/** Alias retained for callers that name the scaled-integer conversion explicitly. */
export function scaledToDecimal(value: bigint, scale = DEFAULT_DECIMAL_SCALE): string {
  return formatDecimal(value, scale)
}

/** Compare two non-negative decimal strings; a missing side compares equal. */
export function compareScaled(left: string | null, right: string | null, scale = DEFAULT_DECIMAL_SCALE): number {
  if (left === null || right === null) return 0
  const a = parseScaled(left, scale)
  const b = parseScaled(right, scale)
  return a < b ? -1 : a > b ? 1 : 0
}

/**
 * Tolerant signed parse for presentation-only comparisons such as sorting.
 *
 * Unlike {@link parseDecimal}, a null/undefined/invalid value is not fatal and
 * extra fraction digits are truncated rather than rejected. Use this only when
 * the value feeds ordering or a report, never for money that is persisted.
 */
export function parseDecimalOrNull(value: string | null | undefined, scale = DEFAULT_DECIMAL_SCALE): bigint | null {
  if (value === null || value === undefined || !/^-?\d+(?:\.\d+)?$/.test(value)) return null
  const negative = value.startsWith('-')
  const [whole = '0', fraction = ''] = (negative ? value.slice(1) : value).split('.')
  const normalized = `${negative ? '-' : ''}${whole}${fraction ? `.${fraction.slice(0, scale)}` : ''}`
  return parseDecimal(normalized, scale)
}

/** Same tolerant parse as {@link parseDecimalOrNull}, treating an invalid value as zero. */
export function parseDecimalOrZero(value: string | null | undefined, scale = DEFAULT_DECIMAL_SCALE): bigint {
  return parseDecimalOrNull(value, scale) ?? 0n
}
