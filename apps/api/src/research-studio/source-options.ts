import type { ResearchInstrumentProfile } from '@diary/contracts'
import type { CompleteDailyResearchBar, MarketRead } from '../market-data/index.js'
import type { ResearchCalendarProvider } from './calendar-provider.js'
import type { OfficialResearchSourceInput } from './official-sources.js'
import type { SourceFetcher } from './source-fetcher.js'
import type { ResearchSourcePolicy } from './source-policy.js'
import type { TavilySearchProvider } from './tavily-search.js'

export type CompleteResearchMarket = {
  dailyResearchBars(
    symbol: string,
    range?: '1mo' | '3mo' | '6mo' | '1y' | '5y' | 'max',
    signal?: AbortSignal,
  ): Promise<MarketRead<readonly CompleteDailyResearchBar[]>>
}

export type ResearchSourceFactoryOptions = {
  market: CompleteResearchMarket
  /** Offline fixture reader used for synthetic runs; live market is never used for them. */
  syntheticMarket?: CompleteResearchMarket
  calendar?: ResearchCalendarProvider
  /** Offline fixture calendar; never substituted with weekday approximations. */
  syntheticCalendar?: ResearchCalendarProvider
  calendarFromDate?: string
  now?: () => Date
  policy?: ResearchSourcePolicy
  sourcePolicyForSymbol?: (symbol: string) => ResearchSourcePolicy
  range?: '1mo' | '3mo' | '6mo' | '1y' | '5y' | 'max'
  calendarPolicy?: ResearchSourcePolicy
  sourceFetcher?: SourceFetcher
  officialSources?: readonly OfficialResearchSourceInput[]
  search?: ResearchSearchConfiguration
}

export type ResearchSearchConfiguration = {
  provider: TavilySearchProvider
  policy: ResearchSourcePolicy
  query: (instrument: Pick<ResearchInstrumentProfile, 'symbol' | 'name' | 'exchange'>, asOf: Date) => string
}
