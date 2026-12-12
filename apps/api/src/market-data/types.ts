/**
 * Provider boundary types for the market-data layer.
 *
 * Kept in a leaf module so `yahoo.ts` and `fixture.ts` can implement the
 * upstream contract without importing `index.ts`, which imports them back.
 */

export type YahooUpstream = {
  summary?(symbol: string, signal: AbortSignal): Promise<unknown>
  quote(symbol: string, signal: AbortSignal): Promise<unknown>
  chart(
    symbol: string,
    options: {
      period1: Date
      period2: Date
      interval: '1d' | '1wk' | '5m' | '1mo'
      return: 'array'
      includePrePost?: boolean
    },
    signal: AbortSignal,
  ): Promise<unknown>
}
