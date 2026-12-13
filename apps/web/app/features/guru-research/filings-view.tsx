import type { Locale } from '../../destinations'
import { percent } from '../../guru-format'
import { Disclosure, DisclosureSummary } from '../../ui'
import type { FilingsData, ResearchCopy } from './types'

type FilingsViewProps = {
  copy: ResearchCopy
  locale: Locale
  data: FilingsData
}

/** The manager's SEC filing list with parser and coverage detail. */
export function FilingsView({ copy, locale, data }: FilingsViewProps) {
  return (
    <div className="guru-filing-list">
      {data.filings.length === 0 ? (
        <p className="guru-muted">{copy.noFilings}</p>
      ) : (
        data.filings.map(filing => (
          <article key={filing.accession}>
            <header>
              <div>
                <p className="guru-eyebrow">
                  {filing.periodEnd ?? '—'} · {filing.form}
                </p>
                <h2>{filing.accession}</h2>
              </div>
              <span className={`guru-quality is-${filing.status.toLowerCase()}`}>
                {copy.statusLabel(filing.status)}
              </span>
            </header>
            <dl>
              <div>
                <dt>{copy.filed}</dt>
                <dd>{filing.filedAt ? new Date(filing.filedAt).toLocaleDateString(locale) : filing.filingDate}</dd>
              </div>
              <div>
                <dt>{copy.coverage}</dt>
                <dd>{percent(filing.mappingCoveragePercent, locale)}</dd>
              </div>
              <div>
                <dt>{copy.parser}</dt>
                <dd>{filing.parserVersion ?? '—'}</dd>
              </div>
              <div>
                <dt>{copy.amendment}</dt>
                <dd>{filing.amendmentType ?? filing.amendmentNumber ?? '—'}</dd>
              </div>
            </dl>
            <a href={filing.sourceUrl} target="_blank" rel="noreferrer">
              {copy.source} ↗
            </a>
            {filing.effectiveOperations.length > 0 && (
              <p>{filing.effectiveOperations.map(item => `${item.operation} · ${item.parserVersion}`).join(' | ')}</p>
            )}
            {filing.documents.length > 0 && (
              <Disclosure>
                <DisclosureSummary>{copy.documents}</DisclosureSummary>
                <ul>
                  {filing.documents.map(document => (
                    <li key={document.basename}>
                      <a href={document.sourceUrl} target="_blank" rel="noreferrer">
                        {document.basename}
                      </a>
                      {document.description ? ` · ${document.description}` : ''}
                    </li>
                  ))}
                </ul>
              </Disclosure>
            )}
          </article>
        ))
      )}
    </div>
  )
}
