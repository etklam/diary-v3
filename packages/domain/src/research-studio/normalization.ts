import { finitePositive, sortBars } from './validation.js'
import type { AdjustmentMode, NormalizedResearchResult, ResearchCalculationInput } from './types.js'

export class ResearchNormalizationError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'ResearchNormalizationError'
    this.code = code
  }
}

export function normalizeResearchBars(
  input: ResearchCalculationInput,
  mode: AdjustmentMode = input.adjustmentMode,
): NormalizedResearchResult {
  const bars = sortBars(input.bars)
  const reference = bars.find(bar => bar.date === input.referenceSession)
  if (!reference)
    throw new ResearchNormalizationError('REFERENCE_BAR_MISSING', 'The reference session has no canonical bar.')
  if (!finitePositive(reference.close))
    throw new ResearchNormalizationError('REFERENCE_CLOSE_INVALID', 'The reference close must be positive.')
  const referenceFactor =
    mode === 'total_return_rebased'
      ? finitePositive(reference.adjClose)
        ? reference.adjClose / reference.close
        : null
      : null
  if (mode === 'total_return_rebased' && referenceFactor === null) {
    throw new ResearchNormalizationError(
      'ADJUSTED_CLOSE_MISSING',
      'Total-return rebasing requires a valid adjusted close at the reference session.',
    )
  }
  const warnings: string[] = []
  if (mode === 'split_only')
    warnings.push('split_only: cash-dividend adjustment is unavailable; report quality is LIMITED.')
  const normalized = bars.map(bar => {
    if (mode === 'split_only') return { ...bar, adjustmentBasis: mode }
    if (!finitePositive(bar.adjClose)) {
      throw new ResearchNormalizationError('ADJUSTED_CLOSE_MISSING', `Adjusted close is missing for ${bar.date}.`)
    }
    const factor = bar.adjClose / bar.close
    const rebasingFactor = factor / (referenceFactor as number)
    return {
      ...bar,
      open: bar.open === null ? null : bar.open * rebasingFactor,
      high: bar.high === null ? null : bar.high * rebasingFactor,
      low: bar.low === null ? null : bar.low * rebasingFactor,
      close: bar.close * rebasingFactor,
      adjClose: bar.adjClose * rebasingFactor,
      adjustmentBasis: mode,
    }
  })
  return { bars: normalized, mode, warnings, factorAtReference: referenceFactor }
}
