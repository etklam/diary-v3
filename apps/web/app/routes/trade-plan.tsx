import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { authUserResponseSchema } from '@diary/contracts'
import { DiaryPicker, type PickerDiary } from '../diary-picker'
import {
  TRADE_PLAN_STATUSES,
  tradePlanInputSchema,
  tradePlanResponseSchema,
  type TradePlanResponse,
} from '@diary/contracts/trade-plan'
import { ActionButton, LoadingBlock, useConfirm, useUi } from '../ui'
import { api } from '../api-client'
import { apiFailure, FailureNotice, invalidField, type Failure } from '../api-error'
import { getSessionRevision, signInPath, useSessionState } from '../session'
import { useOptionalViewer } from '../shell-context'
import { onFormSubmitShortcut } from '../authoring-controls'
import { clearDraftEnvelope } from '../draft-lifecycle'
import {
  formFromTradePlan,
  normalizeTradePlanForm,
  sameTradePlanForm,
  tradePlanDraftKey,
  type TradePlanField,
  type TradePlanForm,
} from '../trade-plan-draft'
import { planCopy } from '../trade-plan-copy'
import { computeTradePlanMetrics } from '@diary/domain/trade-plan-metrics'
import { formatAmount, formatSignedPercent, marketClass } from '../market-display'
import '../trade-plan.css'
import '../workspace-forms.css'
import { ExecutionComparison } from '../features/trade-plan/execution-comparison'
import { useTradePlanDraft } from '../features/trade-plan/use-trade-plan-draft'

const emptyForm = formFromTradePlan()

function pickerDiaryFromPlan(plan: TradePlanResponse | null): PickerDiary | null {
  return plan?.diary
    ? {
        id: plan.diary.id,
        title: plan.diary.title,
        date: plan.diary.date,
        stockSymbols: [],
      }
    : null
}

