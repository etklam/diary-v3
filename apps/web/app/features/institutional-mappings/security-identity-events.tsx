import { useEffect, useRef, useState } from 'react'
import {
  adminInstitutionalIdentityEventCreateRequestSchema,
  adminInstitutionalIdentityEventListResponseSchema,
  adminInstitutionalIdentityEventResponseSchema,
  adminInstitutionalSecurityListResponseSchema,
  type InstitutionalSecurity,
} from '@diary/contracts/admin-institutional'
import { apiFailure, FailureNotice, type Failure } from '../../api-error'
import { api } from '../../api-client'
import { Disclosure, DisclosureSummary } from '../../ui'
import type { Locale } from '../../locale-copy'
import type { Copy } from './copy'
import { date, dateTime, eventKindLabel, failureMessage, SourceLink } from './helpers'
import type { SecurityChoice } from './types'

export function SecurityIdentityEvents({ security, locale, c }: { security: SecurityChoice; locale: Locale; c: Copy }) {
  const [events, setEvents] = useState<Awaited<
    ReturnType<typeof adminInstitutionalIdentityEventListResponseSchema.parse>
  > | null>(null)
  const [failure, setFailure] = useState<Failure | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [kind, setKind] = useState<
    'TICKER_CHANGE' | 'MERGER' | 'SPIN_OFF' | 'DELISTING' | 'STOCK_SPLIT' | 'SHARE_CLASS_CONTINUITY'
  >('TICKER_CHANGE')
  const [effectiveOn, setEffectiveOn] = useState('')
  const [newTicker, setNewTicker] = useState('')
  const [ratio, setRatio] = useState('')
  const [reason, setReason] = useState('')
  const [evidenceUrl, setEvidenceUrl] = useState('')
  const [supersedesEventId, setSupersedesEventId] = useState('')
  const [relatedQuery, setRelatedQuery] = useState('')
  const [relatedRows, setRelatedRows] = useState<InstitutionalSecurity[]>([])
  const [relatedSearched, setRelatedSearched] = useState(false)
  const [relatedSearchPending, setRelatedSearchPending] = useState(false)
  const [relatedSecurity, setRelatedSecurity] = useState<InstitutionalSecurity | null>(null)
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState('')
  const [formFailure, setFormFailure] = useState<Failure | null>(null)
  const [confirmed, setConfirmed] = useState(false)
  // Copy is presentation-only: a locale change must not reload identity events.
  const copyRef = useRef(c)
  useEffect(() => {
    copyRef.current = c
  }, [c])

  useEffect(() => {
    const controller = new AbortController()
    setEvents(null)
    setFailure(null)
    void api
      .GET('/api/admin/institutional/securities/{id}/identity-events', {
        params: { path: { id: security.id }, query: { limit: 50, offset: 0 } },
        signal: controller.signal,
      })
      .then(result => {
        if (controller.signal.aborted) return
        const parsed = adminInstitutionalIdentityEventListResponseSchema.safeParse(result.data)
        if (!result.response.ok || !parsed.success) {
          setFailure(apiFailure(result.error, copyRef.current.eventLoadFailed))
          return
        }
        setEvents(parsed.data)
        setFailure(null)
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailure({ message: copyRef.current.eventLoadFailed, fields: [] })
      })
    return () => controller.abort()
  }, [attempt, security.id])

  async function searchRelated() {
    if (relatedSearchPending) return
    setRelatedSearchPending(true)
    setFormFailure(null)
    setRelatedRows([])
    try {
      const result = await api.GET('/api/admin/institutional/securities', {
        params: { query: { q: relatedQuery.trim(), limit: 20, offset: 0 } },
      })
      const parsed = adminInstitutionalSecurityListResponseSchema.safeParse(result.data)
      if (!result.response.ok || !parsed.success) {
        setFormFailure(apiFailure(result.error, c.searchFailed))
        return
      }
      setFormFailure(null)
      setRelatedRows(parsed.data.data)
      setRelatedSearched(true)
    } catch {
      setFormFailure({ message: c.searchFailed, fields: [] })
    } finally {
      setRelatedSearchPending(false)
    }
  }

  async function saveEvent(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const base = {
      kind,
      effectiveOn,
      reason,
      evidenceUrl,
      confirmPrimarySource: confirmed,
      ...(supersedesEventId ? { supersedesEventId } : {}),
    }
    const body =
      kind === 'TICKER_CHANGE'
        ? { ...base, newTicker: newTicker.trim().toUpperCase() }
        : kind === 'MERGER' || kind === 'SPIN_OFF'
          ? { ...base, relatedSecurityId: relatedSecurity?.id ?? '' }
          : kind === 'STOCK_SPLIT'
            ? { ...base, newSharesPerOldShare: ratio }
            : kind === 'SHARE_CLASS_CONTINUITY'
              ? {
                  ...base,
                  relatedSecurityId: relatedSecurity?.id ?? '',
                  comparable: true as const,
                  newSharesPerOldShare: ratio,
                }
              : base
    const parsedBody = adminInstitutionalIdentityEventCreateRequestSchema.safeParse(body)
    if (!parsedBody.success) {
      setFormFailure({ message: c.eventSaveFailed, fields: parsedBody.error.issues.map(issue => issue.path.join('.')) })
      return
    }
    setPending(true)
    setFormFailure(null)
    setNotice('')
    try {
      const result = await api.POST('/api/admin/institutional/securities/{id}/identity-events', {
        params: { path: { id: security.id } },
        body: parsedBody.data,
      })
      const parsed = adminInstitutionalIdentityEventResponseSchema.safeParse(result.data)
      if (!result.response.ok || !parsed.success) {
        setFormFailure(apiFailure(result.error, c.eventSaveFailed))
        return
      }
      setNotice(c.eventSaved)
      setEffectiveOn('')
      setNewTicker('')
      setRatio('')
      setReason('')
      setEvidenceUrl('')
      setSupersedesEventId('')
      setRelatedSecurity(null)
      setConfirmed(false)
      setAttempt(value => value + 1)
    } catch {
      setFormFailure({ message: c.eventSaveFailed, fields: [] })
    } finally {
      setPending(false)
    }
  }

  const needsRelated = kind === 'MERGER' || kind === 'SPIN_OFF' || kind === 'SHARE_CLASS_CONTINUITY'
  const needsRatio = kind === 'STOCK_SPLIT' || kind === 'SHARE_CLASS_CONTINUITY'
  return (
    <section className="admin-mapping-events" aria-labelledby={`events-${security.id}`}>
      <h3 id={`events-${security.id}`}>{c.identityEvents}</h3>
      <p className="field-hint">{c.identityHistoryHint}</p>
      {failure && (
        <>
          <FailureNotice failure={failure} messageOverride={failureMessage(failure, c, c.eventLoadFailed)} />
          <button type="button" className="secondary" onClick={() => setAttempt(value => value + 1)}>
            {c.retry}
          </button>
        </>
      )}
      {events === null && !failure && <p role="status">{c.loading}</p>}
      {events &&
        (events.data.length ? (
          <ol className="admin-mapping-event-list">
            {events.data.map(item => (
              <li key={item.id}>
                <div>
                  <strong>{eventKindLabel(item.kind, c)}</strong>
                  <span>{date(item.effectiveOn, locale)}</span>
                </div>
                <p>{item.reason}</p>
                <dl>
                  <div>
                    <dt>{c.actor}</dt>
                    <dd>
                      <code>{item.actorUserId}</code>
                    </dd>
                  </div>
                  <div>
                    <dt>{c.created}</dt>
                    <dd>
                      <time dateTime={item.verifiedAt}>{dateTime(item.verifiedAt, locale)}</time>
                    </dd>
                  </div>
                  {item.newTicker && (
                    <div>
                      <dt>{c.ticker}</dt>
                      <dd>
                        <code>{item.newTicker}</code>
                      </dd>
                    </div>
                  )}
                  {item.newSharesPerOldShare && (
                    <div>
                      <dt>{c.ratio}</dt>
                      <dd>
                        <code>{item.newSharesPerOldShare}</code>
                      </dd>
                    </div>
                  )}
                  {item.supersedesEventId && (
                    <div>
                      <dt>{c.supersedes}</dt>
                      <dd>
                        <code>{item.supersedesEventId}</code>
                      </dd>
                    </div>
                  )}
                </dl>
                <SourceLink href={item.evidenceUrl} label={c.adminVerified} />
              </li>
            ))}
          </ol>
        ) : (
          <p className="admin-mapping-empty-note">{c.noEvents}</p>
        ))}
      {notice && (
        <p role="status" className="admin-mapping-success">
          {notice}
        </p>
      )}
      <Disclosure className="admin-mapping-event-create">
        <DisclosureSummary>{c.addEvent}</DisclosureSummary>
        <form onSubmit={saveEvent} aria-busy={pending}>
          <label>
            {c.eventKind}
            <select
              value={kind}
              onChange={event => {
                setKind(event.target.value as typeof kind)
                setRelatedSecurity(null)
                setFormFailure(null)
              }}
              disabled={pending}
            >
              <option value="TICKER_CHANGE">{c.tickerChange}</option>
              <option value="STOCK_SPLIT">{c.split}</option>
              <option value="MERGER">{c.merger}</option>
              <option value="SPIN_OFF">{c.spinOff}</option>
              <option value="DELISTING">{c.delisting}</option>
              <option value="SHARE_CLASS_CONTINUITY">{c.classContinuity}</option>
            </select>
          </label>
          <label>
            {c.effectiveOn}
            <input
              type="date"
              required
              value={effectiveOn}
              onChange={event => setEffectiveOn(event.target.value)}
              disabled={pending}
            />
          </label>
          {kind === 'TICKER_CHANGE' && (
            <label>
              {c.newTicker}
              <input
                required
                maxLength={15}
                autoCapitalize="characters"
                value={newTicker}
                onChange={event => setNewTicker(event.target.value.toUpperCase())}
                disabled={pending}
              />
            </label>
          )}
          {needsRatio && (
            <label>
              {c.ratio}
              <input
                type="number"
                min="0.000000000001"
                step="any"
                required
                value={ratio}
                onChange={event => setRatio(event.target.value)}
                disabled={pending}
              />
            </label>
          )}
          {needsRelated && (
            <div className="admin-mapping-related">
              <p>
                {relatedSecurity
                  ? `${c.relatedSecurity}: ${relatedSecurity.issuer} · ${relatedSecurity.id}`
                  : c.relatedSecurity}
              </p>
              <div className="admin-mapping-related-search">
                <label>
                  {c.searchRelated}
                  <input
                    value={relatedQuery}
                    onChange={event => setRelatedQuery(event.target.value)}
                    onKeyDown={event => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        void searchRelated()
                      }
                    }}
                  />
                </label>
                <button
                  className="secondary"
                  type="button"
                  disabled={relatedSearchPending}
                  onClick={() => void searchRelated()}
                >
                  {relatedSearchPending ? c.searching : c.searchSecurityAction}
                </button>
              </div>
              {relatedRows.length > 0 && (
                <ul>
                  {relatedRows.map(row => (
                    <li key={row.id}>
                      <button
                        className="secondary"
                        type="button"
                        onClick={() => {
                          setRelatedSecurity(row)
                          setRelatedRows([])
                          setFormFailure(null)
                        }}
                      >
                        {c.selectRelated}: {row.issuer} · {row.id}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {relatedSearched && relatedRows.length === 0 && !relatedSearchPending && !formFailure && (
                <p className="admin-mapping-empty-note">{c.noSecurities}</p>
              )}
            </div>
          )}
          <label>
            {c.eventReason}
            <textarea
              required
              minLength={3}
              maxLength={2000}
              value={reason}
              onChange={event => setReason(event.target.value)}
              disabled={pending}
            />
          </label>
          <label>
            {c.evidenceUrl}
            <input
              type="url"
              required
              value={evidenceUrl}
              onChange={event => setEvidenceUrl(event.target.value)}
              disabled={pending}
            />
          </label>
          {events && events.data.length > 0 && (
            <label>
              {c.supersedesEvent}
              <select
                value={supersedesEventId}
                onChange={event => setSupersedesEventId(event.target.value)}
                disabled={pending}
              >
                <option value="">{c.noSupersededEvent}</option>
                {events.data.map(item => (
                  <option key={item.id} value={item.id}>
                    {eventKindLabel(item.kind, c)} · {date(item.effectiveOn, locale)} · {item.id}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="admin-mapping-check">
            <input
              type="checkbox"
              required
              checked={confirmed}
              onChange={event => setConfirmed(event.target.checked)}
              disabled={pending}
            />
            {c.confirmEvent}
          </label>
          <FailureNotice failure={formFailure} messageOverride={failureMessage(formFailure, c, c.eventSaveFailed)} />
          <button type="submit" disabled={pending || (needsRelated && !relatedSecurity)}>
            {pending ? c.saving : c.saveEvent}
          </button>
        </form>
      </Disclosure>
    </section>
  )
}
