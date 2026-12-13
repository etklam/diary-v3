import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { TRADE_PLAN_STATUSES, tradePlanListQuerySchema, tradePlanListResponseSchema } from '@diary/contracts/trade-plan'
import type { z } from 'zod'
import { api, LoadingBlock, useUi } from '../ui'
import { apiFailure, FailureNotice, type Failure } from '../api-error'
import { signInPath, useSessionState } from '../session'
import { defineCopy } from '../locale-copy'
import { planCopy } from '../trade-plan-copy'
import { formatAmount } from '../market-display'
import '../workspace-forms.css'

const filterExtraCopy = defineCopy(
  {
    activeFilters: '已啟用的篩選條件',
    removeFilter: '移除篩選',
    reset: '重設篩選',
  },
  {
    'zh-CN': {
      activeFilters: '已启用的筛选条件',
      removeFilter: '移除筛选',
      reset: '重置筛选',
    },
    en: {
      activeFilters: 'Active filters',
      removeFilter: 'Remove filter',
      reset: 'Reset filters',
    },
  },
)
export default function TradePlans() {
  const { locale, t } = useUi(),
    c = planCopy[locale],
    session = useSessionState()
  const [params, setParams] = useSearchParams(),
    [attempt, retry] = useState(0),
    [data, setData] = useState<{ identity: number; payload: z.infer<typeof tradePlanListResponseSchema> } | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState<Failure | null>(null)
  const query = params.toString()
  const translate = useRef(t)
  translate.current = t
  const identityRef = useRef(session.identity)
  identityRef.current = session.identity
  useEffect(() => {
    if (session.authenticated === false) {
      setData(null)
      setLoading(false)
    }
  }, [session.authenticated])
  useEffect(() => {
    if (session.authenticated === false) return
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    const parsed = tradePlanListQuerySchema.safeParse(Object.fromEntries(new URLSearchParams(query)))
    if (!parsed.success) {
      setLoading(false)
      setError({ message: translate.current('failed'), code: 'SYS_VALIDATION_ERROR', fields: [] })
      return
    }
    const requestIdentity = identityRef.current
    api
      .GET('/api/trade-plans', { params: { query: parsed.data }, signal: controller.signal })
      .then(r => {
        if (controller.signal.aborted) return
        const value = tradePlanListResponseSchema.safeParse(r.data)
        if (r.response.ok && value.success) {
          setData({ identity: requestIdentity, payload: value.data })
        } else {
          if ([401, 403].includes(r.response.status)) setData(null)
          setError(apiFailure(r.error, translate.current('failed')))
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(apiFailure(null, translate.current('connection')))
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [query, attempt, session.authenticated, session.identity])
  const visibleData =
    session.authenticated === false || !data || data.identity !== session.identity ? null : data.payload
  function turn(page: number) {
    const next = new URLSearchParams(params)
    next.set('page', String(page))
    setParams(next)
  }
  const symbolFilter = params.get('symbol') ?? ''
  const statusFilter = params.get('status') ?? ''
  const sortFilter = params.get('sortBy') ?? ''
  const statusLabel = (value: string) =>
    TRADE_PLAN_STATUSES.includes(value as (typeof TRADE_PLAN_STATUSES)[number])
      ? c[value as (typeof TRADE_PLAN_STATUSES)[number]]
      : value
  const sortLabel = (value: string) =>
    value === 'createdAt-desc' ? c.created : value === 'symbol-asc' ? c.symbols : c.updated
  const activeChips: Array<{ key: 'symbol' | 'status' | 'sortBy'; label: string; value: string }> = [
    ...(symbolFilter ? [{ key: 'symbol' as const, label: c.symbol, value: symbolFilter }] : []),
    ...(statusFilter ? [{ key: 'status' as const, label: c.status, value: statusLabel(statusFilter) }] : []),
    ...(sortFilter && sortFilter !== 'updatedAt-desc'
      ? [{ key: 'sortBy' as const, label: c.sort, value: sortLabel(sortFilter) }]
      : []),
  ]
  function removeFilter(key: 'symbol' | 'status' | 'sortBy') {
    const next = new URLSearchParams(params)
    next.delete(key)
    next.delete('page')
    setParams(next)
  }
  const extra = filterExtraCopy[locale]
  if (session.authenticated === false)
    return (
      <section className="plan-page">
        <h1>{c.title}</h1>
        <p>{t('loginRequired')}</p>
        <Link to={signInPath('/trade-plans')}>{t('login')}</Link>
      </section>
    )
  return (
    <section className="plan-page">
      <header className="plan-header">
        <div>
          <h1>{c.title}</h1>
          <p className="lede">{c.hint}</p>
        </div>
        <Link className="button" to="/trade-plans/new">
          {c.new}
        </Link>
      </header>
      <form
        key={query}
        className="plan-filters"
        onSubmit={event => {
          event.preventDefault()
          const form = new FormData(event.currentTarget),
            next = new URLSearchParams()
          for (const key of ['symbol', 'status', 'sortBy']) {
            const value = String(form.get(key) || '').trim()
            if (value && !(key === 'sortBy' && value === 'updatedAt-desc')) next.set(key, value)
          }
          setParams(next)
        }}
      >
        <label>
          {c.symbol}
          <input name="symbol" maxLength={32} defaultValue={params.get('symbol') || ''} />
        </label>
        <label>
          {c.status}
          <select
            name="status"
            defaultValue={params.get('status') || ''}
            onChange={event => event.currentTarget.form?.requestSubmit()}
          >
            <option value="">{c.all}</option>
            {TRADE_PLAN_STATUSES.map(s => (
              <option key={s} value={s}>
                {c[s]}
              </option>
            ))}
          </select>
        </label>
        <label>
          {c.sort}
          <select
            name="sortBy"
            defaultValue={params.get('sortBy') || 'updatedAt-desc'}
            onChange={event => event.currentTarget.form?.requestSubmit()}
          >
            <option value="updatedAt-desc">{c.updated}</option>
            <option value="createdAt-desc">{c.created}</option>
            <option value="symbol-asc">{c.symbols}</option>
          </select>
        </label>
        <button className="secondary">{c.filter}</button>
        {(activeChips.length > 0 || query) && (
          <button
            type="button"
            className="quiet-button"
            onClick={() => {
              if (query) setParams({})
              else retry(value => value + 1)
            }}
          >
            {extra.reset}
          </button>
        )}
      </form>
      {activeChips.length > 0 && (
        <div className="plan-filter-chips" data-testid="plan-filter-chips" aria-label={extra.activeFilters}>
          {activeChips.map(chip => (
            <span className="plan-filter-chip" key={chip.key}>
              <span>
                {chip.label}: {chip.value}
              </span>
              <button
                type="button"
                aria-label={`${extra.removeFilter} ${chip.label}`}
                onClick={() => removeFilter(chip.key)}
              >
                &times;
              </button>
            </span>
          ))}
        </div>
      )}
      {error ? (
        <>
          <FailureNotice failure={error} />
          {error?.code?.startsWith('AUTH_') && <Link to={signInPath('/trade-plans')}>{t('login')}</Link>}
          <button type="button" onClick={() => retry(v => v + 1)}>
            {t('retry')}
          </button>
        </>
      ) : !visibleData ? (
        <LoadingBlock label={t('loading')} variant="list" lines={4} />
      ) : (
        <div aria-busy={loading || undefined}>
          {loading && (
            <p className="muted" role="status">
              {c.refreshing}
            </p>
          )}
          {visibleData.data.length ? (
            <ul className="plan-list">
              {visibleData.data.map(plan => (
                <li key={plan.id}>
                  <header className="plan-header">
                    <h2>
                      <Link to={`/trade-plans/${plan.id}`}>
                        {plan.symbol}
                        {plan.setupType ? ` · ${plan.setupType}` : ''}
                      </Link>
                    </h2>
                    <span>{c[plan.status]}</span>
                  </header>
                  <dl>
                    {(['entryZoneLow', 'entryZoneHigh', 'stopLoss', 'targetPrice'] as const).map(key => (
                      <div key={key}>
                        <dt>{c[key]}</dt>
                        <dd>{formatAmount(locale, plan[key])}</dd>
                      </div>
                    ))}
                  </dl>
                  {plan.diary && (
                    <Link to={`/diaries/${plan.diary.id}`}>
                      {plan.diary.title} · {plan.diary.date}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p>
              {params.toString() ? c.empty : c.firstEmpty}
              {!params.toString() && (
                <Link className="button" to="/trade-plans/new">
                  {c.new}
                </Link>
              )}
            </p>
          )}
          {visibleData.pagination.totalPages > 1 && (
            <nav className="plan-pagination" aria-label={c.title}>
              <button
                type="button"
                disabled={visibleData.pagination.page <= 1}
                onClick={() => turn(visibleData.pagination.page - 1)}
              >
                {c.previous}
              </button>
              <span>
                {visibleData.pagination.page} / {Math.max(1, visibleData.pagination.totalPages)}
              </span>
              <button
                type="button"
                disabled={visibleData.pagination.page >= visibleData.pagination.totalPages}
                onClick={() => turn(visibleData.pagination.page + 1)}
              >
                {c.next}
              </button>
            </nav>
          )}
        </div>
      )}
    </section>
  )
}
