import type { Database } from '@diary/db'
import type { createMarketData } from '../market-data/index.js'
import type { ResearchEvidenceProvider, ResearchLatestCompletedSession } from './service.js'
import { createPostgresTavilySearchBudget } from './search-budget.js'
import { TAVILY_SEARCH_POLICY } from './source-policy.js'
import {
  createLatestCompletedUsEquitySessionResolver,
  createResearchEvidenceProvider,
  createTavilySearchProvider,
  createVerifiedUsEquityCalendarProvider,
  type OfficialResearchSourceInput,
} from './sources.js'

/**
 * Research Studio composition.
 *
 * Kept out of `app.ts` so the root only wires registrars. The latest completed
 * session is returned here because publishing also states article figures as of
 * that session.
 */
export function composeResearchStudio(input: {
  db: Database
  now: () => Date
  market: ReturnType<typeof createMarketData>
  tavilyApiKey?: string
  officialSources?: readonly OfficialResearchSourceInput[]
  evidenceProvider?: ResearchEvidenceProvider
  latestCompletedSession?: ResearchLatestCompletedSession
}): { evidenceProvider: ResearchEvidenceProvider; latestCompletedSession: ResearchLatestCompletedSession } {
  const calendar = createVerifiedUsEquityCalendarProvider()
  const searchBudget = createPostgresTavilySearchBudget(input.db)
  const evidenceProvider =
    input.evidenceProvider ??
    createResearchEvidenceProvider({
      market: input.market,
      calendar,
      now: input.now,
      officialSources: input.officialSources,
      search: {
        // A prepare makes one search call. Create its bounded adapter per call so
        // the adapter-local maxCallsPerRun counter cannot leak across runs.
        provider: {
          search(query, signal) {
            return createTavilySearchProvider({
              apiKey: input.tavilyApiKey,
              policy: TAVILY_SEARCH_POLICY,
              now: input.now,
              budget: searchBudget,
            }).search(query, signal)
          },
        },
        policy: TAVILY_SEARCH_POLICY,
        query: instrument => `${instrument.symbol} ${instrument.name} recent official events and news`,
      },
    })
  const latestCompletedSession = input.latestCompletedSession ?? createLatestCompletedUsEquitySessionResolver(calendar)
  return { evidenceProvider, latestCompletedSession }
}
