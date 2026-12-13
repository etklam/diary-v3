import { formatAmount, formatCount, formatDay } from '../../market-display'
import type { Locale } from '../../locale-copy'
import type { ChartCopy } from './copy'

type ReadoutBar = {
  timestamp: number
  open: number
  high: number
  low: number
  close: number
  volume?: number | null
}

type ChartReadoutProps = {
  copy: ChartCopy
  locale: Locale
  displayedBar: ReadoutBar
  displayedRsi: { value: number } | undefined
  displayedMacd: { macd: number } | undefined
}

/** The OHLCV values for whichever bar the crosshair or keyboard focus selected. */
export function ChartReadout({ copy, locale, displayedBar, displayedRsi, displayedMacd }: ChartReadoutProps) {
  return (
    <div className="market-chart-readout" data-testid="market-chart-readout">
      <span className="market-chart-readout-item">
        <span>{copy.readoutDate}</span>
        <span>{formatDay(new Date(displayedBar.timestamp * 1000).toISOString())}</span>
      </span>
      <span className="market-chart-readout-item">
        <span>{copy.readoutOpen}</span>
        <span>{formatAmount(locale, displayedBar.open)}</span>
      </span>
      <span className="market-chart-readout-item">
        <span>{copy.readoutHigh}</span>
        <span>{formatAmount(locale, displayedBar.high)}</span>
      </span>
      <span className="market-chart-readout-item">
        <span>{copy.readoutLow}</span>
        <span>{formatAmount(locale, displayedBar.low)}</span>
      </span>
      <span className="market-chart-readout-item">
        <span>{copy.readoutClose}</span>
        <span>{formatAmount(locale, displayedBar.close)}</span>
      </span>
      <span className="market-chart-readout-item">
        <span>{copy.readoutVolume}</span>
        <span>{displayedBar.volume !== null ? formatCount(locale, displayedBar.volume) : '—'}</span>
      </span>
      {displayedRsi && (
        <span className="market-chart-readout-item">
          <span>RSI</span>
          <span>{formatAmount(locale, displayedRsi.value)}</span>
        </span>
      )}
      {displayedMacd && (
        <span className="market-chart-readout-item">
          <span>MACD</span>
          <span>{formatAmount(locale, displayedMacd.macd)}</span>
        </span>
      )}
    </div>
  )
}
