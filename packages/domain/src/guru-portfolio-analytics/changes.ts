import { addFraction, formatDecimal, fraction, mulFraction, parseDecimal, roundScaledRatio } from '../decimal.js'
import type { Fraction } from '../decimal.js'
import {
  aggregate,
  allocation,
  comparePositions,
  emptyActionCounts,
  exposureKey,
  pairPositions,
  weights,
} from './aggregation.js'
import { adjacentQuarter, delistedDuring, nonComparableTransition, validatePeriodEnd } from './identity.js'
import {
  DEFAULT_GURU_ACTION_THRESHOLDS,
  GURU_PORTFOLIO_ANALYTICS_VERSION,
  VALUE_SCALE,
  WEIGHT_SCALE,
  type GuruActionThresholds,
  type GuruAnalyticsSnapshot,
  type GuruPortfolioAnalytics,
  type GuruPortfolioChange,
  type GuruSecurityIdentityEvent,
  type Position,
  type PositionPairing,
} from './types.js'

function percent(value: Fraction, scale = WEIGHT_SCALE): string {
  return roundScaledRatio(value.numerator * 100n, value.denominator, scale)
}

export function buildChanges(
  currentPositions: readonly Position[],
  previousPositions: readonly Position[],
  currentTotal: bigint,
  previousTotal: bigint,
  completeMappings: boolean,
  thresholds: GuruActionThresholds,
  identityEvents: readonly GuruSecurityIdentityEvent[],
  previousPeriod: string,
  currentPeriod: string,
): { changes: GuruPortfolioChange[]; pairing: PositionPairing } {
  const currentWeights = weights(currentPositions, currentTotal)
  const previousWeights = weights(previousPositions, previousTotal)
  const changes: GuruPortfolioChange[] = []
  const pairing = pairPositions(currentPositions, previousPositions, identityEvents, previousPeriod, currentPeriod)
  const pairedPrevious = new Set<string>()
  for (const current of currentPositions) {
    if (!current.securityId) continue
    const pair = pairing.pairsByCurrent.get(current.key)
    if (pair) {
      pairedPrevious.add(pair.previous.key)
      changes.push(
        comparePositions(
          current,
          pair.previous,
          pair.identity,
          currentWeights.get(current.key) ?? fraction(0n),
          previousWeights.get(pair.previous.key),
          thresholds,
        ),
      )
    }
  }
  for (const current of currentPositions) {
    if (
      !current.securityId ||
      pairing.pairsByCurrent.has(current.key) ||
      pairing.candidateCurrentKeys.has(current.key) ||
      pairing.blockedCurrentKeys.has(current.key) ||
      !completeMappings
    )
      continue
    const transformed = previousPositions.some(
      previous =>
        previous.securityId &&
        exposureKey(previous) === exposureKey(current) &&
        nonComparableTransition(
          previous.securityId,
          current.securityId!,
          previousPeriod,
          currentPeriod,
          identityEvents,
        ),
    )
    if (!transformed)
      changes.push(
        comparePositions(
          current,
          undefined,
          undefined,
          currentWeights.get(current.key) ?? fraction(0n),
          undefined,
          thresholds,
        ),
      )
  }
  if (completeMappings) {
    for (const previous of previousPositions) {
      if (
        !previous.securityId ||
        pairedPrevious.has(previous.key) ||
        pairing.candidatePreviousKeys.has(previous.key) ||
        pairing.blockedPreviousKeys.has(previous.key) ||
        delistedDuring(previous.securityId, previousPeriod, currentPeriod, identityEvents)
      )
        continue
      const transformed = currentPositions.some(
        current =>
          current.securityId &&
          exposureKey(current) === exposureKey(previous) &&
          nonComparableTransition(
            previous.securityId!,
            current.securityId,
            previousPeriod,
            currentPeriod,
            identityEvents,
          ),
      )
      if (transformed) continue
      changes.push({
        positionKey: previous.key,
        securityId: previous.securityId,
        ticker: previous.ticker,
        company: previous.company,
        quantityType: previous.quantityType,
        putCall: previous.putCall,
        action: 'EXIT',
        previousQuantity: formatDecimal(previous.quantity),
        currentQuantity: null,
        comparablePreviousQuantity: formatDecimal(previous.quantity),
        quantityChange: formatDecimal(-previous.quantity),
        quantityChangePercent: previous.quantity > 0n ? '-100' : null,
        quantityAdjustmentFactor: null,
        corporateActionEventIds: [],
        previousWeightPercent: previousTotal > 0n ? percent(fraction(previous.reportedValueUsd, previousTotal)) : '0',
        currentWeightPercent: null,
        weightChangePercentagePoints:
          previousTotal > 0n ? percent(fraction(-previous.reportedValueUsd, previousTotal)) : '0',
        previousRank: previous.rank,
        currentRank: null,
        rankChange: null,
        previousReportedValueUsd: formatDecimal(previous.reportedValueUsd),
        currentReportedValueUsd: null,
        reportedValueChangeUsd: formatDecimal(-previous.reportedValueUsd),
      })
    }
  }
  return {
    changes: changes.sort(
      (left, right) => left.action.localeCompare(right.action) || left.positionKey.localeCompare(right.positionKey),
    ),
    pairing,
  }
}

