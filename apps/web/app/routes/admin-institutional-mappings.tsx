import { Fragment, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import {
  adminInstitutionalMappingListResponseSchema,
  type InstitutionalMappingRow,
} from '@diary/contracts/admin-institutional'
import { apiFailure, FailureNotice, type Failure } from '../api-error'
import { signInPath } from '../session'
import { api, LoadingBlock, useUi } from '../ui'
import './admin-institutional-mappings.css'
import { copy } from '../features/institutional-mappings/copy'
import { date, failureMessage, secFilingUrl } from '../features/institutional-mappings/helpers'
import { MappingDetails } from '../features/institutional-mappings/mapping-details'
import type { Filter } from '../features/institutional-mappings/types'

export default function AdminInstitutionalMappings() {
  const { locale } = useUi()
  const c = copy[locale]
  const [mobileView, setMobileView] = useState(false)
  const [rows, setRows] = useState<ReturnType<typeof adminInstitutionalMappingListResponseSchema.parse> | null>(null)
  const [filter, setFilter] = useState<Filter>('')
  const [search, setSearch] = useState('')
  const [submittedSearch, setSubmittedSearch] = useState('')
  const [offset, setOffset] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [failure, setFailure] = useState<Failure | null>(null)
  const [notice, setNotice] = useState('')
  const limit = 20
  // Copy is presentation-only: a locale change must not reload the mapping list.
  const copyRef = useRef(c)
  useEffect(() => {
    copyRef.current = c
  }, [c])

  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)')
    const update = () => setMobileView(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    setRows(null)
    setFailure(null)
    void api
      .GET('/api/admin/institutional/mappings', {
        params: { query: { status: filter || undefined, search: submittedSearch || undefined, limit, offset } },
        signal: controller.signal,
      })
      .then(result => {
        if (controller.signal.aborted) return
        const parsed = adminInstitutionalMappingListResponseSchema.safeParse(result.data)
        if (!result.response.ok || !parsed.success) {
          setFailure(apiFailure(result.error, copyRef.current.loadFailed))
          return
        }
        setRows(parsed.data)
        setFailure(null)
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailure({ message: copyRef.current.loadFailed, fields: [] })
      })
    return () => controller.abort()
  }, [attempt, filter, limit, offset, submittedSearch])

  function submitSearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setOffset(0)
    setSubmittedSearch(search.trim())
    setNotice('')
    setAttempt(value => value + 1)
  }

  function changeFilter(value: Filter) {
    setFilter(value)
    setOffset(0)
    setExpandedId(null)
    setNotice('')
  }

  const total = rows?.pagination.total ?? 0
  const pageCount = rows ? Math.max(1, Math.ceil(rows.pagination.total / rows.pagination.limit)) : 1
  const page = Math.floor(offset / limit) + 1
  const stateLabel = (value: string) =>
    value === 'MATCHED'
      ? c.resolved
      : value === 'AMBIGUOUS'
        ? c.ambiguousStatus
        : value === 'MANUAL_OVERRIDE'
          ? c.manualStatus
          : c.unresolvedStatus
  const formatPercent = (value: string) => `${value}%`
  const countLabel = locale === 'en' && total === 1 ? c.readout.replace('holdings', 'holding') : c.readout

  function rowCells(row: InstitutionalMappingRow) {
    const identifiers = [
      row.holding.cusip && `CUSIP ${row.holding.cusip}`,
      row.holding.figi && `FIGI ${row.holding.figi}`,
    ].filter(Boolean)
    const filingUrl = secFilingUrl(row.holding.accession)
    return (
      <>
        <th scope="row" className="admin-mapping-main-cell">
          <strong>{row.holding.issuer || '—'}</strong>
          <span>{row.holding.titleOfClass || '—'}</span>
        </th>
        <td className="admin-mapping-ids">
          {identifiers.length ? identifiers.map(value => <code key={value}>{value}</code>) : <span>—</span>}
        </td>
        <td className="admin-mapping-filing">
          <code>{row.holding.accession}</code>
          <time dateTime={row.holding.periodEnd ?? undefined}>{date(row.holding.periodEnd, locale)}</time>
          {filingUrl && (
            <a href={filingUrl} target="_blank" rel="noopener noreferrer">
              SEC filing
            </a>
          )}
        </td>
        <td>
          <span className={`admin-mapping-status status-${row.resolution.status.toLowerCase().replace('_', '-')}`}>
            {stateLabel(row.resolution.status)}
          </span>
          <span className="admin-mapping-reason">{row.resolution.reason}</span>
        </td>
        <td>
          {row.security ? (
            <>
              <strong>{row.security.issuer}</strong>
              <span>
                {row.security.identifiers.map(identifier => `${identifier.type} ${identifier.value}`).join(' · ')}
              </span>
            </>
          ) : (
            '—'
          )}
        </td>
      </>
    )
  }

  function renderDetails(row: InstitutionalMappingRow) {
    return (
      <MappingDetails
        key={`${row.holding.id}-${row.override?.id ?? 'none'}`}
        row={row}
        locale={locale}
        c={c}
        onSaved={() => {
          setNotice(c.saved)
          setAttempt(value => value + 1)
        }}
      />
    )
  }

  return (
    <section className="admin-mappings-page" data-testid="admin-institutional-mappings">
      <header className="admin-mappings-header">
        <div>
          <h1>{c.title}</h1>
          <p className="lede">{c.intro}</p>
        </div>
        <Link className="secondary" to="/admin/gurus">
          {c.back}
        </Link>
      </header>
      <FailureNotice
        failure={failure}
        id="admin-mappings-load-error"
        messageOverride={failureMessage(failure, c, c.loadFailed)}
      />
      {failure?.code === 'AUTH_UNAUTHORIZED' && (
        <Link to={signInPath('/admin/institutional/mappings')}>{c.unauthorized}</Link>
      )}
      {notice && (
        <p role="status" className="admin-mapping-success">
          {notice}
        </p>
      )}
      {rows?.filing && (
        <p className="admin-mapping-coverage" role="status">
          <strong>
            {c.filingCoverage}: {rows.filing.mappingCoverage ? formatPercent(rows.filing.mappingCoverage) : '—'}
          </strong>
          <span>
            {c.period} {date(rows.filing.periodEnd, locale)} · {c.accession} <code>{rows.filing.accession}</code>
            {rows.filing.parsedRowCount !== null ? ` · ${c.parsed} ${rows.filing.parsedRowCount}` : ''}
          </span>
        </p>
      )}
      <section className="admin-mapping-queue" aria-labelledby="admin-mapping-queue-heading">
        <div className="admin-mapping-queue-heading">
          <div>
            <h2 id="admin-mapping-queue-heading">{c.action}</h2>
            <p className="admin-mapping-count" role="status">
              {rows ? `${total} ${countLabel}` : c.loading}
            </p>
          </div>
          <form className="admin-mapping-filters" onSubmit={submitSearch}>
            <label>
              {c.search}
              <input type="search" maxLength={200} value={search} onChange={event => setSearch(event.target.value)} />
            </label>
            <label>
              {c.filter}
              <select value={filter} onChange={event => changeFilter(event.target.value as Filter)}>
                <option value="">{c.allOpen}</option>
                <option value="UNRESOLVED">{c.unresolved}</option>
                <option value="AMBIGUOUS">{c.ambiguous}</option>
                <option value="MANUAL_OVERRIDE">{c.manual}</option>
              </select>
            </label>
            <button type="submit" className="secondary">
              {c.searchAction}
            </button>
          </form>
        </div>
        {rows === null && !failure && <LoadingBlock label={c.loading} lines={5} />}
        {failure && rows === null && (
          <div className="admin-mapping-retry">
            <button type="button" className="secondary" onClick={() => setAttempt(value => value + 1)}>
              {c.retry}
            </button>
          </div>
        )}
        {rows && rows.data.length === 0 && (
          <p className="admin-mapping-empty">{submittedSearch ? c.noSearch : c.noRows}</p>
        )}
        {rows && rows.data.length > 0 && (
          <>
            <div className="admin-mapping-table-wrap">
              <table className="admin-mapping-table">
                <caption>{c.title}</caption>
                <thead>
                  <tr>
                    <th scope="col">{c.issuer}</th>
                    <th scope="col">{c.identifier}</th>
                    <th scope="col">{c.accession}</th>
                    <th scope="col">{c.state}</th>
                    <th scope="col">{c.security}</th>
                    <th scope="col">
                      <span className="sr-only">{c.action}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.data.map(row => (
                    <Fragment key={row.holding.id}>
                      <tr data-testid="admin-mapping-row">
                        {rowCells(row)}
                        <td>
                          <button
                            type="button"
                            className="secondary"
                            aria-expanded={expandedId === row.holding.id}
                            aria-controls={`mapping-detail-${row.holding.id}`}
                            onClick={() =>
                              setExpandedId(current => (current === row.holding.id ? null : row.holding.id))
                            }
                          >
                            {expandedId === row.holding.id ? c.close : c.open}
                          </button>
                        </td>
                      </tr>
                      {expandedId === row.holding.id && !mobileView && (
                        <tr className="admin-mapping-detail-row">
                          <td colSpan={6} id={`mapping-detail-${row.holding.id}`}>
                            {renderDetails(row)}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="admin-mapping-mobile-list">
              {rows.data.map(row => (
                <article
                  className="admin-mapping-mobile-row"
                  key={row.holding.id}
                  data-testid="admin-mapping-mobile-row"
                >
                  <header>
                    <div className="admin-mapping-main-cell">
                      <strong>{row.holding.issuer || '—'}</strong>
                      <span>{row.holding.titleOfClass || '—'}</span>
                    </div>
                    <span
                      className={`admin-mapping-status status-${row.resolution.status.toLowerCase().replace('_', '-')}`}
                    >
                      {stateLabel(row.resolution.status)}
                    </span>
                  </header>
                  <dl>
                    <div>
                      <dt>{c.identifier}</dt>
                      <dd>
                        {row.holding.cusip ? <code>CUSIP {row.holding.cusip}</code> : '—'}
                        {row.holding.figi ? <code>FIGI {row.holding.figi}</code> : null}
                      </dd>
                    </div>
                    <div>
                      <dt>{c.accession}</dt>
                      <dd>
                        <code>{row.holding.accession}</code>
                        <span>{date(row.holding.periodEnd, locale)}</span>
                        {secFilingUrl(row.holding.accession) && (
                          <a href={secFilingUrl(row.holding.accession)!} target="_blank" rel="noopener noreferrer">
                            SEC filing
                          </a>
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt>{c.security}</dt>
                      <dd>{row.security?.issuer ?? '—'}</dd>
                    </div>
                    <div>
                      <dt>{c.state}</dt>
                      <dd>{row.resolution.reason}</dd>
                    </div>
                  </dl>
                  <button
                    type="button"
                    className="secondary"
                    aria-expanded={expandedId === row.holding.id}
                    aria-controls={`mapping-mobile-detail-${row.holding.id}`}
                    onClick={() => setExpandedId(current => (current === row.holding.id ? null : row.holding.id))}
                  >
                    {expandedId === row.holding.id ? c.close : c.open}
                  </button>
                  {expandedId === row.holding.id && mobileView && (
                    <div id={`mapping-mobile-detail-${row.holding.id}`}>{renderDetails(row)}</div>
                  )}
                </article>
              ))}
            </div>
            {pageCount > 1 && (
              <nav className="admin-mapping-pagination" aria-label={c.action}>
                <button
                  type="button"
                  className="secondary"
                  disabled={page <= 1}
                  onClick={() => {
                    setOffset(value => Math.max(0, value - limit))
                    setExpandedId(null)
                  }}
                >
                  {c.previous}
                </button>
                <span>
                  {c.page} {page} / {pageCount}
                </span>
                <button
                  type="button"
                  className="secondary"
                  disabled={page >= pageCount}
                  onClick={() => {
                    setOffset(value => value + limit)
                    setExpandedId(null)
                  }}
                >
                  {c.next}
                </button>
              </nav>
            )}
          </>
        )}
      </section>
    </section>
  )
}
