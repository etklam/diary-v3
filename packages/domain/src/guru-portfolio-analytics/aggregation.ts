import {
  compareFractions,
  divFraction,
  formatDecimal,
  fraction,
  mulFraction,
  parseDecimal,
  roundScaledRatio,
  subFraction,
} from '../decimal.js'
import type { Fraction } from '../decimal.js'
import { activeCorporateEvents, identityMatch, shareFactor } from './identity.js'
import {
  VALUE_SCALE,
  WEIGHT_SCALE,
  type AllocationBucket,
  type AllocationResidual,
  type GuruAction,
  type GuruActionThresholds,
  type GuruAnalyticsHolding,
  type GuruAnalyticsSnapshot,
  type GuruPortfolioChange,
  type GuruSecurityIdentityEvent,
  type IdentityMatch,
  type Position,
  type PositionPairing,
} from './types.js'

function percent(value: Fraction, scale = WEIGHT_SCALE): string {
  return roundScaledRatio(value.numerator * 100n, value.denominator, scale)
}

function scaledFractionDecimal(value: Fraction): string {
  return roundScaledRatio(value.numerator, value.denominator * 10n ** BigInt(VALUE_SCALE), VALUE_SCALE)
}

export function positionKey(holding: GuruAnalyticsHolding): string {
  if (holding.securityId === null) return `UNRESOLVED:${holding.sourceRowKey}`
  return `SECURITY:${holding.securityId}:${holding.quantityType}:${holding.putCall ?? 'NONE'}`
}

function metadataValue(current: string | null, next: string | null): string | null {
  if (current === null) return next
  if (next === null) return current
  return current.localeCompare(next) <= 0 ? current : next
}

export function aggregate(snapshot: GuruAnalyticsSnapshot): {
  positions: Position[]
  sourceRowCount: number
  mappedRowCount: number
  totalValue: bigint
} {
  const buckets = new Map<string, Position>()
  const sourceKeys = new Set<string>()
  let mappedRowCount = 0
  for (const holding of snapshot.holdings) {
    if (!holding.sourceRowKey || sourceKeys.has(holding.sourceRowKey))
      throw new Error('Guru portfolio source row keys must be unique and non-empty')
    sourceKeys.add(holding.sourceRowKey)
    if (holding.quantityType !== 'SH' && holding.quantityType !== 'PRN')
      throw new Error(`Invalid quantity type: ${holding.quantityType}`)
    if (holding.putCall !== null && holding.putCall !== 'PUT' && holding.putCall !== 'CALL')
      throw new Error(`Invalid Put/Call exposure: ${holding.putCall}`)
    if (holding.mappingStatus === 'MATCHED' || holding.mappingStatus === 'MANUAL_OVERRIDE') {
      if (holding.securityId === null) throw new Error('Resolved Guru portfolio holding must include a security ID')
      mappedRowCount += 1
    } else if (holding.securityId !== null)
      throw new Error('Unresolved Guru portfolio holding cannot include a security ID')
    const quantity = parseDecimal(holding.quantity)
    const rawValue = parseDecimal(holding.reportedValue)
    if (quantity < 0n || rawValue < 0n)
      throw new Error('Guru portfolio quantities and reported values cannot be negative')
    const value =
      holding.reportedValueUnit === 'USD'
        ? rawValue
        : holding.reportedValueUnit === 'THOUSANDS_USD'
          ? rawValue * 1000n
          : (() => {
              throw new Error(`Unsupported reported value unit: ${holding.reportedValueUnit}`)
            })()
    const key = positionKey(holding)
    const existing = buckets.get(key)
    if (!existing) {
      buckets.set(key, {
        key,
        securityId: holding.securityId,
        ticker: holding.ticker,
        company: holding.company,
        sector: holding.sector,
        industry: holding.industry,
        quantityType: holding.quantityType,
        putCall: holding.putCall,
        quantity,
        reportedValueUsd: value,
        sourceRowCount: 1,
        rank: 0,
      })
    } else {
      existing.quantity += quantity
      existing.reportedValueUsd += value
      existing.sourceRowCount += 1
      existing.ticker = metadataValue(existing.ticker, holding.ticker)
      existing.company = metadataValue(existing.company, holding.company) ?? ''
      existing.sector = metadataValue(existing.sector, holding.sector)
      existing.industry = metadataValue(existing.industry, holding.industry)
    }
  }
  const positions = [...buckets.values()].sort((left, right) => {
    if (left.reportedValueUsd !== right.reportedValueUsd) return left.reportedValueUsd > right.reportedValueUsd ? -1 : 1
    return left.key.localeCompare(right.key)
  })
  positions.forEach((position, index) => {
    position.rank = index + 1
  })
  return {
    positions,
    sourceRowCount: snapshot.holdings.length,
    mappedRowCount,
    totalValue: positions.reduce((sum, position) => sum + position.reportedValueUsd, 0n),
  }
}

