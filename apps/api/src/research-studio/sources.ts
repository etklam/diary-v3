/**
 * Public source-provider surface.
 *
 * Providers live in focused modules (calendar, official sources, Yahoo
 * evidence, Tavily discovery); this barrel preserves the original import
 * paths used by composition, routes, the worker and tests.
 */
export type { ResearchCalendarProvider, ResearchCalendarSnapshot } from './calendar-provider.js'
export {
  createLatestCompletedUsEquitySessionResolver,
  createVerifiedUsEquityCalendarProvider,
} from './calendar-provider.js'
export type {
  OfficialResearchMetadata,
  OfficialResearchSourceInput,
  OfficialResearchSourceRole,
} from './official-sources.js'
export { collectOfficialResearchSources } from './official-sources.js'
export type {
  CompleteResearchMarket,
  ResearchSearchConfiguration,
  ResearchSourceFactoryOptions,
} from './source-options.js'
export { ResearchSourceError } from './source-helpers.js'
export type {
  TavilySearchBudget,
  TavilySearchProvider,
  TavilySearchResponse,
  TavilySearchResult,
} from './tavily-search.js'
export { createTavilySearchProvider } from './tavily-search.js'
export { createResearchEvidenceProvider, createYahooResearchEvidenceProvider } from './yahoo-evidence.js'