export function disclosedWeightTurnover(
  current: readonly Position[],
  previous: readonly Position[],
  currentTotal: bigint,
  previousTotal: bigint,
  pairing: PositionPairing,
): string | null {
  if (currentTotal === 0n || previousTotal === 0n) return null
  const pairedPrevious = new Set<string>()
  const currentByKey = new Map<string, Position>()
  const previousByKey = new Map<string, Position>()
  for (const position of current) currentByKey.set(position.key, position)
  for (const position of previous) previousByKey.set(position.key, position)
  for (const [currentKey, pair] of pairing.pairsByCurrent) {
    currentByKey.set(currentKey, current.find(position => position.key === currentKey)!)
    previousByKey.set(currentKey, pair.previous)
    if (pair.previous.key !== currentKey) pairedPrevious.add(pair.previous.key)
  }
  for (const key of pairedPrevious) previousByKey.delete(key)
  const keys = new Set([...currentByKey.keys(), ...previousByKey.keys()])
  let distance = fraction(0n)
  for (const key of keys) {
    const currentValue = currentByKey.get(key)?.reportedValueUsd ?? 0n
    const previousValue = previousByKey.get(key)?.reportedValueUsd ?? 0n
    distance = addFraction(
      distance,
      fraction(
        currentValue * previousTotal - previousValue * currentTotal < 0n
          ? -(currentValue * previousTotal - previousValue * currentTotal)
          : currentValue * previousTotal - previousValue * currentTotal,
        currentTotal * previousTotal,
      ),
    )
  }
  return percent(fraction(distance.numerator, distance.denominator * 2n))
}

export function turnoverBand(value: string | null): 'LOW' | 'MODERATE' | 'HIGH' | null {
  if (value === null) return null
  const decimal = parseDecimal(value)
  if (decimal < 10n * 10n ** BigInt(VALUE_SCALE)) return 'LOW'
  if (decimal < 30n * 10n ** BigInt(VALUE_SCALE)) return 'MODERATE'
  return 'HIGH'
}

