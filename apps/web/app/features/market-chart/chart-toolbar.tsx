import type { MarketInterval } from '@diary/contracts/market'
import { MIN_REPLAY_BARS } from '../../chart-replay'
import type { DrawingTool } from '../../chart-drawings'
import type { ChartCopy } from './copy'
import { INTERVALS, type ChartStyle, type IndicatorState, type OverlayLayerState } from './types'

type ChartToolbarProps = {
  copy: ChartCopy
  interval: MarketInterval
  onIntervalChange: (interval: MarketInterval) => void
  chartStyle: ChartStyle
  onChartStyleChange: (style: ChartStyle) => void
  indicators: IndicatorState
  onToggleIndicator: (key: keyof IndicatorState) => void
  overlayLayers: OverlayLayerState
  onToggleOverlay: (key: keyof OverlayLayerState) => void
  showOverlays: boolean
  barsLength: number
  drawingCount: number
  activeTool: DrawingTool
  onSelectDrawingTool: (tool: DrawingTool) => void
  onClearDrawings: () => void
  replayActive: boolean
  onToggleReplay: () => void
  drawingPrompt: string | null
  onCancelTool: () => void
}

/** Interval/style/indicator controls, decision overlays, drawing tools and replay toggle. */
export function ChartToolbar({
  copy,
  interval,
  onIntervalChange,
  chartStyle,
  onChartStyleChange,
  indicators,
  onToggleIndicator,
  overlayLayers,
  onToggleOverlay,
  showOverlays,
  barsLength,
  drawingCount,
  activeTool,
  onSelectDrawingTool,
  onClearDrawings,
  replayActive,
  onToggleReplay,
  drawingPrompt,
  onCancelTool,
}: ChartToolbarProps) {
  return (
    <>
      <div className="market-chart-controls">
        <div className="market-chart-group">
          <div className="market-chart-intervals" role="group" aria-label={copy.intervalGroup}>
            {INTERVALS.map(value => (
              <button
                key={value}
                type="button"
                aria-pressed={interval === value}
                onClick={() => onIntervalChange(value)}
              >
                {copy.intervals[value]}
              </button>
            ))}
          </div>
          <label className="market-chart-style">
            <span>{copy.styleLabel}</span>
            <select
              value={chartStyle}
              aria-label={copy.styleLabel}
              onChange={event => onChartStyleChange(event.target.value as ChartStyle)}
            >
              {(['candlestick', 'bar', 'line', 'area', 'heikin-ashi'] as const).map(value => (
                <option key={value} value={value}>
                  {copy.styles[value]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="market-chart-pills" role="group" aria-label={copy.indicatorsLabel}>
          {(['sma', 'ema', 'boll', 'volume', 'rsi', 'macd', 'atr'] as const).map(key => (
            <button
              key={key}
              type="button"
              className="market-chart-pill"
              aria-pressed={indicators[key]}
              onClick={() => onToggleIndicator(key)}
            >
              {copy.indicatorNames[key]}
            </button>
          ))}
        </div>
      </div>

      {showOverlays && (
        <div
          className="market-chart-overlays"
          role="group"
          aria-label={copy.overlaysLabel}
          data-testid="market-chart-overlays"
        >
          <span className="market-chart-overlays-label">{copy.overlaysLabel}</span>
          {(['trades', 'diaries', 'averageCost', 'tradePlans', 'priceAlerts'] as const).map(key => (
            <button
              key={key}
              type="button"
              className="market-chart-pill"
              aria-pressed={overlayLayers[key]}
              onClick={() => onToggleOverlay(key)}
            >
              {copy.overlayNames[key]}
            </button>
          ))}
        </div>
      )}

      {barsLength > 0 && (
        <div className="market-chart-tools" data-testid="market-chart-tools">
          <div
            className="market-chart-group"
            role="group"
            aria-label={copy.drawingToolsLabel}
            data-testid="market-chart-drawing-tools"
          >
            <button
              type="button"
              className="market-chart-pill"
              data-testid="draw-tool-horizontal"
              aria-pressed={activeTool === 'horizontal'}
              onClick={() => onSelectDrawingTool('horizontal')}
            >
              {copy.drawHorizontal}
            </button>
            <button
              type="button"
              className="market-chart-pill"
              data-testid="draw-tool-trendline"
              aria-pressed={activeTool === 'trendline'}
              onClick={() => onSelectDrawingTool('trendline')}
            >
              {copy.drawTrendline}
            </button>
            <button
              type="button"
              className="market-chart-pill"
              data-testid="draw-tool-ruler"
              aria-pressed={activeTool === 'ruler'}
              onClick={() => onSelectDrawingTool('ruler')}
            >
              {copy.drawRuler}
            </button>
            {drawingCount > 0 && (
              <button
                type="button"
                className="quiet-button button-compact"
                data-testid="draw-clear-all"
                onClick={onClearDrawings}
              >
                {copy.clearDrawings}
              </button>
            )}
          </div>
          <div className="market-chart-group">
            <button
              type="button"
              className="market-chart-pill"
              data-testid="market-chart-replay-toggle"
              aria-pressed={replayActive}
              disabled={interval !== '1d' || barsLength < MIN_REPLAY_BARS}
              onClick={onToggleReplay}
            >
              {copy.replayToggle}
            </button>
          </div>
        </div>
      )}

      {drawingPrompt && (
        <div className="market-chart-drawing-status" role="status" data-testid="market-chart-drawing-status">
          <span>{drawingPrompt}</span>
          <button type="button" className="quiet-button button-compact" onClick={onCancelTool}>
            {copy.cancelTool}
          </button>
        </div>
      )}
    </>
  )
}
