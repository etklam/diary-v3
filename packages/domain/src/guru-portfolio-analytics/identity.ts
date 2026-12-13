import { fraction, mulFraction, parseDecimal } from '../decimal.js'
import type { Fraction } from '../decimal.js'
import type { GuruSecurityIdentityEvent, IdentityMatch } from './types.js'

/** Validate a calendar quarter-end date and return its numeric year and quarter. */
export function validatePeriodEnd(value: string): { year: number; quarter: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) throw new Error(`Invalid Guru portfolio period: ${value}`)
  const year = Number(match[1]),
    month = Number(match[2]),
    day = Number(match[3])
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  if (![3, 6, 9, 12].includes(month) || day !== lastDay)
    throw new Error(`Guru portfolio period must be a calendar quarter end: ${value}`)
  return { year, quarter: (month - 1) / 3 }
}

export function adjacentQuarter(previous: string, current: string): boolean {
  const before = validatePeriodEnd(previous),
    after = validatePeriodEnd(current)
  return after.year * 4 + after.quarter === before.year * 4 + before.quarter + 1
}

export function activeCorporateEvents(
  events: readonly GuruSecurityIdentityEvent[],
  previousPeriod: string,
  currentPeriod: string,
) {
  const superseded = new Set(events.flatMap(event => (event.supersedesEventId ? [event.supersedesEventId] : [])))
  return events
    .filter(
      event => !superseded.has(event.id) && previousPeriod < event.effectiveOn && event.effectiveOn <= currentPeriod,
    )
    .sort((left, right) => left.effectiveOn.localeCompare(right.effectiveOn) || left.id.localeCompare(right.id))
}

export function shareFactor(value: string): Fraction {
  const parsed = parseDecimal(value, 12)
  if (parsed <= 0n) throw new Error('Corporate-action share conversion factor must be positive')
  return fraction(parsed, 10n ** 12n)
}

export function identityMatch(
  fromSecurityId: string,
  toSecurityId: string,
  previousPeriod: string,
  currentPeriod: string,
  events: readonly GuruSecurityIdentityEvent[],
): IdentityMatch | null {
  const active = activeCorporateEvents(events, previousPeriod, currentPeriod)
  if (fromSecurityId === toSecurityId) {
    const splits = active.filter(
      event =>
        event.kind === 'STOCK_SPLIT' &&
        event.fromSecurityId === fromSecurityId &&
        event.comparable &&
        event.newSharesPerOldShare !== null,
    )
    return {
      factor: splits.reduce(
        (value, event) => mulFraction(value, shareFactor(event.newSharesPerOldShare!)),
        fraction(1n),
      ),
      eventIds: splits.map(event => event.id),
    }
  }
  const edges = active.filter(
    event =>
      event.kind === 'SHARE_CLASS_CONTINUITY' && event.comparable && event.toSecurityId && event.newSharesPerOldShare,
  )
  const queue: Array<{ securityId: string; factor: Fraction; eventIds: string[]; visited: Set<string> }> = [
    { securityId: fromSecurityId, factor: fraction(1n), eventIds: [], visited: new Set([fromSecurityId]) },
  ]
  while (queue.length) {
    const current = queue.shift()!
    for (const event of edges) {
      if (event.fromSecurityId !== current.securityId || !event.toSecurityId || current.visited.has(event.toSecurityId))
        continue
      const factor = mulFraction(current.factor, shareFactor(event.newSharesPerOldShare!))
      const eventIds = [...current.eventIds, event.id]
      if (event.toSecurityId === toSecurityId) return { factor, eventIds }
      queue.push({
        securityId: event.toSecurityId,
        factor,
        eventIds,
        visited: new Set([...current.visited, event.toSecurityId]),
      })
    }
  }
  return null
}

export function nonComparableTransition(
  fromSecurityId: string,
  toSecurityId: string,
  previousPeriod: string,
  currentPeriod: string,
  events: readonly GuruSecurityIdentityEvent[],
): boolean {
  return activeCorporateEvents(events, previousPeriod, currentPeriod).some(
    event =>
      (event.kind === 'MERGER' || event.kind === 'SPIN_OFF') &&
      !event.comparable &&
      event.fromSecurityId === fromSecurityId &&
      event.toSecurityId === toSecurityId,
  )
}

export function delistedDuring(
  fromSecurityId: string,
  previousPeriod: string,
  currentPeriod: string,
  events: readonly GuruSecurityIdentityEvent[],
): boolean {
  return activeCorporateEvents(events, previousPeriod, currentPeriod).some(
    event =>
      event.kind === 'DELISTING' &&
      !event.comparable &&
      event.fromSecurityId === fromSecurityId &&
      event.toSecurityId === null,
  )
}
