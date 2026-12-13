import { Link } from 'react-router'
import type { Locale } from '../../destinations'
import { formatExactDecimal, formatSignedDecimal, formatSignedPercent, percent } from '../../guru-format'
import type { ChangesData, ResearchCopy } from './types'

type ChangesViewProps = {
  copy: ResearchCopy
  locale: Locale
  data: ChangesData
}

/** Quarter-over-quarter holdings changes grouped by move type. */
export function ChangesView({ copy, locale, data }: ChangesViewProps) {
  const changeGroups = [
    [copy.newPositions, data.newPositions],
    [copy.increased, data.increasedPositions],
    [copy.reduced, data.reducedPositions],
    [copy.exited, data.exitedPositions],
    [copy.largestWeight, data.largestWeightChanges],
    [copy.largestRank, data.largestRankChanges],
  ] as const
  return (
    <div className="guru-change-groups">
      {changeGroups.map(([title, rows]) => (
        <section className="guru-panel" key={title}>
          <h2>{title}</h2>
          {rows.length === 0 ? (
            <p className="guru-muted">{copy.noMoves}</p>
          ) : (
            <div className="guru-change-list">
              {rows.map(row => (
                <article key={`${title}:${row.positionKey}`}>
                  <div>
                    <strong>
                      {row.ticker ? (
                        <Link to={`/stocks/${encodeURIComponent(row.ticker)}`}>{row.ticker}</Link>
                      ) : (
                        row.company
                      )}
                    </strong>
                    <span>{row.company}</span>
                  </div>
                  <span className={`guru-action-pill is-${row.action.toLowerCase()}`}>
                    {row.action.replace('_', ' ')}
                  </span>
                  <div>
                    <small>{copy.previous}</small>
                    <strong>{formatExactDecimal(row.previousQuantity, locale)}</strong>
                    <small>{copy.current}</small>
                    <strong>{formatExactDecimal(row.quantity, locale)}</strong>
                  </div>
                  <div>
                    <small>{copy.sharesChange}</small>
                    <strong>
                      {formatSignedDecimal(row.quantityChange, locale)} (
                      {formatSignedPercent(row.quantityChangePercent, locale)})
                    </strong>
                  </div>
                  <div>
                    <small>{copy.previousWeight}</small>
                    <strong>{percent(row.previousWeightPercent, locale)}</strong>
                    <small>{copy.currentWeight}</small>
                    <strong>{percent(row.weightPercent, locale)}</strong>
                  </div>
                  <div>
                    <small>{copy.previousRank}</small>
                    <strong>{row.previousRank ?? '—'}</strong>
                    <small>{copy.currentRank}</small>
                    <strong>{row.rank ?? '—'}</strong>
                  </div>
                  {row.sources.map(source => (
                    <a key={source.accession} href={source.sourceUrl} target="_blank" rel="noreferrer">
                      {source.accession}
                    </a>
                  ))}
                </article>
              ))}
            </div>
          )}
        </section>
      ))}
    </div>
  )
}
