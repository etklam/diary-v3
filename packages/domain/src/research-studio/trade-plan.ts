import { finitePositive, isIsoDate } from './validation.js'
import type {
  ResearchMetrics,
  ResearchPlanZone,
  ResearchTradePlanCandidate,
  ResearchTradePlanContext,
  RewardRiskResult,
  StructuralAnchor,
  StructuralLevel,
} from './types.js'

function zoneAround(price: number, atr: number | null, close: number): { lower: number; upper: number } | null {
  if (!isFiniteNumber(atr) || !finitePositive(close)) return null
  const buffer = Math.max(atr * 0.25, close * 0.005)
  return { lower: price - buffer, upper: price + buffer }
}

function isFiniteNumber(value: number | null): value is number {
  return value !== null && Number.isFinite(value)
}

export function deriveStructuralLevels(metrics: ResearchMetrics, maxPerSide = 3): readonly StructuralLevel[] {
  const close = metrics.latest.close
  const anchors: StructuralAnchor[] = []
  for (const pivot of metrics.pivots) {
    const range = zoneAround(pivot.price, metrics.latest.atr14, close)
    if (!range) continue
    anchors.push({
      anchorId: `pivot-${pivot.type}-${pivot.date}`,
      type: pivot.type === 'high' ? 'pivot_high' : 'pivot_low',
      date: pivot.date,
      ...range,
      center: pivot.price,
      basis: 'indicator_ohlc',
      metricPath: `pivots.${pivot.type}.${pivot.date}`,
      confirmed: pivot.confirmedOn <= metrics.referenceSession,
    })
  }
  for (const gap of metrics.gaps.filter(gap => gap.status !== 'filled')) {
    anchors.push({
      anchorId: `gap-${gap.type}-${gap.date}`,
      type: 'gap',
      date: gap.date,
      lower: gap.lower,
      upper: gap.upper,
      center: (gap.lower + gap.upper) / 2,
      basis: 'indicator_ohlc',
      metricPath: `gaps.${gap.date}`,
      confirmed: true,
    })
  }
  const movingAverages: Array<[string, number | null]> = [
    ['ema10', metrics.latest.ema10],
    ['ema20', metrics.latest.ema20],
    ['sma50', metrics.latest.sma50],
    ['sma200', metrics.latest.sma200],
  ]
  for (const [name, value] of movingAverages) {
    if (!isFiniteNumber(value)) continue
    const range = zoneAround(value, metrics.latest.atr14, close)
    if (!range) continue
    anchors.push({
      anchorId: `ma-${name}-${metrics.referenceSession}`,
      type: 'moving_average',
      date: metrics.referenceSession,
      ...range,
      center: value,
      basis: 'indicator_close',
      metricPath: `latest.${name}`,
      confirmed: true,
    })
  }
  const sides: Array<['support' | 'resistance', StructuralAnchor[]]> = [
    ['support', anchors.filter(anchor => anchor.center <= close).sort((a, b) => b.center - a.center)],
    ['resistance', anchors.filter(anchor => anchor.center > close).sort((a, b) => a.center - b.center)],
  ]
  const output: StructuralLevel[] = []
  for (const [side, sideAnchors] of sides) {
    const selected: StructuralAnchor[] = []
    for (const anchor of sideAnchors) {
      if (selected.length >= maxPerSide * 2) break
      selected.push(anchor)
    }
    for (let index = 0; index < selected.length; index += 1) {
      const first = selected[index]
      if (!first) continue
      const second = selected[index + 1]
      let merged = first
      if (second && Math.abs(first.center - second.center) <= (metrics.latest.atr14 ?? 0) * 0.5) {
        const lower = Math.min(first.lower, second.lower)
        const upper = Math.max(first.upper, second.upper)
        if (isFiniteNumber(metrics.latest.atr14) && upper - lower <= metrics.latest.atr14 * 1.5) {
          merged = {
            ...first,
            lower,
            upper,
            center: (lower + upper) / 2,
            anchorId: `${first.anchorId}+${second.anchorId}`,
            metricPath: `${first.metricPath},${second.metricPath}`,
          }
          index += 1
        }
      }
      output.push({
        zoneId: `${side}-${output.filter(level => level.side === side).length + 1}`,
        side,
        lower: merged.lower,
        upper: merged.upper,
        center: merged.center,
        anchors: merged.anchorId.split('+'),
        basis: merged.basis,
        confirmedAsOf: metrics.referenceSession,
        impact:
          side === 'support'
            ? 'A close below the lower edge weakens the support thesis.'
            : 'A close above the upper edge confirms only with the method volume and close rules.',
      })
      if (output.filter(level => level.side === side).length >= maxPerSide) break
    }
  }
  return output
}

