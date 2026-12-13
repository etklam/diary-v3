import { assertSourceOperation, TAVILY_SEARCH_POLICY, type ResearchSourcePolicy } from './source-policy.js'
import { createSourceFetcher, type SourceFetcher } from './source-fetcher.js'

export type TavilySearchResult = {
  title: string
  url: string
  snippet: string
  score: number | null
  publishedDate: string | null
}

export type TavilySearchResponse = {
  status: 'READY' | 'SEARCH_NOT_CONFIGURED' | 'SEARCH_QUOTA_EXCEEDED' | 'SEARCH_BUDGET_NOT_CONFIGURED'
  query: string
  results: readonly TavilySearchResult[]
  retrievedAt: string
  usage: { calls: number; returnedResults: number; billedCredits: number | null }
}

export class TavilySearchError extends Error {
  constructor(
    readonly code:
      | 'SEARCH_PROVIDER_UNAVAILABLE'
      | 'SEARCH_INVALID_RESPONSE'
      | 'SEARCH_POLICY_BLOCKED'
      | 'SEARCH_BUDGET_UNAVAILABLE',
    message: string,
  ) {
    super(message)
    this.name = 'TavilySearchError'
  }
}

export type TavilySearchProvider = {
  search(query: string, signal?: AbortSignal): Promise<TavilySearchResponse>
}

/**
 * The API/worker supplies this reservation boundary from durable usage state.
 * The adapter deliberately refuses a configured key without it so a process
 * restart cannot reset the search allowance.
 */
export type TavilySearchBudget = {
  isConfigured?(): boolean | Promise<boolean>
  reserve(input: {
    provider: 'tavily'
    query: string
    maxCallsPerRun: number
    maxCreditsPerCall: number
    maxResults: number
  }): boolean | string | null | Promise<boolean | string | null>
  settle?(input: {
    provider: 'tavily'
    query: string
    success: boolean
    returnedResults: number
    billedCredits: number | null
    reservationId?: string
  }): void | Promise<void>
}

