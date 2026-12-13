import type {
  guruActivityResponseSchema,
  guruChangesResponseSchema,
  guruFilingsResponseSchema,
  guruHistoryResponseSchema,
  guruPortfolioResponseSchema,
} from '@diary/contracts'
import type { guruResearchCopy } from '../../guru-research-copy'

export type PortfolioData = ReturnType<typeof guruPortfolioResponseSchema.parse>['data']
export type ChangesData = ReturnType<typeof guruChangesResponseSchema.parse>['data']
export type HistoryData = ReturnType<typeof guruHistoryResponseSchema.parse>['data']
export type FilingsData = ReturnType<typeof guruFilingsResponseSchema.parse>['data']
export type ActivityData = ReturnType<typeof guruActivityResponseSchema.parse>['data']
export type Holding = PortfolioData['holdings'][number]
export type ResearchCopy = ReturnType<typeof guruResearchCopy>
