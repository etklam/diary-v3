export interface TradePlanMetricInput {
  entryPrice?: string | number | null
  entryZoneLow?: string | number | null
  entryZoneHigh?: string | number | null
  stopLoss?: string | number | null
  targetPrice?: string | number | null
}

export interface TradePlanMetrics {
  referenceEntry: number | null
  stopLossPct: number | null
  targetPct: number | null
  riskRewardRatio: number | null
}

function parsePositiveNumber(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'string' && value.trim() === '') return null
  const parsed = typeof value === 'number' ? value : Number(value.trim())
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

/**
 * Derive risk/reward percentages and ratio from plan prices.
 * Uses entryPrice when present, otherwise the midpoint of entryZoneLow/High
 * (or whichever zone bound is set). Returns null metrics when inputs are incomplete.
 */
export function computeTradePlanMetrics(input: TradePlanMetricInput): TradePlanMetrics {
  const entry = parsePositiveNumber(input.entryPrice)
  const zoneLow = parsePositiveNumber(input.entryZoneLow)
  const zoneHigh = parsePositiveNumber(input.entryZoneHigh)

  const referenceEntry =
    entry ?? (zoneLow !== null && zoneHigh !== null ? (zoneLow + zoneHigh) / 2 : (zoneLow ?? zoneHigh))

  if (referenceEntry === null) {
    return { referenceEntry: null, stopLossPct: null, targetPct: null, riskRewardRatio: null }
  }

  const stop = parsePositiveNumber(input.stopLoss)
  const target = parsePositiveNumber(input.targetPrice)
  const stopLossPct = stop === null ? null : ((stop - referenceEntry) / referenceEntry) * 100
  const targetPct = target === null ? null : ((target - referenceEntry) / referenceEntry) * 100

  let riskRewardRatio: number | null = null
  if (stop !== null && target !== null) {
    const reward = target - referenceEntry
    const risk = referenceEntry - stop
    if ((reward > 0 && risk > 0) || (reward < 0 && risk < 0)) {
      riskRewardRatio = Math.abs(reward) / Math.abs(risk)
    }
  }

  return { referenceEntry, stopLossPct, targetPct, riskRewardRatio }
}