export function createTavilySearchProvider(
  options: {
    apiKey?: string | null
    fetcher?: SourceFetcher
    policy?: ResearchSourcePolicy
    now?: () => Date
    maxCalls?: number
    maxResults?: number
    timeoutMs?: number
    budget?: TavilySearchBudget
  } = {},
): TavilySearchProvider {
  const now = options.now ?? (() => new Date())
  const apiKey = options.apiKey?.trim() || null
  const fetcher = options.fetcher ?? createSourceFetcher()
  const maxCalls = Math.max(0, Math.min(10, Math.floor(options.maxCalls ?? 3)))
  const maxResults = Math.max(1, Math.min(10, Math.floor(options.maxResults ?? 5)))
  let calls = 0
  let returnedResults = 0
  let billedCredits = 0
  return {
    async search(rawQuery, signal) {
      const query = rawQuery.trim().slice(0, 500)
      if (!apiKey)
        return {
          status: 'SEARCH_NOT_CONFIGURED',
          query,
          results: [],
          retrievedAt: now().toISOString(),
          usage: { calls, returnedResults, billedCredits: null },
        }
      if (!options.budget)
        return {
          status: 'SEARCH_BUDGET_NOT_CONFIGURED',
          query,
          results: [],
          retrievedAt: now().toISOString(),
          usage: { calls, returnedResults, billedCredits: null },
        }
      if (options.budget.isConfigured) {
        let budgetConfigured: boolean
        try {
          budgetConfigured = await options.budget.isConfigured()
        } catch (error) {
          throw new TavilySearchError(
            'SEARCH_BUDGET_UNAVAILABLE',
            error instanceof Error ? error.message : 'Search budget is unavailable.',
          )
        }
        if (!budgetConfigured)
          return {
            status: 'SEARCH_BUDGET_NOT_CONFIGURED',
            query,
            results: [],
            retrievedAt: now().toISOString(),
            usage: { calls, returnedResults, billedCredits: null },
          }
      }
      if (!query) throw new TavilySearchError('SEARCH_INVALID_RESPONSE', 'Search query is required.')
      if (calls >= maxCalls)
        return {
          status: 'SEARCH_QUOTA_EXCEEDED',
          query,
          results: [],
          retrievedAt: now().toISOString(),
          usage: { calls, returnedResults, billedCredits },
        }
      const policy = options.policy ?? TAVILY_SEARCH_POLICY
      try {
        assertSourceOperation(policy, 'automated_fetch')
        assertSourceOperation(policy, 'evidence_storage')
      } catch (error) {
        throw new TavilySearchError(
          'SEARCH_POLICY_BLOCKED',
          error instanceof Error ? error.message : 'Search policy is not approved.',
        )
      }
      let reservation: boolean | string | null
      try {
        reservation = await options.budget.reserve({
          provider: 'tavily',
          query,
          maxCallsPerRun: maxCalls,
          maxCreditsPerCall: 1,
          maxResults,
        })
      } catch (error) {
        throw new TavilySearchError(
          'SEARCH_BUDGET_UNAVAILABLE',
          error instanceof Error ? error.message : 'Search budget is unavailable.',
        )
      }
      if (reservation === false || reservation === null)
        return {
          status: 'SEARCH_QUOTA_EXCEEDED',
          query,
          results: [],
          retrievedAt: now().toISOString(),
          usage: { calls, returnedResults, billedCredits },
        }
      const reservationId = typeof reservation === 'string' ? reservation : undefined
      calls += 1
      let success = false
      let requestResults = 0
      let requestCredits: number | null = null
      let result: TavilySearchResponse | null = null
      let requestError: unknown = null
      try {
        const { data, response } = await fetcher.json<{
          results?: Array<{
            title?: unknown
            url?: unknown
            content?: unknown
            score?: unknown
            published_date?: unknown
          }>
          usage?: { credits?: unknown }
        }>({
          url: 'https://api.tavily.com/search',
          method: 'POST',
          allowedBaseUrls: ['https://api.tavily.com'],
          timeoutMs: options.timeoutMs ?? 10_000,
          maxBytes: 512_000,
          signal,
          headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
          body: JSON.stringify({
            query,
            search_depth: 'basic',
            max_results: maxResults,
            auto_parameters: false,
            include_answer: false,
            include_raw_content: false,
            include_images: false,
            include_usage: true,
          }),
        })
        if (!Array.isArray(data.results))
          throw new TavilySearchError('SEARCH_INVALID_RESPONSE', 'Tavily response did not contain results.')
        const results = data.results.flatMap(item => {
          if (typeof item.title !== 'string' || typeof item.url !== 'string' || !/^https:\/\//u.test(item.url))
            return []
          const score = typeof item.score === 'number' && Number.isFinite(item.score) ? item.score : null
          return [
            {
              title: item.title.slice(0, 500),
              url: item.url,
              snippet: typeof item.content === 'string' ? item.content.slice(0, 2_000) : '',
              score,
              publishedDate: typeof item.published_date === 'string' ? item.published_date : null,
            },
          ]
        })
        returnedResults += results.length
        requestResults = results.length
        if (typeof data.usage?.credits === 'number' && Number.isFinite(data.usage.credits)) {
          requestCredits = data.usage.credits
          billedCredits += data.usage.credits
        }
        success = true
        result = {
          status: 'READY',
          query,
          results,
          retrievedAt: response.retrievedAt,
          usage: { calls, returnedResults, billedCredits },
        }
      } catch (error) {
        requestError =
          error instanceof TavilySearchError
            ? error
            : new TavilySearchError(
                'SEARCH_PROVIDER_UNAVAILABLE',
                error instanceof Error ? error.message : 'Tavily request failed.',
              )
      }
      let settlementError: unknown = null
      try {
        await options.budget.settle?.({
          provider: 'tavily',
          query,
          success,
          returnedResults: requestResults,
          billedCredits: requestCredits,
          ...(reservationId ? { reservationId } : {}),
        })
      } catch (error) {
        if (success) settlementError = error
      }
      if (requestError) throw requestError
      if (settlementError)
        throw new TavilySearchError(
          'SEARCH_BUDGET_UNAVAILABLE',
          settlementError instanceof Error ? settlementError.message : 'Search budget settlement failed.',
        )
      if (!result)
        throw new TavilySearchError('SEARCH_PROVIDER_UNAVAILABLE', 'Tavily request completed without a result.')
      return result
    },
  }
}
