import { Link } from 'react-router'
import type { Locale } from '../../destinations'
import { compactUsd, formatExactDecimal, formatSignedDecimal, formatSignedPercent, percent } from '../../guru-format'
import { PositionHistory } from './position-history'
import type { Holding, ResearchCopy } from './types'

export function HoldingTable({
  slug,
  rows,
  locale,
  c,
}: {
  slug: string
  rows: Holding[]
  locale: Locale
  c: ResearchCopy
}) {
  const labels = [
    c.ticker,
    c.company,
    c.sector,
    c.type,
    c.putCall,
    c.action,
    c.shares,
    c.reported,
    c.weight,
    c.qoqSharesChange,
    c.qoqWeightChange,
    c.rankLabel,
    c.previousRank,
    c.details,
  ]
  return (
    <>
      <div className="guru-research-table-scroll">
        <table className="guru-research-table">
          <thead>
            <tr>
              {labels.map(label => (
                <th key={label} scope="col">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <tr key={row.positionKey}>
                <td>{row.ticker ? <Link to={`/stocks/${encodeURIComponent(row.ticker)}`}>{row.ticker}</Link> : '—'}</td>
                <td>{row.company}</td>
                <td>{row.sector ?? '—'}</td>
                <td>{row.securityType ?? row.quantityType}</td>
                <td>{row.putCall ?? '—'}</td>
                <td>
                  <span className={`guru-action-pill is-${row.action.toLowerCase()}`}>
                    {row.action.replace('_', ' ')}
                  </span>
                </td>
                <td>{formatExactDecimal(row.quantity, locale)}</td>
                <td>{compactUsd(row.reportedValueUsd, locale)}</td>
                <td>{percent(row.weightPercent, locale)}</td>
                <td>
                  {formatSignedDecimal(row.quantityChange, locale)} (
                  {formatSignedPercent(row.quantityChangePercent, locale)})
                </td>
                <td>{formatSignedPercent(row.weightChangePercentagePoints, locale)}</td>
                <td>{row.rank ?? '—'}</td>
                <td>{row.previousRank ?? '—'}</td>
                <td>
                  <PositionHistory slug={slug} holding={row} locale={locale} copy={c} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="guru-research-cards">
        {rows.map(row => (
          <article className="guru-research-card" key={row.positionKey}>
            <header>
              <div>
                <strong>
                  {row.ticker ? (
                    <Link to={`/stocks/${encodeURIComponent(row.ticker)}`}>{row.ticker}</Link>
                  ) : (
                    row.company
                  )}
                </strong>
                <span>{row.ticker ? row.company : row.quantityType}</span>
              </div>
              <span className={`guru-action-pill is-${row.action.toLowerCase()}`}>{row.action.replace('_', ' ')}</span>
            </header>
            <dl>
              <div>
                <dt>{c.type}</dt>
                <dd>{row.securityType ?? row.quantityType}</dd>
              </div>
              <div>
                <dt>{c.putCall}</dt>
                <dd>{row.putCall ?? '—'}</dd>
              </div>
              <div>
                <dt>{c.shares}</dt>
                <dd>{formatExactDecimal(row.quantity, locale)}</dd>
              </div>
              <div>
                <dt>{c.qoqSharesChange}</dt>
                <dd>
                  {formatSignedDecimal(row.quantityChange, locale)} (
                  {formatSignedPercent(row.quantityChangePercent, locale)})
                </dd>
              </div>
              <div>
                <dt>{c.weight}</dt>
                <dd>{percent(row.weightPercent, locale)}</dd>
              </div>
              <div>
                <dt>{c.qoqWeightChange}</dt>
                <dd>{formatSignedPercent(row.weightChangePercentagePoints, locale)}</dd>
              </div>
              <div>
                <dt>{c.reported}</dt>
                <dd>{compactUsd(row.reportedValueUsd, locale)}</dd>
              </div>
              <div>
                <dt>{c.rankLabel}</dt>
                <dd>{row.rank ?? '—'}</dd>
              </div>
              <div>
                <dt>{c.previousRank}</dt>
                <dd>{row.previousRank ?? '—'}</dd>
              </div>
              <div>
                <dt>{c.sector}</dt>
                <dd>{row.sector ?? '—'}</dd>
              </div>
            </dl>
            <PositionHistory slug={slug} holding={row} locale={locale} copy={c} />
          </article>
        ))}
      </div>
    </>
  )
}