export function calculateRewardRisk(
  entry: { lower: number; upper: number },
  stop: { lower: number; upper: number },
  target: { lower: number; upper: number },
): RewardRiskResult {
  const validZones = [entry, stop, target].every(
    zone => finitePositive(zone.lower) && finitePositive(zone.upper) && zone.lower <= zone.upper,
  )
  const ordered = validZones && stop.upper < entry.lower && entry.upper < target.lower
  if (!ordered)
    return {
      valid: false,
      reason: 'Long zones must satisfy stop < entry < target.',
      entryMid: null,
      stopMid: null,
      targetMid: null,
      riskMid: null,
      rewardMid: null,
      mid: null,
      conservative: null,
    }
  const entryMid = (entry.lower + entry.upper) / 2
  const stopMid = (stop.lower + stop.upper) / 2
  const targetMid = (target.lower + target.upper) / 2
  const riskMid = entryMid - stopMid
  const rewardMid = targetMid - entryMid
  const mid = riskMid > 0 ? rewardMid / riskMid : null
  const conservativeRisk = entry.upper - stop.lower
  const conservativeReward = target.lower - entry.upper
  const conservative = conservativeRisk > 0 ? conservativeReward / conservativeRisk : null
  return {
    valid: mid !== null && conservative !== null,
    reason: mid !== null && conservative !== null ? null : 'Entry and stop zones do not produce positive risk.',
    entryMid,
    stopMid,
    targetMid,
    riskMid,
    rewardMid,
    mid,
    conservative,
  }
}

function planZone(level: StructuralLevel): ResearchPlanZone {
  return {
    zoneId: level.zoneId,
    lower: level.lower,
    upper: level.upper,
    anchors: [...level.anchors],
    basis: level.basis,
  }
}

function candidateUnavailable(
  setupType: ResearchTradePlanCandidate['setupType'],
  reason: string,
  availableZoneIds: readonly string[],
  validUntilSession: string | null,
): ResearchTradePlanCandidate {
  return {
    planId: setupType,
    setupType,
    status: 'N_A',
    trigger: null,
    triggerPrice: null,
    confirmation: null,
    entry: null,
    structuralStop: null,
    target1: null,
    target2: null,
    midRewardRisk: { target1: null, target2: null },
    conservativeRewardRisk: { target1: null, target2: null },
    eventStatus: 'UNVERIFIED',
    invalidation: null,
    validUntilSession,
    positionSize: null,
    selectedZoneIds: [],
    requiresHumanReview: true,
    reason,
    availableZoneIds,
  }
}