export function allocation(
  positions: readonly Position[],
  field: 'sector' | 'industry',
  total: bigint,
): { buckets: AllocationBucket[]; residual: AllocationResidual } {
  const values = new Map<string, bigint>()
  let unclassified = 0n
  for (const position of positions) {
    const label = position[field]?.trim()
    if (!label) unclassified += position.reportedValueUsd
    else values.set(label, (values.get(label) ?? 0n) + position.reportedValueUsd)
  }
  const buckets = [...values]
    .sort((left, right) => left[0].localeCompare(right[0]))
    .map(([name, value]) => ({ name, value }))
    .sort((left, right) =>
      left.value === right.value ? left.name.localeCompare(right.name) : left.value > right.value ? -1 : 1,
    )
    .map(({ name, value }) => ({
      name,
      reportedValueUsd: formatDecimal(value),
      weightPercent: total > 0n ? percent(fraction(value, total)) : '0',
    }))
  return {
    buckets,
    residual: {
      reportedValueUsd: formatDecimal(unclassified),
      weightPercent: total > 0n ? percent(fraction(unclassified, total)) : '0',
    },
  }
}

function actionFor(delta: Fraction, previous: Fraction, thresholds: GuruActionThresholds): GuruAction {
  if (previous.numerator === 0n) return delta.numerator > 0n ? 'NEW' : delta.numerator < 0n ? 'EXIT' : 'UNCHANGED'
  const change = divFraction(delta, previous)
  const threshold = (value: string) => fraction(parseDecimal(value), 10n ** BigInt(VALUE_SCALE))
  const strongAdd = threshold(thresholds.strongAddPercent)
  const add = threshold(thresholds.addPercent)
  const reduce = threshold(thresholds.reducePercent)
  const strongReduce = threshold(thresholds.strongReducePercent)
  const changePercent = mulFraction(change, fraction(100n))
  if (compareFractions(changePercent, strongAdd) >= 0) return 'STRONG_ADD'
  if (compareFractions(changePercent, add) > 0) return 'ADD'
  if (compareFractions(changePercent, strongReduce) <= 0) return 'STRONG_REDUCE'
  if (compareFractions(changePercent, reduce) < 0) return 'REDUCE'
  return 'UNCHANGED'
}

export function weights(positions: readonly Position[], total: bigint): Map<string, Fraction> {
  return new Map(
    positions.map(position => [position.key, total > 0n ? fraction(position.reportedValueUsd, total) : fraction(0n)]),
  )
}

export function emptyActionCounts(): Record<GuruAction, number> {
  return { NEW: 0, STRONG_ADD: 0, ADD: 0, UNCHANGED: 0, REDUCE: 0, STRONG_REDUCE: 0, EXIT: 0 }
}