export function calculateGuruPortfolioAnalytics(input: {
  current: GuruAnalyticsSnapshot
  previous?: GuruAnalyticsSnapshot
  thresholds?: GuruActionThresholds
  identityEvents?: readonly GuruSecurityIdentityEvent[]
}): GuruPortfolioAnalytics {
  const { current, previous } = input
  validatePeriodEnd(current.periodEnd)
  if (current.status !== 'READY') throw new Error('Current Guru portfolio snapshot must be READY')
  const thresholds = input.thresholds ?? DEFAULT_GURU_ACTION_THRESHOLDS
  const currentData = aggregate(current)
  const previousData = previous ? aggregate(previous) : undefined
  const completeCurrent = currentData.sourceRowCount === currentData.mappedRowCount
  const completePrevious = previousData ? previousData.sourceRowCount === previousData.mappedRowCount : false
  const adjacent = previous?.status === 'READY' && adjacentQuarter(previous.periodEnd, current.periodEnd)
  const pairing =
    adjacent && previousData
      ? pairPositions(
          currentData.positions,
          previousData.positions,
          input.identityEvents ?? [],
          previous.periodEnd,
          current.periodEnd,
        )
      : undefined
  const comparisonStatus: GuruPortfolioAnalytics['comparisonStatus'] = !previous
    ? 'BASELINE'
    : previous.status !== 'READY'
      ? 'PREVIOUS_NOT_READY'
      : !adjacentQuarter(previous.periodEnd, current.periodEnd)
        ? 'NON_ADJACENT_QUARTER'
        : !completeCurrent || !completePrevious
          ? 'MAPPING_INCOMPLETE'
          : pairing?.hasAmbiguousCandidates || pairing?.hasNonComparableEvents
            ? 'CORPORATE_ACTION_INCOMPLETE'
            : 'COMPARABLE'
  const canCompare =
    comparisonStatus === 'COMPARABLE' ||
    comparisonStatus === 'MAPPING_INCOMPLETE' ||
    comparisonStatus === 'CORPORATE_ACTION_INCOMPLETE'
  const changeResult = canCompare
    ? buildChanges(
        currentData.positions,
        previousData!.positions,
        currentData.totalValue,
        previousData!.totalValue,
        completeCurrent && completePrevious,
        thresholds,
        input.identityEvents ?? [],
        previous!.periodEnd,
        current.periodEnd,
      )
    : undefined
  const changes = changeResult?.changes ?? []
  const counts = emptyActionCounts()
  changes.forEach(change => {
    counts[change.action] += 1
  })
  const sectors = allocation(currentData.positions, 'sector', currentData.totalValue)
  const industries = allocation(currentData.positions, 'industry', currentData.totalValue)
  const sortedPositions = currentData.positions
  const topSum = (count: number) =>
    sortedPositions.slice(0, count).reduce((sum, position) => sum + position.reportedValueUsd, 0n)
  const concentration = (count: number) =>
    currentData.totalValue > 0n ? percent(fraction(topSum(count), currentData.totalValue)) : '0'
  let hhi = fraction(0n)
  if (currentData.totalValue > 0n)
    for (const position of sortedPositions) {
      const weight = fraction(position.reportedValueUsd, currentData.totalValue)
      hhi = addFraction(hhi, mulFraction(weight, weight))
    }
  const topHoldings = sortedPositions.slice(0, 5).map(position => ({
    positionKey: position.key,
    securityId: position.securityId,
    ticker: position.ticker,
    company: position.company,
    quantityType: position.quantityType,
    putCall: position.putCall,
    quantity: formatDecimal(position.quantity),
    reportedValueUsd: formatDecimal(position.reportedValueUsd),
    weightPercent:
      currentData.totalValue > 0n ? percent(fraction(position.reportedValueUsd, currentData.totalValue)) : '0',
    rank: position.rank,
  }))
  let turnoverReason: GuruPortfolioAnalytics['turnoverUnavailableReason'] = null
  if (!previous) turnoverReason = 'BASELINE'
  else if (previous.status !== 'READY') turnoverReason = 'PREVIOUS_NOT_READY'
  else if (!adjacentQuarter(previous.periodEnd, current.periodEnd)) turnoverReason = 'NON_ADJACENT_QUARTER'
  else if (!completeCurrent || !completePrevious) turnoverReason = 'MAPPING_INCOMPLETE'
  else if (changeResult?.pairing.hasAmbiguousCandidates || changeResult?.pairing.hasNonComparableEvents)
    turnoverReason = 'CORPORATE_ACTION_INCOMPLETE'
  else if (currentData.totalValue === 0n || previousData!.totalValue === 0n) turnoverReason = 'ZERO_REPORTED_VALUE'
  const turnover =
    turnoverReason === null
      ? disclosedWeightTurnover(
          currentData.positions,
          previousData!.positions,
          currentData.totalValue,
          previousData!.totalValue,
          changeResult!.pairing,
        )
      : null
  const addActions = changes
    .filter(change => change.action === 'NEW' || change.action === 'ADD' || change.action === 'STRONG_ADD')
    .sort((left, right) => {
      const leftWeight = parseDecimal(left.currentWeightPercent ?? '0')
      const rightWeight = parseDecimal(right.currentWeightPercent ?? '0')
      return leftWeight === rightWeight
        ? left.positionKey.localeCompare(right.positionKey)
        : rightWeight > leftWeight
          ? 1
          : -1
    })
  const reduceActions = changes
    .filter(change => change.action === 'REDUCE' || change.action === 'STRONG_REDUCE' || change.action === 'EXIT')
    .sort((left, right) => {
      const leftWeight = parseDecimal(left.previousWeightPercent ?? '0')
      const rightWeight = parseDecimal(right.previousWeightPercent ?? '0')
      return leftWeight === rightWeight
        ? left.positionKey.localeCompare(right.positionKey)
        : rightWeight > leftWeight
          ? 1
          : -1
    })
  return {
    version: GURU_PORTFOLIO_ANALYTICS_VERSION,
    periodEnd: current.periodEnd,
    comparisonStatus,
    portfolio: {
      reportedValueUsd: formatDecimal(currentData.totalValue),
      holdingCount: currentData.positions.length,
      sourceRowCount: currentData.sourceRowCount,
      mappedRowCount: currentData.mappedRowCount,
      mappingCoveragePercent:
        currentData.sourceRowCount === 0
          ? '100'
          : roundScaledRatio(BigInt(currentData.mappedRowCount) * 100n, BigInt(currentData.sourceRowCount)),
      topOneConcentrationPercent: concentration(1),
      topFiveConcentrationPercent: concentration(5),
      topTenConcentrationPercent: concentration(10),
      hhi: roundScaledRatio(hhi.numerator * 10_000n, hhi.denominator, 4),
      largestPosition: topHoldings[0] ?? null,
      topHoldings,
      sectorAllocation: sectors.buckets,
      unclassifiedSector: sectors.residual,
      industryAllocation: industries.buckets,
      unclassifiedIndustry: industries.residual,
    },
    changes,
    actionCounts: counts,
    largestAdds: addActions.slice(0, 5),
    largestReductions: reduceActions.slice(0, 5),
    disclosedWeightTurnoverPercent: turnover,
    turnoverBand: turnoverBand(turnover),
    turnoverUnavailableReason: turnoverReason,
  }
}
