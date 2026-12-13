import { useState } from 'react'
import {
  adminInstitutionalMappingOverrideRequestSchema,
  adminInstitutionalMappingOverrideResponseSchema,
  adminInstitutionalSecurityCreateRequestSchema,
  adminInstitutionalSecurityCreateResponseSchema,
  adminInstitutionalSecurityListResponseSchema,
  type InstitutionalMappingRow,
  type InstitutionalSecurity,
} from '@diary/contracts/admin-institutional'
import { apiFailure, FailureNotice, type Failure } from '../../api-error'
import { api } from '../../api-client'
import type { Locale } from '../../locale-copy'
import type { Copy } from './copy'
import { dateTime, failureMessage, SourceLink } from './helpers'
import { SecurityIdentityEvents } from './security-identity-events'
import type { SecurityChoice } from './types'

export function MappingDetails({
  row,
  locale,
  c,
  onSaved,
}: {
  row: InstitutionalMappingRow
  locale: Locale
  c: Copy
  onSaved: () => void
}) {
  const [securityQuery, setSecurityQuery] = useState('')
  const [securityRows, setSecurityRows] = useState<InstitutionalSecurity[]>([])
  const [securitySearched, setSecuritySearched] = useState(false)
  const [securitySearchPending, setSecuritySearchPending] = useState(false)
  const [securityFailure, setSecurityFailure] = useState<Failure | null>(null)
  const [selectedSecurity, setSelectedSecurity] = useState<SecurityChoice | null>(row.security)
  const [createOpen, setCreateOpen] = useState(false)
  const [createFailure, setCreateFailure] = useState<Failure | null>(null)
  const [createPending, setCreatePending] = useState(false)
  const [createNotice, setCreateNotice] = useState('')
  const [issuer, setIssuer] = useState(row.holding.issuer)
  const [titleOfClass, setTitleOfClass] = useState(row.holding.titleOfClass || 'Common Stock')
  const [exchange, setExchange] = useState('')
  const [securityType, setSecurityType] = useState('Common Stock')
  const [sector, setSector] = useState('')
  const [industry, setIndustry] = useState('')
  const [cusip, setCusip] = useState(row.holding.cusip ?? '')
  const [figi, setFigi] = useState(row.holding.figi ?? '')
  const [ticker, setTicker] = useState('')
  const [identifierFrom, setIdentifierFrom] = useState(row.holding.periodEnd ?? '')
  const [identifierTo, setIdentifierTo] = useState('')
  const [sourceUrl, setSourceUrl] = useState('')
  const [sourceConfirmed, setSourceConfirmed] = useState(false)
  const [reason, setReason] = useState('')
  const [evidenceUrl, setEvidenceUrl] = useState('')
  const [overrideConfirmed, setOverrideConfirmed] = useState(false)
  const [overridePending, setOverridePending] = useState(false)
  const [overrideFailure, setOverrideFailure] = useState<Failure | null>(null)
  const [overrideNotice, setOverrideNotice] = useState('')

  async function searchSecurities(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (securitySearchPending) return
    setSecuritySearchPending(true)
    setSecurityFailure(null)
    setSecurityRows([])
    setSecuritySearched(false)
    try {
      const result = await api.GET('/api/admin/institutional/securities', {
        params: { query: { q: securityQuery.trim(), limit: 20, offset: 0 } },
      })
      const parsed = adminInstitutionalSecurityListResponseSchema.safeParse(result.data)
      if (!result.response.ok || !parsed.success) {
        setSecurityFailure(apiFailure(result.error, c.searchFailed))
        return
      }
      setSecurityFailure(null)
      setSecurityRows(parsed.data.data)
      setSecuritySearched(true)
    } catch {
      setSecurityFailure({ message: c.searchFailed, fields: [] })
    } finally {
      setSecuritySearchPending(false)
    }
  }

  async function createSecurity(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (createPending) return
    const identifiers = [
      ...(cusip.trim()
        ? [
            {
              type: 'CUSIP' as const,
              value: cusip.trim().toUpperCase(),
              validFrom: identifierFrom,
              validTo: identifierTo || null,
            },
          ]
        : []),
      ...(figi.trim()
        ? [
            {
              type: 'FIGI' as const,
              value: figi.trim().toUpperCase(),
              validFrom: identifierFrom,
              validTo: identifierTo || null,
            },
          ]
        : []),
      ...(ticker.trim()
        ? [
            {
              type: 'TICKER' as const,
              value: ticker.trim().toUpperCase(),
              validFrom: identifierFrom,
              validTo: identifierTo || null,
            },
          ]
        : []),
    ]
    const parsedBody = adminInstitutionalSecurityCreateRequestSchema.safeParse({
      issuer,
      titleOfClass,
      exchange: exchange.trim() || null,
      securityType,
      sector: sector.trim() || null,
      industry: industry.trim() || null,
      status: 'ACTIVE',
      sourceUrl: sourceUrl.trim(),
      confirmPrimarySource: sourceConfirmed,
      identifiers,
    })
    if (!parsedBody.success) {
      setCreateFailure({
        message: sourceConfirmed ? c.invalidSecurity : c.sourceRequired,
        fields: parsedBody.error.issues.map(issue => issue.path.join('.')),
      })
      return
    }
    setCreatePending(true)
    setCreateFailure(null)
    try {
      const result = await api.POST('/api/admin/institutional/securities', { body: parsedBody.data })
      const parsed = adminInstitutionalSecurityCreateResponseSchema.safeParse(result.data)
      if (!result.response.ok || !parsed.success) {
        setCreateFailure(apiFailure(result.error, c.createFailed))
        return
      }
      const security = parsed.data.data
      setSelectedSecurity(security)
      setCreateOpen(false)
      setSecurityRows([])
      setCreateNotice(c.securitySaved)
    } catch {
      setCreateFailure({ message: c.createFailed, fields: [] })
    } finally {
      setCreatePending(false)
    }
  }

  async function saveOverride(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedSecurity || overridePending) return
    const parsedBody = adminInstitutionalMappingOverrideRequestSchema.safeParse({
      securityId: selectedSecurity.id,
      reason,
      evidenceUrl,
      confirmPrimarySource: overrideConfirmed,
    })
    if (!parsedBody.success) {
      setOverrideFailure({ message: c.saveFailed, fields: parsedBody.error.issues.map(issue => issue.path.join('.')) })
      return
    }
    setOverridePending(true)
    setOverrideFailure(null)
    setOverrideNotice('')
    try {
      const result = await api.POST('/api/admin/institutional/mappings/{holdingId}/override', {
        params: { path: { holdingId: row.holding.id } },
        body: parsedBody.data,
      })
      const parsed = adminInstitutionalMappingOverrideResponseSchema.safeParse(result.data)
      if (!result.response.ok || !parsed.success) {
        setOverrideFailure(apiFailure(result.error, c.saveFailed))
        return
      }
      setOverrideNotice(c.saved)
      setReason('')
      setEvidenceUrl('')
      setOverrideConfirmed(false)
      onSaved()
    } catch {
      setOverrideFailure({ message: c.saveFailed, fields: [] })
    } finally {
      setOverridePending(false)
    }
  }

  const choices: SecurityChoice[] = row.candidates.map(candidate => ({
    ...candidate,
    sourceUrl: candidate.identifiers[0]?.sourceUrl,
  }))
  return (
    <div className="admin-mapping-detail" data-testid="admin-mapping-detail">
      <p className="admin-mapping-detail-hint">
        {row.resolution.reason}. {c.matchedHint}
      </p>
      {row.overrideHistory.length > 0 ? (
        <section className="admin-mapping-audit" aria-labelledby={`override-${row.holding.id}`}>
          <h3 id={`override-${row.holding.id}`}>{c.overrideHistory}</h3>
          <ol className="admin-mapping-override-history">
            {row.overrideHistory.map(override => (
              <li key={override.id}>
                <h4>
                  {override.id === row.override?.id ? c.currentAudit : c.priorAudit} · {c.version} {override.version}
                </h4>
                <dl>
                  <div>
                    <dt>{c.actor}</dt>
                    <dd>
                      <code>{override.actorUserId}</code>
                    </dd>
                  </div>
                  <div>
                    <dt>{c.created}</dt>
                    <dd>
                      <time dateTime={override.createdAt}>{dateTime(override.createdAt, locale)}</time>
                    </dd>
                  </div>
                  <div>
                    <dt>{c.reason}</dt>
                    <dd>{override.reason}</dd>
                  </div>
                  <div>
                    <dt>{c.supersedes}</dt>
                    <dd>{override.supersedesOverrideId ? <code>{override.supersedesOverrideId}</code> : '—'}</dd>
                  </div>
                </dl>
                <SourceLink href={override.evidenceUrl} label={c.adminVerified} />
              </li>
            ))}
          </ol>
        </section>
      ) : (
        <p className="admin-mapping-empty-note">{c.noOverride}</p>
      )}

      {selectedSecurity && (
        <p className="admin-mapping-selected">
          <strong>{c.selected}:</strong> {selectedSecurity.issuer} · {selectedSecurity.titleOfClass} ·{' '}
          <code>{selectedSecurity.id}</code>
          {selectedSecurity.sourceUrl && (
            <>
              {' '}
              · <SourceLink href={selectedSecurity.sourceUrl} label={c.adminVerified} />
            </>
          )}
        </p>
      )}
      {!selectedSecurity && choices.length > 0 && (
        <section aria-labelledby={`candidates-${row.holding.id}`} className="admin-mapping-candidates">
          <h3 id={`candidates-${row.holding.id}`}>{c.candidates}</h3>
          <ul>
            {choices.map(choice => (
              <li key={choice.id}>
                <span>
                  {choice.issuer} · {choice.titleOfClass} · <code>{choice.id}</code>
                </span>
                <button
                  className="secondary"
                  type="button"
                  aria-label={`${c.useSecurity}: ${choice.issuer}`}
                  onClick={() => {
                    setSelectedSecurity(choice)
                    setOverrideFailure(null)
                  }}
                >
                  {c.useSecurity}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <form className="admin-mapping-security-search" onSubmit={searchSecurities}>
        <label>
          {c.searchSecurity}
          <input
            type="search"
            value={securityQuery}
            onChange={event => setSecurityQuery(event.target.value)}
            placeholder={c.querySecurity}
          />
        </label>
        <button className="secondary" type="submit" disabled={securitySearchPending}>
          {securitySearchPending ? c.searching : c.searchSecurityAction}
        </button>
      </form>
      {securitySearchPending && <p role="status">{c.searching}</p>}
      {securityFailure && (
        <FailureNotice failure={securityFailure} messageOverride={failureMessage(securityFailure, c, c.searchFailed)} />
      )}
      {securityRows.length > 0 && (
        <ul className="admin-mapping-security-results">
          {securityRows.map(security => (
            <li key={security.id}>
              <div>
                <strong>{security.issuer}</strong>
                <span>
                  {security.titleOfClass} ·{' '}
                  {security.identifiers.map(identifier => `${identifier.type} ${identifier.value}`).join(' · ')}
                </span>
              </div>
              <button
                type="button"
                className="secondary"
                aria-label={`${c.useSecurity}: ${security.issuer}`}
                onClick={() => {
                  setSelectedSecurity(security)
                  setSecurityRows([])
                  setCreateNotice('')
                }}
              >
                {c.useSecurity}
              </button>
            </li>
          ))}
        </ul>
      )}
      {securitySearched && securityRows.length === 0 && !securitySearchPending && !securityFailure && (
        <p className="admin-mapping-empty-note">{c.noSecurities}</p>
      )}

      <button
        type="button"
        className="secondary admin-mapping-create-toggle"
        aria-expanded={createOpen}
        onClick={() => {
          setCreateOpen(value => !value)
          setCreateFailure(null)
        }}
      >
        {createOpen ? c.cancel : c.createSecurity}
      </button>
      {createNotice && (
        <p role="status" className="admin-mapping-success">
          {createNotice}
        </p>
      )}
      {createOpen && (
        <form className="admin-mapping-create-form" onSubmit={createSecurity} aria-busy={createPending}>
          <div className="admin-mapping-form-grid">
            <label>
              {c.issuerLabel}
              <input
                required
                maxLength={1000}
                value={issuer}
                onChange={event => setIssuer(event.target.value)}
                disabled={createPending}
              />
            </label>
            <label>
              {c.titleClass}
              <input
                required
                maxLength={160}
                value={titleOfClass}
                onChange={event => setTitleOfClass(event.target.value)}
                disabled={createPending}
              />
            </label>
            <label>
              {c.exchange}
              <input
                maxLength={32}
                value={exchange}
                onChange={event => setExchange(event.target.value)}
                disabled={createPending}
              />
            </label>
            <label>
              {c.securityType}
              <input
                required
                maxLength={80}
                value={securityType}
                onChange={event => setSecurityType(event.target.value)}
                disabled={createPending}
              />
            </label>
            <label>
              {c.sector}
              <input
                maxLength={120}
                value={sector}
                onChange={event => setSector(event.target.value)}
                disabled={createPending}
              />
            </label>
            <label>
              {c.industry}
              <input
                maxLength={160}
                value={industry}
                onChange={event => setIndustry(event.target.value)}
                disabled={createPending}
              />
            </label>
          </div>
          <p className="field-hint">{c.matchedHint}</p>
          <div className="admin-mapping-form-grid">
            <label>
              {c.cusip}
              <input
                maxLength={9}
                value={cusip}
                onChange={event => setCusip(event.target.value.toUpperCase())}
                disabled={createPending}
              />
            </label>
            <label>
              {c.figi}
              <input
                maxLength={12}
                value={figi}
                onChange={event => setFigi(event.target.value.toUpperCase())}
                disabled={createPending}
              />
            </label>
            <label>
              {c.ticker}
              <input
                maxLength={15}
                value={ticker}
                onChange={event => setTicker(event.target.value.toUpperCase())}
                disabled={createPending}
              />
            </label>
            <label>
              {c.validFrom}
              <input
                type="date"
                required
                value={identifierFrom}
                onChange={event => setIdentifierFrom(event.target.value)}
                disabled={createPending}
              />
            </label>
            <label>
              {c.validTo}
              <input
                type="date"
                value={identifierTo}
                onChange={event => setIdentifierTo(event.target.value)}
                disabled={createPending}
              />
            </label>
            <label className="admin-mapping-source-field">
              {c.sourceUrl}
              <input
                type="url"
                required
                value={sourceUrl}
                onChange={event => setSourceUrl(event.target.value)}
                disabled={createPending}
              />
            </label>
          </div>
          <label className="admin-mapping-check">
            <input
              type="checkbox"
              required
              checked={sourceConfirmed}
              onChange={event => setSourceConfirmed(event.target.checked)}
              disabled={createPending}
            />
            {c.verifySource}
          </label>
          <FailureNotice failure={createFailure} messageOverride={failureMessage(createFailure, c, c.createFailed)} />
          <button type="submit" disabled={createPending}>
            {createPending ? c.creating : c.create}
          </button>
        </form>
      )}

      {selectedSecurity &&
        (selectedSecurity.identifiers.some(identifier => identifier.type === 'CUSIP' || identifier.type === 'FIGI') &&
        (selectedSecurity.sourceUrl || selectedSecurity.identifiers.some(identifier => identifier.sourceUrl)) ? (
          <SecurityIdentityEvents key={selectedSecurity.id} security={selectedSecurity} locale={locale} c={c} />
        ) : (
          <p className="admin-mapping-empty-note">{c.identityNotReady}</p>
        ))}
      {!selectedSecurity && <p className="admin-mapping-empty-note">{c.noSelection}</p>}

      {selectedSecurity && (
        <form className="admin-mapping-override-form" onSubmit={saveOverride} aria-busy={overridePending}>
          <h3>{c.saveOverride}</h3>
          <p className="field-hint">{c.overrideHint}</p>
          <label>
            {c.reasonLabel}
            <textarea
              required
              minLength={3}
              maxLength={2000}
              value={reason}
              onChange={event => setReason(event.target.value)}
              disabled={overridePending}
            />
          </label>
          <label>
            {c.evidenceLabel}
            <input
              type="url"
              required
              value={evidenceUrl}
              onChange={event => setEvidenceUrl(event.target.value)}
              disabled={overridePending}
            />
          </label>
          <label className="admin-mapping-check">
            <input
              type="checkbox"
              required
              checked={overrideConfirmed}
              onChange={event => setOverrideConfirmed(event.target.checked)}
              disabled={overridePending}
            />
            {c.verifyMapping}
          </label>
          <FailureNotice failure={overrideFailure} messageOverride={failureMessage(overrideFailure, c, c.saveFailed)} />
          {overrideNotice && (
            <p role="status" className="admin-mapping-success">
              {overrideNotice}
            </p>
          )}
          <button type="submit" disabled={overridePending}>
            {overridePending ? c.saving : c.saveOverride}
          </button>
        </form>
      )}
    </div>
  )
}