export function comparePositions(
  current: Position,
  previous: Position | undefined,
  identity: IdentityMatch | undefined,
  currentWeight: Fraction,
  previousWeight: Fraction | undefined,
  thresholds: GuruActionThresholds,
): GuruPortfolioChange {
  const rawPreviousQuantity = previous ? fraction(previous.quantity) : fraction(0n)
  const comparablePreviousQuantity = previous
    ? mulFraction(rawPreviousQuantity, identity?.factor ?? fraction(1n))
    : fraction(0n)
  const delta = subFraction(fraction(current.quantity), comparablePreviousQuantity)
  const action = previous ? actionFor(delta, comparablePreviousQuantity, thresholds) : 'NEW'
  return {
    positionKey: current.key,
    securityId: current.securityId,
    ticker: current.ticker,
    company: current.company,
    quantityType: current.quantityType,
    putCall: current.putCall,
    action,
    previousQuantity: previous ? formatDecimal(previous.quantity) : null,
    comparablePreviousQuantity: previous ? scaledFractionDecimal(comparablePreviousQuantity) : null,
    currentQuantity: formatDecimal(current.quantity),
    quantityChange: scaledFractionDecimal(delta),
    quantityChangePercent:
      previous && comparablePreviousQuantity.numerator !== 0n
        ? percent(divFraction(delta, comparablePreviousQuantity))
        : null,
    quantityAdjustmentFactor: previous
      ? roundScaledRatio(
          (identity?.factor ?? fraction(1n)).numerator,
          (identity?.factor ?? fraction(1n)).denominator,
          12,
        )
      : null,
    corporateActionEventIds: identity?.eventIds ?? [],
    previousWeightPercent: previous && previousWeight ? percent(previousWeight) : null,
    currentWeightPercent: percent(currentWeight),
    weightChangePercentagePoints:
      previous && previousWeight ? percent(subFraction(currentWeight, previousWeight)) : null,
    previousRank: previous?.rank ?? null,
    currentRank: current.rank,
    rankChange: previous ? previous.rank - current.rank : null,
    previousReportedValueUsd: previous ? formatDecimal(previous.reportedValueUsd) : null,
    currentReportedValueUsd: formatDecimal(current.reportedValueUsd),
    reportedValueChangeUsd: previous ? formatDecimal(current.reportedValueUsd - previous.reportedValueUsd) : null,
  }
}

export function exposureKey(position: Position): string {
  return `${position.quantityType}:${position.putCall ?? 'NONE'}`
}

