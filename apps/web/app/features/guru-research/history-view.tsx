import { Link } from 'react-router'
import type { Locale } from '../../destinations'
import { compactUsd, formatExactDecimal, percent } from '../../guru-format'
import type { HistoryData, ResearchCopy } from './types'

type HistoryViewProps = {
  copy: ResearchCopy
  locale: Locale
  slug: string
  data: HistoryData
}

/** Reported-value, concentration and coverage history per quarter. */
export function HistoryView({ copy, locale, slug, data }: HistoryViewProps) {
  return (
    <>
      {!data.periods.length ? (
        <p className="guru-muted">{copy.noPeriods}</p>
      ) : (
        <div className="guru-research-table-scroll">
          <table className="guru-research-table guru-history-table">
            <thead>
              <tr>
                <th>{copy.period}</th>
                <th>{copy.status}</th>
                <th>{copy.reportedValue}</th>
                <th>{copy.positions}</th>
                <th>{copy.topFive}</th>
                <th>{copy.topTen}</th>
                <th>{copy.hhi}</th>
                <th>{copy.turnover}</th>
                <th>{copy.coverage}</th>
                <th>{copy.sectorAllocation}</th>
                <th>{copy.source}</th>
              </tr>
            </thead>
            <tbody>
              {data.periods.map(row => (
                <tr key={row.periodEnd}>
                  <th scope="row">
                    <Link to={`/gurus/${slug}/portfolio?period=${row.periodEnd}`}>{row.periodEnd}</Link>
                  </th>
                  <td>{copy.statusLabel(row.status)}</td>
                  <td>{compactUsd(row.reportedValueUsd, locale)}</td>
                  <td>{row.holdingCount ?? '—'}</td>
                  <td>{percent(row.topFiveConcentrationPercent, locale)}</td>
                  <td>{percent(row.topTenConcentrationPercent, locale)}</td>
                  <td>{formatExactDecimal(row.hhi, locale)}</td>
                  <td>{percent(row.turnoverPercent, locale)}</td>
                  <td>{percent(row.mappingCoveragePercent, locale)}</td>
                  <td>
                    {row.sectorAllocation
                      .map(item => `${item.name} ${percent(item.weightPercent, locale)}`)
                      .join(' · ') || '—'}
                  </td>
                  <td>
                    {row.sourceUrl ? (
                      <a href={row.sourceUrl} target="_blank" rel="noreferrer">
                        {row.accession}
                      </a>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="guru-history-cards">
        {data.periods.map(row => (
          <article key={row.periodEnd}>
            <header>
              <Link to={`/gurus/${slug}/portfolio?period=${row.periodEnd}`}>{row.periodEnd}</Link>
              <span>{copy.statusLabel(row.status)}</span>
            </header>
            <dl>
              <div>
                <dt>{copy.reportedValue}</dt>
                <dd>{compactUsd(row.reportedValueUsd, locale)}</dd>
              </div>
              <div>
                <dt>{copy.positions}</dt>
                <dd>{row.holdingCount ?? '—'}</dd>
              </div>
              <div>
                <dt>{copy.topFive}</dt>
                <dd>{percent(row.topFiveConcentrationPercent, locale)}</dd>
              </div>
              <div>
                <dt>{copy.topTen}</dt>
                <dd>{percent(row.topTenConcentrationPercent, locale)}</dd>
              </div>
              <div>
                <dt>{copy.turnover}</dt>
                <dd>{percent(row.turnoverPercent, locale)}</dd>
              </div>
              <div>
                <dt>{copy.coverage}</dt>
                <dd>{percent(row.mappingCoveragePercent, locale)}</dd>
              </div>
            </dl>
            {row.sourceUrl && (
              <a href={row.sourceUrl} target="_blank" rel="noreferrer">
                {row.accession}
              </a>
            )}
          </article>
        ))}
      </div>
    </>
  )
}
