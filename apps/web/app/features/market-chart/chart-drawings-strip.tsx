import { computeRulerMetrics, type ChartDrawing } from '../../chart-drawings'
import { formatAmount, formatDay, marketClass } from '../../market-display'
import type { Locale } from '../../locale-copy'
import type { RulerMetrics } from '../../chart-drawings'
import type { ChartCopy } from './copy'

type ChartDrawingsStripProps = {
  copy: ChartCopy
  locale: Locale
  drawings: readonly ChartDrawing[]
  barIndexByTime: ReadonlyMap<number, number>
  formatRulerLabel: (metrics: RulerMetrics) => string
  onRemove: (id: string) => void
}

/** A textual list of the drawings currently visible for the replay cursor. */
export function ChartDrawingsStrip({
  copy,
  locale,
  drawings,
  barIndexByTime,
  formatRulerLabel,
  onRemove,
}: ChartDrawingsStripProps) {
  return (
    <div
      className="market-chart-drawings-strip"
      role="region"
      aria-label={copy.drawingsListLabel}
      data-testid="market-chart-drawings-list"
    >
      <strong>{copy.drawingsListLabel}</strong>
      <ul>
        {drawings.map(drawing => {
          if (drawing.kind === 'horizontal') {
            return (
              <li key={drawing.id} data-testid="market-chart-drawing-item">
                <span>
                  <span>{copy.drawHorizontal}</span>{' '}
                  <span className="market-chart-drawing-figure">{formatAmount(locale, drawing.price)}</span>
                </span>
                <button
                  type="button"
                  className="quiet-button button-compact market-chart-drawings-remove"
                  aria-label={`${copy.removeDrawing} ${copy.drawHorizontal} ${formatAmount(locale, drawing.price)}`}
                  onClick={() => onRemove(drawing.id)}
                >
                  {copy.removeDrawing}
                </button>
              </li>
            )
          }
          if (drawing.kind === 'trendline') {
            const startDay = formatDay(new Date(drawing.start.time * 1000).toISOString())
            const endDay = formatDay(new Date(drawing.end.time * 1000).toISOString())
            return (
              <li key={drawing.id} data-testid="market-chart-drawing-item">
                <span>
                  <span>{copy.drawTrendline}</span>{' '}
                  <span className="market-chart-drawing-figure">
                    {startDay} {formatAmount(locale, drawing.start.price)} → {endDay}{' '}
                    {formatAmount(locale, drawing.end.price)}
                  </span>
                </span>
                <button
                  type="button"
                  className="quiet-button button-compact market-chart-drawings-remove"
                  aria-label={`${copy.removeDrawing} ${copy.drawTrendline} ${startDay}`}
                  onClick={() => onRemove(drawing.id)}
                >
                  {copy.removeDrawing}
                </button>
              </li>
            )
          }
          const metrics = computeRulerMetrics(drawing.start, drawing.end, barIndexByTime)
          return (
            <li key={drawing.id} data-testid="market-chart-drawing-item">
              <span>
                <span>{copy.drawRuler}</span>{' '}
                <span className={`market-chart-drawing-figure ${marketClass(metrics.priceDelta)}`}>
                  {formatRulerLabel(metrics)}
                </span>
              </span>
              <button
                type="button"
                className="quiet-button button-compact market-chart-drawings-remove"
                aria-label={`${copy.removeDrawing} ${copy.drawRuler}`}
                onClick={() => onRemove(drawing.id)}
              >
                {copy.removeDrawing}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
