import { Link } from 'react-router'
import type { GuruCopy } from '../../routes/gurus-copy'
import type { Locale } from '../../destinations'
import { formatSignedPercent, percent } from '../../guru-format'
import type { ActivityData, ResearchCopy } from './types'

type ActivityViewProps = {
  search: string
  setSearch: (value: string) => void
  guruFilter: string
  setGuruFilter: (value: string) => void
  sector: string
  setSector: (value: string) => void
  period: string
  choosePeriod: (value: string) => void
  action: string
  setAction: (value: string) => void
  minWeight: string
  setMinWeight: (value: string) => void
  minChangePercent: string
  setMinChangePercent: (value: string) => void
  refreshing: boolean
  activityData: ActivityData
  locale: Locale
  c: GuruCopy
  copy: ResearchCopy
}

/** The cross-manager activity feed and its filters. */
export function ActivityView({
  search,
  setSearch,
  guruFilter,
  setGuruFilter,
  sector,
  setSector,
  period,
  choosePeriod,
  action,
  setAction,
  minWeight,
  setMinWeight,
  minChangePercent,
  setMinChangePercent,
  refreshing,
  activityData,
  locale,
  c,
  copy,
}: ActivityViewProps) {
  return (
    <section className="guru-research-page" data-testid="guru-activity">
      <header className="guru-research-heading">
        <p className="guru-eyebrow">{c.source}</p>
        <h1>{copy.activity}</h1>
        <p>{copy.disclosed}</p>
      </header>
      <form className="guru-research-filters" onSubmit={event => event.preventDefault()}>
        <label>
          {copy.symbol}
          <input value={search} onChange={event => setSearch(event.currentTarget.value)} placeholder="MSFT" />
        </label>
        <label>
          {copy.guru}
          <input
            value={guruFilter}
            onChange={event => setGuruFilter(event.currentTarget.value)}
            placeholder="warren-buffett"
          />
        </label>
        <label>
          {copy.sector}
          <input value={sector} onChange={event => setSector(event.currentTarget.value)} />
        </label>
        <label>
          {copy.periodEnd}
          <input type="date" value={period} onChange={event => choosePeriod(event.currentTarget.value)} />
        </label>
        <label>
          {copy.actionFilter}
          <select value={action} onChange={event => setAction(event.currentTarget.value)}>
            <option value="">{copy.all}</option>
            {['NEW', 'STRONG_ADD', 'ADD', 'REDUCE', 'STRONG_REDUCE', 'EXIT'].map(item => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label>
          {copy.minimumWeight}
          <input inputMode="decimal" value={minWeight} onChange={event => setMinWeight(event.currentTarget.value)} />
        </label>
        <label>
          {copy.minimumChange}
          <input
            inputMode="decimal"
            value={minChangePercent}
            onChange={event => setMinChangePercent(event.currentTarget.value)}
          />
        </label>
      </form>
      {refreshing && (
        <p className="guru-muted" role="status">
          {copy.loading}
        </p>
      )}
      {activityData.items.length === 0 ? (
        <p className="guru-muted">{copy.empty}</p>
      ) : (
        <div className="guru-activity-list">
          {activityData.items.map((row, index) => (
            <article key={`${row.guru.slug}:${row.periodEnd}:${row.ticker}:${row.action}:${index}`}>
              <div>
                <strong>
                  <Link to={`/gurus/${encodeURIComponent(row.guru.slug)}`}>{row.guru.name}</Link>
                </strong>
                <span>{row.periodEnd}</span>
              </div>
              <strong>
                {row.ticker ? <Link to={`/stocks/${encodeURIComponent(row.ticker)}`}>{row.ticker}</Link> : row.company}
              </strong>
              <span>{row.company}</span>
              <span className={`guru-action-pill is-${row.action.toLowerCase()}`}>{row.action.replace('_', ' ')}</span>
              <span>
                {copy.weight}: {percent(row.currentWeightPercent ?? row.previousWeightPercent, locale)}
              </span>
              <span>
                {copy.sharesChange}: {formatSignedPercent(row.quantityChangePercent, locale)}
              </span>
              {row.source.map(source => (
                <a key={source.accession} href={source.sourceUrl} target="_blank" rel="noreferrer">
                  {source.accession}
                </a>
              ))}
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