function deriveOneTradePlan(
  setupType: ResearchTradePlanCandidate['setupType'],
  levels: readonly StructuralLevel[],
  context: ResearchTradePlanContext,
  validUntilSession: string | null,
): ResearchTradePlanCandidate {
  const supports = levels.filter(level => level.side === 'support').sort((a, b) => b.center - a.center)
  const resistances = levels.filter(level => level.side === 'resistance').sort((a, b) => a.lower - b.lower)
  const eligiblePullbackSupports = supports.filter(level =>
    level.anchors.some(anchor => anchor.startsWith('gap-') || anchor.startsWith('pivot-low-')),
  )
  const entry =
    setupType === 'breakout'
      ? resistances[0]
      : eligiblePullbackSupports.find(level => context.currentClose !== null && level.center < context.currentClose)
  const availableZoneIds = [...supports, ...resistances].map(level => level.zoneId)
  if (!entry)
    return candidateUnavailable(
      setupType,
      setupType === 'breakout'
        ? 'No resistance zone is available for a conditional breakout retest.'
        : 'No eligible gap or confirmed-pivot support zone is below the reference close.',
      availableZoneIds,
      validUntilSession,
    )
  if (setupType === 'breakout' && !finitePositive(context.atr14))
    return candidateUnavailable(
      setupType,
      'ATR(14) is unavailable, so the required 0.10 ATR breakout buffer cannot be calculated.',
      availableZoneIds,
      validUntilSession,
    )

  const stop = supports.find(level => level.upper < entry.lower)
  if (!stop)
    return candidateUnavailable(
      setupType,
      'No real support zone lies strictly below the selected entry zone.',
      availableZoneIds,
      validUntilSession,
    )
  const targets = resistances.filter(level => level.zoneId !== entry.zoneId && level.center > entry.center)
  const target1Level = targets[0]
  if (!target1Level)
    return candidateUnavailable(
      setupType,
      'No real resistance zone lies above the selected entry zone for target 1.',
      availableZoneIds,
      validUntilSession,
    )
  const target2Level = targets[1] ?? null
  const entryZone = planZone(entry)
  const stopZone = planZone(stop)
  const target1 = planZone(target1Level)
  const target1Rr = calculateRewardRisk(entryZone, stopZone, target1)
  if (!target1Rr.valid)
    return candidateUnavailable(
      setupType,
      target1Rr.reason ?? 'Selected entry, stop and first target do not form ordered long zones.',
      availableZoneIds,
      validUntilSession,
    )
  const target2Ordered = target2Level !== null && target2Level.lower > target1Level.upper
  const target2Candidate = target2Ordered && target2Level ? planZone(target2Level) : null
  const target2Rr = target2Candidate ? calculateRewardRisk(entryZone, stopZone, target2Candidate) : null
  const target2 = target2Rr?.valid ? target2Candidate : null
  const triggerPrice = setupType === 'breakout' ? entry.upper + context.atr14! * 0.1 : entry.upper
  const trigger =
    setupType === 'breakout'
      ? `Wait for a completed regular-session close above ${entry.zoneId} plus 0.10 ATR(14). The calculated threshold is ${triggerPrice}. This candidate assumes a later retest of the resistance zone; it is not an entry order.`
      : `Wait for price to test ${entry.zoneId}, then require a completed regular-session close back above the support zone's upper edge (${entry.upper}). This candidate is not a confirmed entry.`
  const confirmation =
    setupType === 'breakout'
      ? 'At the breakout close require RVOL20 >= 1.3 and the close in the upper half of that session range; then review a retest, event risk, benchmark confirmation and execution policy.'
      : 'Require the completed close to reclaim the support-zone upper edge; review contraction, event risk, benchmark confirmation and execution policy.'
  const reason = target2
    ? 'Deterministic zones produce both target reward/risk pairs. This remains WATCH because retest/confirmation, event status, benchmark context and execution policy require human review.'
    : target2Level
      ? 'The next resistance zone cannot be ordered beyond target 1; target 2 remains N/A and farther targets are not substituted.'
      : 'The first real target is available, but no second real resistance zone is available; target 2 remains N/A. This remains WATCH pending human review.'
  return {
    planId: setupType,
    setupType,
    status: 'WATCH',
    trigger,
    triggerPrice,
    confirmation,
    entry: entryZone,
    structuralStop: { ...stopZone, rule: 'next_lower_support_zone', stopPrice: null },
    target1,
    target2,
    midRewardRisk: { target1: target1Rr.mid, target2: target2Rr?.valid ? target2Rr.mid : null },
    conservativeRewardRisk: {
      target1: target1Rr.conservative,
      target2: target2Rr?.valid ? target2Rr.conservative : null,
    },
    eventStatus: 'UNVERIFIED',
    invalidation: `A completed close below ${stop.zoneId} weakens the structural thesis. An execution stop price is not set until execution policy is reviewed.`,
    validUntilSession,
    positionSize: null,
    selectedZoneIds: [entry.zoneId, stop.zoneId, target1.zoneId, ...(target2 ? [target2.zoneId] : [])],
    availableZoneIds,
    requiresHumanReview: true,
    reason,
  }
}

/** Derive conditional WATCH candidates only from existing, confirmed structural zones. */
export function deriveTradePlanCandidates(
  levels: readonly StructuralLevel[],
  context?: ResearchTradePlanContext,
): readonly ResearchTradePlanCandidate[] {
  if (!context || !isIsoDate(context.referenceSession) || !finitePositive(context.currentClose)) {
    return [
      candidateUnavailable(
        'breakout',
        'Reference close, ATR(14), or session context is unavailable.',
        levels.filter(level => level.side === 'resistance').map(level => level.zoneId),
        null,
      ),
      candidateUnavailable(
        'pullback',
        'Reference close or session context is unavailable.',
        levels.filter(level => level.side === 'support').map(level => level.zoneId),
        null,
      ),
    ]
  }
  const validUntilSession =
    context.validUntilSession &&
    isIsoDate(context.validUntilSession) &&
    context.validUntilSession > context.referenceSession
      ? context.validUntilSession
      : null
  return [
    deriveOneTradePlan('breakout', levels, context, validUntilSession),
    deriveOneTradePlan('pullback', levels, context, validUntilSession),
  ]
}
