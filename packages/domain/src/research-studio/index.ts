/**
 * Stable entry point for the Research Studio calculator. Implementation is
 * split by concern under ./research-studio/; this barrel preserves the public
 * `@diary/domain/research-studio` surface.
 */
export * from './method-bundle.js'
export * from './types.js'
export { validateResearchInput } from './validation.js'
export { normalizeResearchBars } from './normalization.js'
export { calculateDirectionScore } from './scoring.js'
export {
  calculateEmaSeries,
  calculateRelativeStrength,
  calculateResearchMetrics,
  calculateRmaSeries,
  calculateRsi14,
  calculateSmaSeries,
  findConfirmedPivots,
  findGaps,
} from './metrics.js'
export { calculateRewardRisk, deriveStructuralLevels, deriveTradePlanCandidates } from './trade-plan.js'