export default function TradePlan() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const prefill = params.get('prefill')
  const { locale, t } = useUi()
  const c = planCopy[locale]
  const confirm = useConfirm()
  const session = useSessionState()
  const [form, setForm] = useState<TradePlanForm>(emptyForm)
  const [plan, setPlan] = useState<TradePlanResponse | null>(null)
  const [accountId, setAccountId] = useState<string | null>(null)
  const routeKey = id ?? 'new'
  const [loadedRouteKey, setLoadedRouteKey] = useState<string | null>(null)
  const [loadedAccountId, setLoadedAccountId] = useState<string | null>(null)
  const [loadedSessionRevision, setLoadedSessionRevision] = useState<number | null>(null)
  const [ownerStatus, setOwnerStatus] = useState<'pending' | 'ready' | 'unauthorized' | 'error'>('pending')
  const [serverBaseline, setServerBaseline] = useState<TradePlanForm | null>(null)
  const [selectedDiary, setSelectedDiary] = useState<PickerDiary | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Failure | null>(null)
  const [pending, setPending] = useState(false)
  const [saved, setSaved] = useState(false)
  const [attempt, retry] = useState(0)
  const active = useRef(true)
  const sessionIdentity = `${session.revision}:${session.authenticated}`
  const observedSessionIdentity = useRef(sessionIdentity)
  const viewGeneration = useRef(0)
  const mutationController = useRef<AbortController | null>(null)
  const allowNavigation = useRef(false)
  const currentAccountId = useRef<string | null>(null)
  currentAccountId.current = accountId
  const translate = useRef(t)
  translate.current = t

  const accountConfirmed = session.authenticated === true && ownerStatus === 'ready' && accountId !== null
  const routeReady =
    accountConfirmed &&
    loadedRouteKey === routeKey &&
    loadedAccountId === accountId &&
    loadedSessionRevision === session.revision &&
    loaded
  const draftKey = routeReady ? tradePlanDraftKey(accountId, id) : null
  const dirty = useMemo(
    () => serverBaseline !== null && !sameTradePlanForm(form, serverBaseline),
    [form, serverBaseline],
  )
  const {
    restorable,
    prefillConflict,
    draftStatus,
    setDraftStatus,
    suppressDraft,
    applyDraft,
    applyPrefill,
    discardDraft,
    resetDraftState,
  } = useTradePlanDraft({
    id,
    prefill,
    params,
    form,
    setForm,
    dirty,
    routeReady,
    accountConfirmed,
    accountId,
    draftKey,
    serverBaseline,
    sessionAuthenticated: session.authenticated,
    allowNavigation,
    confirm,
    discardLabel: c.discard,
    discardConfirmLabel: t('discard'),
  })

  useEffect(() => {
    if (observedSessionIdentity.current === sessionIdentity) return
    observedSessionIdentity.current = sessionIdentity
    viewGeneration.current += 1
    active.current = false
    mutationController.current?.abort()
    mutationController.current = null
    resetDraftState()
    setAccountId(null)
    setLoadedAccountId(null)
    setLoadedSessionRevision(null)
    setLoadedRouteKey(null)
    setOwnerStatus(session.authenticated === false ? 'unauthorized' : 'pending')
    setPlan(null)
    setForm(emptyForm)
    setServerBaseline(null)
    setSelectedDiary(null)
    setError(null)
    setPending(false)
    setSaved(false)
    setDraftStatus('none')
    setLoaded(false)
    setLoading(session.authenticated !== false)
  }, [sessionIdentity, session.authenticated, resetDraftState, setDraftStatus])
  const viewerContext = useOptionalViewer()
  const contextViewer = viewerContext?.viewer ?? null
  useEffect(() => {
    const controller = new AbortController()
    const requestRevision = session.revision
    if (session.authenticated === false) {
      setAccountId(null)
      setLoadedAccountId(null)
      setLoadedSessionRevision(null)
      setOwnerStatus('unauthorized')
      return () => controller.abort()
    }
    setAccountId(null)
    setLoadedAccountId(null)
    setLoadedSessionRevision(null)
    if (viewerContext) {
      if (!contextViewer) {
        if (viewerContext.viewerError) {
          setOwnerStatus('error')
          setError(apiFailure(null, translate.current('failed')))
        } else setOwnerStatus('pending')
        return () => controller.abort()
      }
      setAccountId(contextViewer.id)
      setOwnerStatus('ready')
      return () => controller.abort()
    }
    setOwnerStatus('pending')
    api
      .GET('/api/auth/me', { signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted || getSessionRevision() !== requestRevision) return
        const parsed = authUserResponseSchema.safeParse(result.data)
        if (result.response.ok && parsed.success) {
          setAccountId(parsed.data.data.id)
          setOwnerStatus('ready')
        } else if (result.response.status === 401) {
          setAccountId(null)
          setOwnerStatus('unauthorized')
        } else {
          setOwnerStatus('error')
          setError(apiFailure(result.error, translate.current('failed')))
        }
      })
      .catch(() => {
        if (!controller.signal.aborted && getSessionRevision() === requestRevision) {
          setOwnerStatus('error')
          setError(apiFailure(null, translate.current('connection')))
        }
      })
    return () => controller.abort()
  }, [session.authenticated, session.revision, attempt, viewerContext, contextViewer?.id])
  useEffect(() => {
    const generation = ++viewGeneration.current
    allowNavigation.current = false
    setLoadedRouteKey(null)
    setPlan(null)
    if (!accountConfirmed || !accountId) {
      active.current = false
      setLoadedAccountId(null)
      setLoadedSessionRevision(null)
      setLoaded(false)
      setLoading(session.authenticated !== false)
      return () => {
        active.current = false
      }
    }
    active.current = true
    resetDraftState()
    setError(null)
    setSaved(false)
    if (!id) {
      setPlan(null)
      setForm(emptyForm)
      setServerBaseline(emptyForm)
      setSelectedDiary(null)
      setLoadedAccountId(accountId)
      setLoadedSessionRevision(session.revision)
      setLoadedRouteKey(routeKey)
      setLoaded(true)
      setLoading(false)
      return () => {
        active.current = false
      }
    }
    const controller = new AbortController()
    setLoading(true)
    setLoaded(false)
    setServerBaseline(null)
    const requestAccountId = accountId
    const requestRevision = session.revision
    api
      .GET('/api/trade-plans/{id}', { params: { path: { id } }, signal: controller.signal })
      .then(result => {
        if (
          !active.current ||
          controller.signal.aborted ||
          generation !== viewGeneration.current ||
          getSessionRevision() !== requestRevision
        )
          return
        const parsed = tradePlanResponseSchema.safeParse(result.data)
        if (result.response.ok && parsed.success) {
          setPlan(parsed.data)
          setForm(formFromTradePlan(parsed.data))
          setServerBaseline(formFromTradePlan(parsed.data))
          setSelectedDiary(pickerDiaryFromPlan(parsed.data))
          setLoadedAccountId(requestAccountId)
          setLoadedSessionRevision(requestRevision)
          setLoadedRouteKey(routeKey)
          setLoaded(true)
        } else {
          setLoadedAccountId(requestAccountId)
          setLoadedSessionRevision(requestRevision)
          setLoadedRouteKey(routeKey)
          setLoaded(true)
          setError(apiFailure(result.error, translate.current('failed')))
        }
        setLoading(false)
      })
      .catch(() => {
        if (
          active.current &&
          !controller.signal.aborted &&
          generation === viewGeneration.current &&
          getSessionRevision() === requestRevision
        ) {
          setLoadedAccountId(requestAccountId)
          setLoadedSessionRevision(requestRevision)
          setLoadedRouteKey(routeKey)
          setLoaded(true)
          setError(apiFailure(null, translate.current('connection')))
          setLoading(false)
        }
      })
    return () => {
      active.current = false
      controller.abort()
      mutationController.current?.abort()
    }
  }, [id, routeKey, attempt, accountConfirmed, accountId, session.authenticated, session.revision, resetDraftState])
  function change(key: TradePlanField, value: string) {
    setSaved(false)
    setDraftStatus('none')
    setForm(current => ({ ...current, [key]: value }))
  }
  async function save() {
    if (!routeReady || !accountId || session.authenticated !== true) return
    setError(null)
    setSaved(false)
    const normalized = normalizeTradePlanForm(form)
    const parsed = tradePlanInputSchema.safeParse(normalized.value)
    if (!parsed.success) {
      setError({
        message: t('failed'),
        code: 'SYS_VALIDATION_ERROR',
        fields: parsed.error.issues.map(issue => issue.path.join('.')),
      })
      return
    }
    setPending(true)
    const controller = new AbortController()
    const generation = viewGeneration.current
    const requestRevision = session.revision
    const requestAccountId = accountId
    mutationController.current?.abort()
    mutationController.current = controller
    try {
      const response = id
        ? await api.PUT('/api/trade-plans/{id}', {
            params: { path: { id } },
            body: parsed.data,
            signal: controller.signal,
          })
        : await api.POST('/api/trade-plans', { body: parsed.data, signal: controller.signal })
      const current =
        active.current &&
        generation === viewGeneration.current &&
        getSessionRevision() === requestRevision &&
        currentAccountId.current === requestAccountId
      if (!current) return
      const result = tradePlanResponseSchema.safeParse(response.data)
      if (!response.response.ok || !result.success) {
        setError(apiFailure(response.error, t('failed')))
        return
      }
      const next = formFromTradePlan(result.data)
      if (id) {
        if (draftKey) clearDraftEnvelope(draftKey)
      } else {
        allowNavigation.current = true
        suppressDraft()
      }
      setPlan(result.data)
      setForm(next)
      setServerBaseline(next)
      setSelectedDiary(pickerDiaryFromPlan(result.data))
      setSaved(true)
      setDraftStatus('none')
      window.dispatchEvent(new Event('trade-plan-saved'))
      if (!id) navigate(`/trade-plans/${result.data.id}`, { replace: true })
    } catch {
      if (
        active.current &&
        generation === viewGeneration.current &&
        getSessionRevision() === requestRevision &&
        currentAccountId.current === requestAccountId
      )
        setError(apiFailure(null, t('connection')))
    } finally {
      if (mutationController.current === controller) mutationController.current = null
      if (
        active.current &&
        generation === viewGeneration.current &&
        getSessionRevision() === requestRevision &&
        currentAccountId.current === requestAccountId
      )
        setPending(false)
    }
  }

  async function remove() {
    if (!id || !routeReady || !accountId || session.authenticated !== true) return
    if (!(await confirm({ title: c.confirm, body: form.symbol || undefined, confirm: c.delete, tone: 'danger' })))
      return
    setPending(true)
    setError(null)
    const controller = new AbortController()
    const generation = viewGeneration.current
    const requestRevision = session.revision
    const requestAccountId = accountId
    mutationController.current?.abort()
    mutationController.current = controller
    try {
      const response = await api.DELETE('/api/trade-plans/{id}', {
        params: { path: { id } },
        signal: controller.signal,
      })
      if (
        !active.current ||
        generation !== viewGeneration.current ||
        getSessionRevision() !== requestRevision ||
        currentAccountId.current !== requestAccountId
      )
        return
      if (response.response.ok && response.data?.success) {
        allowNavigation.current = true
        suppressDraft()
        window.dispatchEvent(new Event('trade-plan-saved'))
        navigate('/trade-plans')
      } else setError(apiFailure(response.error, t('failed')))
    } catch {
      if (
        active.current &&
        generation === viewGeneration.current &&
        getSessionRevision() === requestRevision &&
        currentAccountId.current === requestAccountId
      )
        setError(apiFailure(null, t('connection')))
    } finally {
      if (mutationController.current === controller) mutationController.current = null
      if (
        active.current &&
        generation === viewGeneration.current &&
        getSessionRevision() === requestRevision &&
        currentAccountId.current === requestAccountId
      )
        setPending(false)
    }
  }
  function input(key: TradePlanField, large = false) {
    return (
      <label key={key} className={large ? 'plan-wide' : undefined}>
        {c[key]}
        {large ? (
          <textarea
            aria-label={c[key]}
            value={form[key]}
            rows={key === 'notes' ? 5 : 3}
            maxLength={key === 'notes' ? 10000 : 5000}
            onChange={event => change(key, event.target.value)}
            aria-invalid={invalidField(error, key)}
            aria-describedby={invalidField(error, key) ? 'plan-error' : undefined}
          />
        ) : (
          <input
            aria-label={c[key]}
            required={key === 'symbol'}
            inputMode={key === 'symbol' || key === 'setupType' ? 'text' : 'decimal'}
            maxLength={key === 'symbol' ? 32 : key === 'setupType' ? 100 : 32}
            value={form[key]}
            onChange={event => change(key, event.target.value)}
            aria-invalid={invalidField(error, key)}
            aria-describedby={invalidField(error, key) ? 'plan-error' : undefined}
          />
        )}
      </label>
    )
  }

  if (session.authenticated === false || ownerStatus === 'unauthorized')
    return (
      <section className="plan-page">
        <FailureNotice failure={error} />
        <Link to={signInPath(id ? `/trade-plans/${id}` : '/trade-plans/new')}>{t('login')}</Link>
      </section>
    )
  if (ownerStatus === 'error')
    return (
      <section className="plan-page">
        <FailureNotice failure={error} />
        <button type="button" onClick={() => retry(value => value + 1)}>
          {t('retry')}
        </button>
      </section>
    )
  if (loading || !routeReady) return <LoadingBlock label={t('loading')} variant="reading" lines={5} />
  if (id && !plan)
    return (
      <>
        <FailureNotice failure={error} />
        {error?.code?.startsWith('AUTH_') && <Link to={signInPath(`/trade-plans/${id}`)}>{t('login')}</Link>}
        <button onClick={() => retry(value => value + 1)}>{t('retry')}</button>
        <Link to="/trade-plans">{c.back}</Link>
      </>
    )
  return (
    <section className="plan-page">
      <Link to="/trade-plans">{c.back}</Link>
      <header className="plan-header">
        <div>
          <h1>{id ? `${c.edit} · ${plan?.symbol}` : c.new}</h1>
          <p className="lede">{c.hint}</p>
        </div>
      </header>
      {restorable && (
        <div className="plan-draft-restore" role="status">
          <span>{c.restore}</span>
          <div className="actions">
            <button type="button" onClick={() => applyDraft(restorable)}>
              {c.useDraft}
            </button>
            <button type="button" className="secondary" onClick={discardDraft}>
              {c.discardDraft}
            </button>
          </div>
        </div>
      )}
      {prefillConflict && (
        <div className="plan-draft-restore" role="status">
          <p>{c.draftConflict}</p>
          <div className="actions">
            <button type="button" onClick={() => applyDraft(prefillConflict.draft)}>
              {c.useDraft}
            </button>
            <button type="button" className="secondary" onClick={() => applyPrefill(prefillConflict.prefill)}>
              {c.usePrefill}
            </button>
          </div>
        </div>
      )}
      {selectedDiary?.id && (
        <p className="muted">
          <Link to={`/diaries/${selectedDiary.id}`}>
            {c.read}: {selectedDiary.title} · {selectedDiary.date}
          </Link>
        </p>
      )}
      <form
        className="plan-form"
        onSubmit={event => {
          event.preventDefault()
          void save()
        }}
        onKeyDown={event => onFormSubmitShortcut(event, pending || !routeReady)}
      >
        <fieldset disabled={pending || !routeReady}>
          <legend>{c.basic}</legend>
          <div className="plan-grid">
            {input('symbol')}
            <label>
              {c.status}
              <select
                aria-label={c.status}
                value={form.status}
                onChange={event => change('status', event.target.value)}
              >
                {TRADE_PLAN_STATUSES.map(status => (
                  <option key={status} value={status}>
                    {c[status]}
                  </option>
                ))}
              </select>
            </label>
            {input('setupType')}
          </div>
        </fieldset>
        <fieldset disabled={pending || !routeReady}>
          <legend>{c.prices}</legend>
          <p className="muted">{c.precision}</p>
          <div className="plan-grid">
            {(
              ['entryPrice', 'entryZoneLow', 'entryZoneHigh', 'stopLoss', 'targetPrice', 'maxPositionSize'] as const
            ).map(key => input(key))}
          </div>
          {(() => {
            const metrics = computeTradePlanMetrics(form)
            const sym = form.symbol.trim().toUpperCase()
            const hasMetrics =
              metrics.stopLossPct !== null || metrics.targetPct !== null || metrics.riskRewardRatio !== null
            return (
              <>
                {hasMetrics && (
                  <div className="ledger" role="region" aria-label={c.metricsTitle}>
                    <div className="ledger-row">
                      <span>{c.stopLossPct}</span>
                      <span className={`figure ${marketClass(metrics.stopLossPct)}`}>
                        {formatSignedPercent(locale, metrics.stopLossPct)}
                      </span>
                    </div>
                    <div className="ledger-row">
                      <span>{c.targetPct}</span>
                      <span className={`figure ${marketClass(metrics.targetPct)}`}>
                        {formatSignedPercent(locale, metrics.targetPct)}
                      </span>
                    </div>
                    <div className="ledger-row">
                      <span>{c.riskReward}</span>
                      <span className="figure">
                        {metrics.riskRewardRatio !== null
                          ? `${c.ratioPrefix} ${formatAmount(locale, metrics.riskRewardRatio)}`
                          : '—'}
                      </span>
                    </div>
                  </div>
                )}
                {sym && (
                  <div className="actions">
                    {form.stopLoss.trim() && (
                      <Link
                        className="inline-link"
                        to={`/stocks/alerts?symbol=${encodeURIComponent(sym)}&type=PRICE_BELOW&threshold=${encodeURIComponent(form.stopLoss.trim())}&message=${encodeURIComponent(c.stopLoss)}`}
                      >
                        {c.setStopAlert}
                      </Link>
                    )}
                    {form.targetPrice.trim() && (
                      <Link
                        className="inline-link"
                        to={`/stocks/alerts?symbol=${encodeURIComponent(sym)}&type=PRICE_ABOVE&threshold=${encodeURIComponent(form.targetPrice.trim())}&message=${encodeURIComponent(c.targetPrice)}`}
                      >
                        {c.setTargetAlert}
                      </Link>
                    )}
                    <button
                      type="button"
                      className="secondary button-compact"
                      onClick={() => {
                        try {
                          sessionStorage.setItem(
                            'diary-full-handoff',
                            JSON.stringify({
                              stockSymbols: sym,
                              thesis: form.notes.trim() || form.setupType.trim() || undefined,
                              transactions: [
                                {
                                  type: 'BUY',
                                  symbol: sym,
                                  price: form.entryPrice.trim() || undefined,
                                },
                              ],
                            }),
                          )
                        } catch {
                          /* Handoff storage is optional; URL query still prefills symbol and opens transactions. */
                        }
                        navigate(`/diaries/new?symbol=${encodeURIComponent(sym)}&source=company&open=transactions`)
                      }}
                    >
                      {c.logTradeDiary}
                    </button>
                  </div>
                )}
              </>
            )
          })()}
        </fieldset>
        <fieldset disabled={pending || !routeReady}>
          <legend>{c.context}</legend>
          <div className="plan-grid">
            <div className="plan-wide">
              <label>{c.diaryId}</label>
              <DiaryPicker
                value={selectedDiary}
                onChange={diary => {
                  setSelectedDiary(diary)
                  change('diaryId', diary?.id ?? '')
                }}
              />
            </div>
            {input('invalidationCondition', true)}
            {input('notes', true)}
          </div>
        </fieldset>
        <FailureNotice focusField failure={error} id="plan-error" />
        {error?.code?.startsWith('AUTH_') && (
          <Link to={signInPath(id ? `/trade-plans/${id}` : '/trade-plans/new')}>{t('login')}</Link>
        )}
        <p className="plan-save-status" role="status">
          {pending ? c.saving : saved ? c.saved : dirty ? c.notSaved : ''}
          {!pending && !saved && draftStatus === 'saved' ? ` · ${c.localSaved}` : ''}
          {!pending && !saved && draftStatus === 'unavailable' ? ` · ${c.draftUnavailable}` : ''}
        </p>
        <footer className="plan-actions">
          <ActionButton pending={pending} disabled={!routeReady}>
            {c.save}
          </ActionButton>
          {id && (
            <button
              className="danger-button"
              type="button"
              disabled={pending || !routeReady}
              onClick={() => void remove()}
            >
              {c.delete}
            </button>
          )}
        </footer>
      </form>
      {plan && <ExecutionComparison plan={plan} c={c} locale={locale} t={t} />}
    </section>
  )
}
