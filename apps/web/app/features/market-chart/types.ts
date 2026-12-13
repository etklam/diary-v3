import type { CompanyHubDiary, CompanyHubTrade } from '@diary/contracts/company-hub'
import type { MarketInterval } from '@diary/contracts/market'

export type ChartStyle = 'candlestick' | 'bar' | 'line' | 'area' | 'heikin-ashi'

export type IndicatorState = {
  sma: boolean
  ema: boolean
  boll: boolean
  volume: boolean
  rsi: boolean
  macd: boolean
  atr: boolean
}

export type OverlayLayerState = {
  trades: boolean
  diaries: boolean
  averageCost: boolean
  tradePlans: boolean
  priceAlerts: boolean
}

export const DEFAULT_INDICATORS: IndicatorState = {
  sma: false,
  ema: false,
  boll: false,
  volume: true,
  rsi: false,
  macd: false,
  atr: false,
}

export const DEFAULT_OVERLAYS: OverlayLayerState = {
  trades: true,
  diaries: true,
  averageCost: true,
  tradePlans: true,
  priceAlerts: true,
}

export const INTERVALS: readonly MarketInterval[] = ['1d', '1wk', '1mo']

export type AlignedDecisions = {
  trades: CompanyHubTrade[]
  diaries: CompanyHubDiary[]
}