export function pairPositions(
  currentPositions: readonly Position[],
  previousPositions: readonly Position[],
  identityEvents: readonly GuruSecurityIdentityEvent[],
  previousPeriod: string,
  currentPeriod: string,
): PositionPairing {
  const activeEvents = activeCorporateEvents(identityEvents, previousPeriod, currentPeriod)
  const previousByExposure = new Map<string, Position[]>()
  const currentByExposure = new Map<string, Position[]>()
  for (const position of previousPositions)
    if (position.securityId)
      previousByExposure.set(exposureKey(position), [
        ...(previousByExposure.get(exposureKey(position)) ?? []),
        position,
      ])
  for (const position of currentPositions)
    if (position.securityId)
      currentByExposure.set(exposureKey(position), [...(currentByExposure.get(exposureKey(position)) ?? []), position])
  const candidatesByCurrent = new Map<string, Array<{ previous: Position; identity: IdentityMatch }>>()
  const candidatesByPrevious = new Map<string, string[]>()
  const currentByExposureId = new Map<string, Position>()
  for (const [exposure, positions] of currentByExposure)
    for (const position of positions) currentByExposureId.set(`${exposure}:${position.securityId}`, position)

  for (const [exposure, priorPositions] of previousByExposure) {
    const currentPositionsForExposure = currentByExposure.get(exposure) ?? []
    const currentIds = new Set(
      currentPositionsForExposure.flatMap(position => (position.securityId ? [position.securityId] : [])),
    )
    const eventsBySource = new Map<string, GuruSecurityIdentityEvent[]>()
    for (const event of activeEvents)
      if (
        event.kind === 'SHARE_CLASS_CONTINUITY' &&
        event.comparable &&
        event.toSecurityId &&
        event.newSharesPerOldShare
      ) {
        eventsBySource.set(event.fromSecurityId, [...(eventsBySource.get(event.fromSecurityId) ?? []), event])
      }
    for (const previous of priorPositions) {
      const reachable = new Map<string, IdentityMatch[]>()
      const exact = currentByExposureId.get(`${exposure}:${previous.securityId}`)
      if (exact && previous.securityId) {
        const identity = identityMatch(
          previous.securityId,
          exact.securityId!,
          previousPeriod,
          currentPeriod,
          identityEvents,
        )
        if (identity) reachable.set(exact.securityId!, [identity])
      }
      const queue: Array<{ securityId: string; factor: Fraction; eventIds: string[]; visited: Set<string> }> = [
        {
          securityId: previous.securityId!,
          factor: fraction(1n),
          eventIds: [],
          visited: new Set([previous.securityId!]),
        },
      ]
      while (queue.length) {
        const node = queue.shift()!
        for (const event of eventsBySource.get(node.securityId) ?? []) {
          if (!event.toSecurityId || node.visited.has(event.toSecurityId)) continue
          const factor = mulFraction(node.factor, shareFactor(event.newSharesPerOldShare!))
          const eventIds = [...node.eventIds, event.id]
          if (currentIds.has(event.toSecurityId))
            reachable.set(event.toSecurityId, [...(reachable.get(event.toSecurityId) ?? []), { factor, eventIds }])
          queue.push({
            securityId: event.toSecurityId,
            factor,
            eventIds,
            visited: new Set([...node.visited, event.toSecurityId]),
          })
        }
      }
      for (const [securityId, identities] of reachable) {
        const current = currentByExposureId.get(`${exposure}:${securityId}`)
        if (!current) continue
        for (const identity of identities) {
          candidatesByCurrent.set(current.key, [
            ...(candidatesByCurrent.get(current.key) ?? []),
            { previous, identity },
          ])
          candidatesByPrevious.set(previous.key, [...(candidatesByPrevious.get(previous.key) ?? []), current.key])
        }
      }
    }
  }

  const blockedCurrent = new Set<string>()
  const blockedPrevious = new Set<string>()
  for (const event of activeEvents) {
    if ((event.kind === 'MERGER' || event.kind === 'SPIN_OFF') && !event.comparable && event.toSecurityId) {
      for (const previous of previousPositions)
        for (const current of currentPositions) {
          if (
            previous.securityId === event.fromSecurityId &&
            current.securityId === event.toSecurityId &&
            exposureKey(previous) === exposureKey(current)
          ) {
            blockedPrevious.add(previous.key)
            blockedCurrent.add(current.key)
          }
        }
    }
  }
  const pairsByCurrent = new Map<string, { previous: Position; identity: IdentityMatch }>()
  for (const [key, candidates] of candidatesByCurrent) {
    if (candidates.length !== 1 || candidatesByPrevious.get(candidates[0]!.previous.key)?.length !== 1) continue
    pairsByCurrent.set(key, candidates[0]!)
  }
  const hasNonComparableEvents = activeEvents.some(event => {
    if (event.kind === 'DELISTING' && !event.comparable)
      return previousPositions.some(position => position.securityId === event.fromSecurityId)
    if ((event.kind === 'MERGER' || event.kind === 'SPIN_OFF') && !event.comparable && event.toSecurityId)
      return previousPositions.some(
        previous =>
          previous.securityId === event.fromSecurityId &&
          currentPositions.some(
            current => current.securityId === event.toSecurityId && exposureKey(current) === exposureKey(previous),
          ),
      )
    return false
  })
  return {
    pairsByCurrent,
    candidateCurrentKeys: new Set(candidatesByCurrent.keys()),
    candidatePreviousKeys: new Set(candidatesByPrevious.keys()),
    blockedCurrentKeys: blockedCurrent,
    blockedPreviousKeys: blockedPrevious,
    hasAmbiguousCandidates:
      [...candidatesByCurrent.values()].some(candidates => candidates.length !== 1) ||
      [...candidatesByPrevious.values()].some(candidates => candidates.length !== 1),
    hasNonComparableEvents,
  }
}
