import { useCallback, useEffect, useRef, useState } from 'react'
import type { z } from 'zod'
import {
  tradePlanExecutionBaselineHistoryResponseSchema,
  tradePlanExecutionCandidatesResponseSchema,
  tradePlanExecutionComparisonSchema,
  type TradePlanExecutionBaseline,
  type TradePlanExecutionCandidate,
  type TradePlanExecutionComparison,
} from '@diary/contracts/trade-plan-execution'
import type { TradePlanResponse } from '@diary/contracts/trade-plan'
import { ActionButton, Disclosure, DisclosureSummary } from '../../ui'
import { api } from '../../api-client'
import { apiFailure, FailureNotice, type Failure } from '../../api-error'
import { planCopy } from '../../trade-plan-copy'
import {
  formatAmount,
  formatDay,
  formatInstantUtc,
  formatQuantity,
  formatSignedAmount,
  formatSignedPercent,
} from '../../market-display'

type RequestResult<T> = { response: Response; data: T | null; failure: Failure | null }
type PlanCopy = (typeof planCopy)[keyof typeof planCopy]
type Translate = (key: 'loading' | 'retry') => string

async function toApiResult<T>(
  result: Promise<{ data?: unknown; error?: unknown; response: Response }>,
  schema: z.ZodType<T>,
  fallback: string,
): Promise<RequestResult<T>> {
  try {
    const { data, error, response } = await result
    if (!response.ok) return { response, data: null, failure: apiFailure(error ?? data, fallback) }
    const parsed = schema.safeParse(data)
    if (!parsed.success)
      return { response, data: null, failure: { message: fallback, code: 'SYS_VALIDATION_ERROR', fields: [] } }
    return { response, data: parsed.data, failure: null }
  } catch {
    return { response: Response.error(), data: null, failure: apiFailure(null, fallback) }
  }
}

function statusText(c: PlanCopy, status: TradePlanExecutionComparison['comparisonStatus']) {
  if (status === 'ready') return c.executionReady
  if (status === 'outdated') return c.executionOutdated
  if (status === 'conflict') return c.executionConflict
  if (status === 'unavailable') return c.executionUnavailable
  return c.executionUnconfirmed
}

function zoneText(c: PlanCopy, relation: TradePlanExecutionComparison['entryZoneRelation']) {
  if (relation === 'inside') return c.executionInside
  if (relation === 'below') return c.executionBelow
  if (relation === 'above') return c.executionAbove
  return c.executionUnavailableValue
}

function dateTime(value: string, locale: string) {
  const formatted = formatInstantUtc(locale, value)
  return formatted === '—' ? value : formatted
}

function executionDraftChanged(draft: {
  selectedIds: string[]
  removedRelationIds: string[]
  reason: string
  comparison: TradePlanExecutionComparison | null
}) {
  if (!draft.comparison) return false
  return (
    [...draft.selectedIds].sort().join(',') !==
      draft.comparison.selectedTransactions
        .flatMap(row => (row.transactionId ? [row.transactionId] : []))
        .sort()
        .join(',') ||
    draft.removedRelationIds.length > 0 ||
    draft.reason !== (draft.comparison.deviationReason ?? '')
  )
}

export function ExecutionComparison({
  plan,
  c,
  locale,
  t,
}: {
  plan: TradePlanResponse
  c: PlanCopy
  locale: string
  t: Translate
}) {
  // Copy is presentation-only: a locale change must not abort execution reads.
  const copyRef = useRef(c)
  useEffect(() => {
    copyRef.current = c
  }, [c])
  const amount = (value: string | number | null | undefined) => formatAmount(locale, value)
  const quantity = (value: string | number | null | undefined) => formatQuantity(locale, value)
  // A baseline snapshot can predate a field, and "Unavailable" says something the
  // em dash does not: the comparison itself cannot be made.
  const price = (value: string | number | null | undefined) =>
    value == null ? c.executionUnavailableValue : amount(value)
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [expanded, setExpanded] = useState(true)
  const [comparison, setComparison] = useState<TradePlanExecutionComparison | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [historyPage, setHistoryPage] = useState(1)
  const [history, setHistory] = useState<TradePlanExecutionBaseline[]>([])
  const [historyPagination, setHistoryPagination] = useState<{
    page: number
    limit: number
    total: number
    totalPages: number
  } | null>(null)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState(false)
  const [historyAttempt, setHistoryAttempt] = useState(0)
  const [candidates, setCandidates] = useState<TradePlanExecutionCandidate[]>([])
  const [candidatePage, setCandidatePage] = useState(1)
  const [candidatePagination, setCandidatePagination] = useState<{
    page: number
    limit: number
    total: number
    totalPages: number
  } | null>(null)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [removedRelationIds, setRemovedRelationIds] = useState<string[]>([])
  const [reason, setReason] = useState('')
  const [loading, setLoading] = useState(false)
  const [pending, setPending] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const pickerSnapshot = useRef<{ selectedIds: string[]; removedRelationIds: string[] } | null>(null)
  const [error, setError] = useState<Failure | null>(null)
  const [notice, setNotice] = useState('')
  const acceptedRevision = useRef(-1)
  const acceptComparison = useCallback((next: TradePlanExecutionComparison) => {
    const revision = next.executionRevision ?? -1
    if (revision < acceptedRevision.current) return false
    acceptedRevision.current = revision
    setComparison(next)
    return true
  }, [])
  const draft = useRef({ selectedIds, removedRelationIds, reason, comparison })
  useEffect(() => {
    draft.current = { selectedIds, removedRelationIds, reason, comparison }
  }, [selectedIds, removedRelationIds, reason, comparison])

  const loadComparison = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true)
      setError(null)
      const result = await toApiResult<TradePlanExecutionComparison>(
        api.GET('/api/trade-plans/{id}/execution', { params: { path: { id: plan.id } }, signal }),
        tradePlanExecutionComparisonSchema,
        copyRef.current.executionLoadFailed,
      )
      if (signal?.aborted) return
      if (result.data) {
        const preserveDraft = executionDraftChanged(draft.current)
        if (!acceptComparison(result.data)) {
          setLoading(false)
          return
        }
        setHistory(result.data.baselineHistory)
        setHistoryPage(1)
        setHistoryPagination(null)
        if (!preserveDraft) {
          setSelectedIds(
            result.data.selectedTransactions.flatMap(transaction =>
              transaction.transactionId ? [transaction.transactionId] : [],
            ),
          )
          setRemovedRelationIds([])
          setReason(result.data.deviationReason ?? '')
        }
      } else if (result.failure) setError(result.failure)
      setLoading(false)
    },
    [plan.id, plan.updatedAt, acceptComparison],
  )

  useEffect(() => {
    if (!expanded) return
    const controller = new AbortController()
    void loadComparison(controller.signal)
    return () => controller.abort()
  }, [expanded, loadComparison])

  useEffect(() => {
    if (!historyOpen) return
    const controller = new AbortController()
    setHistoryLoading(true)
    setHistoryError(false)
    void toApiResult<z.infer<typeof tradePlanExecutionBaselineHistoryResponseSchema>>(
      api.GET('/api/trade-plans/{id}/execution-baselines', {
        params: { path: { id: plan.id }, query: { page: historyPage, limit: 20 } },
        signal: controller.signal,
      }),
      tradePlanExecutionBaselineHistoryResponseSchema,
      copyRef.current.executionLoadFailed,
    ).then(result => {
      if (controller.signal.aborted) return
      if (result.data) {
        setHistory(result.data.data)
        setHistoryPagination(result.data.pagination)
      } else if (result.failure) setHistoryError(true)
      if (!controller.signal.aborted) setHistoryLoading(false)
    })
    return () => controller.abort()
  }, [historyOpen, historyPage, historyAttempt, plan.id, comparison?.baseline?.version])

  useEffect(() => {
    if (pickerOpen) {
      if (!dialog.current?.open) dialog.current?.showModal()
      const controller = new AbortController()
      void toApiResult<z.infer<typeof tradePlanExecutionCandidatesResponseSchema>>(
        api.GET('/api/trade-plans/{id}/execution-candidates', {
          params: { path: { id: plan.id }, query: { page: candidatePage, limit: 20 } },
          signal: controller.signal,
        }),
        tradePlanExecutionCandidatesResponseSchema,
        copyRef.current.executionLoadFailed,
      ).then(result => {
        if (controller.signal.aborted) return
        if (result.data) {
          setCandidates(result.data.data)
          setCandidatePagination(result.data.pagination)
        } else if (result.failure) setError(result.failure)
      })
      return () => controller.abort()
    }
    if (dialog.current?.open) dialog.current.close()
    trigger.current?.focus()
  }, [pickerOpen, candidatePage, plan.id])

  async function confirmBaseline() {
    setPending(true)
    setError(null)
    setNotice('')
    const result = await toApiResult<TradePlanExecutionComparison>(
      api.POST('/api/trade-plans/{id}/execution-baseline', {
        params: { path: { id: plan.id } },
        body: {
          expectedPlanUpdatedAt: plan.updatedAt,
          expectedBaselineVersion: comparison?.baseline?.version ?? null,
          expectedExecutionRevision: comparison?.executionRevision ?? null,
        },
      }),
      tradePlanExecutionComparisonSchema,
      c.executionBaselineFailed,
    )
    if (result.data && acceptComparison(result.data)) {
      setHistory(result.data.baselineHistory)
      setHistoryPage(1)
      setHistoryPagination(null)
      if (!executionDraftChanged(draft.current)) {
        setSelectedIds(
          result.data.selectedTransactions.flatMap(transaction =>
            transaction.transactionId ? [transaction.transactionId] : [],
          ),
        )
        setRemovedRelationIds([])
      }
      setNotice(result.data.comparisonStatus === 'unavailable' ? c.executionBaselineConfirmed : c.executionReady)
    } else if (result.failure) setError(result.failure)
    setPending(false)
  }

  async function saveSelection() {
    const uniqueIds = [...new Set(selectedIds)]
    if (!comparison?.baseline || comparison.executionRevision === null) return
    setPending(true)
    setError(null)
    setNotice('')
    const result = await toApiResult<TradePlanExecutionComparison>(
      api.PUT('/api/trade-plans/{id}/execution', {
        params: { path: { id: plan.id } },
        body: {
          transactionIds: uniqueIds,
          removeRelationIds: removedRelationIds,
          deviationReason: reason.trim() || null,
          baselineVersion: comparison.baseline.version,
          expectedExecutionRevision: comparison.executionRevision,
        },
      }),
      tradePlanExecutionComparisonSchema,
      c.executionLoadFailed,
    )
    if (result.data && acceptComparison(result.data)) {
      setSelectedIds(
        result.data.selectedTransactions.flatMap(transaction =>
          transaction.transactionId ? [transaction.transactionId] : [],
        ),
      )
      setRemovedRelationIds([])
      setReason(result.data.deviationReason ?? '')
      setNotice(c.executionSaved)
      setPickerOpen(false)
    } else if (result.failure) setError(result.failure)
    setPending(false)
  }

  function openPicker() {
    pickerSnapshot.current = { selectedIds: [...selectedIds], removedRelationIds: [...removedRelationIds] }
    setCandidatePage(1)
    setPickerOpen(true)
  }

  function cancelPicker() {
    if (pickerSnapshot.current) {
      setSelectedIds(pickerSnapshot.current.selectedIds)
      setRemovedRelationIds(pickerSnapshot.current.removedRelationIds)
      pickerSnapshot.current = null
    }
    setPickerOpen(false)
  }

  function confirmPicker() {
    pickerSnapshot.current = null
    setPickerOpen(false)
  }

  function toggleCandidate(candidate: TradePlanExecutionCandidate) {
    if (candidate.linkedPlanId && candidate.linkedPlanId !== plan.id) return
    if (!selectedIds.includes(candidate.id)) {
      const relation = selectedRows.find(row => row.transactionId === candidate.id)
      if (relation) setRemovedRelationIds(ids => ids.filter(id => id !== relation.relationId))
    }
    setSelectedIds(current =>
      current.includes(candidate.id) ? current.filter(id => id !== candidate.id) : [...current, candidate.id],
    )
  }

  function removeSelected(transactionId: string) {
    setSelectedIds(current => current.filter(id => id !== transactionId))
  }

  function removeRelation(relationId: string, transactionId: string | null) {
    if (transactionId) removeSelected(transactionId)
    setRemovedRelationIds(current => (current.includes(relationId) ? current : [...current, relationId]))
  }

  const selectedRows = comparison?.selectedTransactions ?? []
  const selectionChanged = executionDraftChanged({ selectedIds, removedRelationIds, reason, comparison })
  // Before a transaction is chosen there is nothing to compare, so the region
  // says what to do instead of rendering five boxes that all read "Unavailable".
  const nothingSelected = selectedRows.length === 0 && selectedIds.length === 0

  return (
    <section className="plan-execution" aria-labelledby="plan-execution-title">
      <Disclosure open={expanded} onToggle={event => setExpanded(event.currentTarget.open)}>
        <DisclosureSummary id="plan-execution-title">{c.executionTitle}</DisclosureSummary>
        <p className="muted">{c.executionHint}</p>
        {loading && <p role="status">{t('loading')}</p>}
        {error && <FailureNotice failure={error} id="execution-error" />}
        {comparison && (
          <>
            <p className="execution-status" role="status">
              <span className="execution-status-label">{c.executionStatusLabel}</span>
              <span className={`badge ${comparison.comparisonStatus === 'ready' ? 'badge-info' : 'badge-warn'}`}>
                {statusText(c, comparison.comparisonStatus)}
              </span>
            </p>
            {comparison.baseline && (
              <p className="muted">
                {c.executionVersion} {comparison.baseline.version} · {c.executionAt}{' '}
                {dateTime(comparison.baseline.confirmedAt, locale)}
                {comparison.baselineStatus === 'outdated' ? ` · ${c.executionOutdated}` : ''}
                {comparison.comparisonTiming === 'retrospective'
                  ? ` · ${c.executionTimingRetrospective}`
                  : comparison.comparisonTiming === 'unknown'
                    ? ` · ${c.executionTimingUnknown}`
                    : ''}
              </p>
            )}
            {(!comparison.baseline || comparison.baselineStatus === 'outdated') && (
              <ActionButton
                type="button"
                className="secondary"
                pending={pending}
                onClick={() => void confirmBaseline()}
              >
                {comparison.baseline ? c.executionConfirmNewVersion : c.executionConfirm}
              </ActionButton>
            )}
            {history.length > 0 && (
              <Disclosure
                className="execution-history"
                onToggle={event => {
                  setHistoryOpen(event.currentTarget.open)
                  if (event.currentTarget.open) setHistoryPage(1)
                }}
              >
                <DisclosureSummary>{c.executionHistory}</DisclosureSummary>
                {historyLoading && <p role="status">{t('loading')}</p>}
                {historyError && (
                  <>
                    <p role="status">{c.executionLoadFailed}</p>
                    <button type="button" className="secondary" onClick={() => setHistoryAttempt(value => value + 1)}>
                      {t('retry')}
                    </button>
                  </>
                )}
                <ul>
                  {history.map(item => (
                    <li key={item.id}>
                      <strong>
                        {c.executionVersion} {item.version}
                      </strong>{' '}
                      · {dateTime(item.confirmedAt, locale)} · {c.symbol} {item.snapshot.symbol} · {c.setupType}{' '}
                      {item.snapshot.setupType ?? c.executionUnavailableValue} · {c.executionBaselineEntry}{' '}
                      {price(item.snapshot.entryPrice)} · {c.executionBaselineZone}{' '}
                      {[item.snapshot.entryZoneLow, item.snapshot.entryZoneHigh]
                        .filter(Boolean)
                        .map(bound => amount(bound))
                        .join(' – ') || c.executionUnavailableValue}{' '}
                      · {c.stopLoss} {price(item.snapshot.stopLoss)} · {c.targetPrice}{' '}
                      {price(item.snapshot.targetPrice)} · {c.maxPositionSize} {price(item.snapshot.maxPositionSize)} ·{' '}
                      {c.invalidationCondition} {item.snapshot.invalidationCondition ?? c.executionUnavailableValue}
                      {item.id === comparison.baseline?.id && ` · ${c.executionCurrent}`}
                    </li>
                  ))}
                </ul>
                {historyPagination && historyPagination.totalPages > 1 && (
                  <nav className="plan-pagination" aria-label={c.executionHistory}>
                    <button
                      type="button"
                      className="secondary"
                      disabled={historyPage <= 1}
                      onClick={() => setHistoryPage(value => value - 1)}
                    >
                      {c.previous}
                    </button>
                    <span>
                      {c.pickerPage} {historyPage} / {historyPagination.totalPages}
                    </span>
                    <button
                      type="button"
                      className="secondary"
                      disabled={historyPage >= historyPagination.totalPages}
                      onClick={() => setHistoryPage(value => value + 1)}
                    >
                      {c.next}
                    </button>
                  </nav>
                )}
              </Disclosure>
            )}
            {comparison.baseline && (
              <dl className="execution-snapshot">
                <div>
                  <dt>{c.symbol}</dt>
                  <dd>{comparison.baseline.snapshot.symbol}</dd>
                  <dd className="muted">
                    {c.executionCurrentPlan}: {comparison.planSnapshot?.symbol ?? c.executionUnavailableValue}
                  </dd>
                </div>
                <div>
                  <dt>{c.setupType}</dt>
                  <dd>{comparison.baseline.snapshot.setupType ?? c.executionUnavailableValue}</dd>
                  <dd className="muted">
                    {c.executionCurrentPlan}: {comparison.planSnapshot?.setupType ?? c.executionUnavailableValue}
                  </dd>
                </div>
                <div>
                  <dt>{c.executionBaselineEntry}</dt>
                  <dd>{comparison.baseline.snapshot.entryPrice ?? c.executionUnavailableValue}</dd>
                  <dd className="muted">
                    {c.executionCurrentPlan}: {comparison.planSnapshot?.entryPrice ?? c.executionUnavailableValue}
                  </dd>
                </div>
                <div>
                  <dt>{c.executionBaselineZone}</dt>
                  <dd>
                    {[comparison.baseline.snapshot.entryZoneLow, comparison.baseline.snapshot.entryZoneHigh]
                      .filter(Boolean)
                      .join(' – ') || c.executionUnavailableValue}
                  </dd>
                  <dd className="muted">
                    {c.executionCurrentPlan}:{' '}
                    {[comparison.planSnapshot?.entryZoneLow, comparison.planSnapshot?.entryZoneHigh]
                      .filter(Boolean)
                      .join(' – ') || c.executionUnavailableValue}
                  </dd>
                </div>
                <div>
                  <dt>{c.invalidationCondition}</dt>
                  <dd>{comparison.baseline.snapshot.invalidationCondition ?? c.executionUnavailableValue}</dd>
                  <dd className="muted">
                    {c.executionCurrentPlan}:{' '}
                    {comparison.planSnapshot?.invalidationCondition ?? c.executionUnavailableValue}
                  </dd>
                </div>
              </dl>
            )}
            <p className="muted execution-scope">
              {c.executionScopeUnknown} · {c.executionUnitUnknown}
            </p>
            {nothingSelected ? (
              <div className="empty-state">
                <p>{c.executionNoTransactions}</p>
                <button
                  ref={trigger}
                  type="button"
                  className="secondary"
                  disabled={pending || !comparison.baseline}
                  onClick={openPicker}
                >
                  {c.executionSelect}
                </button>
                {!comparison.baseline && <p className="muted">{c.executionNeedBaseline}</p>}
              </div>
            ) : (
              <div className="execution-actions">
                <button
                  ref={trigger}
                  type="button"
                  className="secondary"
                  disabled={pending || !comparison.baseline}
                  onClick={openPicker}
                >
                  {c.executionSelect}
                </button>
              </div>
            )}
            {selectionChanged && (
              <p role="status">
                {c.executionPending} · {c.executionSelected}: {selectedIds.length}
              </p>
            )}
            {selectedRows.length > 0 && (
              <ul className="execution-selected-list">
                {selectedRows.map(transaction => (
                  <li key={transaction.relationId} data-status={transaction.selectionStatus}>
                    <div className="execution-selected-heading">
                      <strong>
                        {transaction.type} · {quantity(transaction.quantity)} @ {amount(transaction.price)}
                      </strong>
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => removeRelation(transaction.relationId, transaction.transactionId)}
                      >
                        {c.executionRemove}
                      </button>
                    </div>
                    <time dateTime={transaction.tradeDate}>{dateTime(transaction.tradeDate, locale)}</time>
                    {transaction.selectionStatus === 'missing' && (
                      <p className="muted">
                        {c.executionMissing}: {transaction.snapshot.symbol} · {transaction.snapshot.type} ·{' '}
                        {quantity(transaction.snapshot.quantity)} @ {amount(transaction.snapshot.price)} ·{' '}
                        {dateTime(transaction.snapshot.tradeDate, locale)}
                      </p>
                    )}
                    {transaction.selectionStatus === 'changed' && transaction.current && (
                      <p className="muted">
                        {c.executionChanged}:{' '}
                        {transaction.snapshot.symbol !== transaction.current.symbol &&
                          `${c.symbol} ${transaction.snapshot.symbol} → ${transaction.current.symbol} · `}
                        {transaction.snapshot.type !== transaction.current.type &&
                          `${c.executionType} ${transaction.snapshot.type} → ${transaction.current.type} · `}
                        {transaction.snapshot.price !== transaction.current.price &&
                          `${c.entryPrice} ${amount(transaction.snapshot.price)} → ${amount(transaction.current.price)} · `}
                        {transaction.snapshot.quantity !== transaction.current.quantity &&
                          `${c.executionQuantity} ${quantity(transaction.snapshot.quantity)} → ${quantity(transaction.current.quantity)} · `}
                        {transaction.snapshot.tradeDate !== transaction.current.tradeDate &&
                          `${c.executionAt} ${dateTime(transaction.snapshot.tradeDate, locale)} → ${dateTime(transaction.current.tradeDate, locale)}`}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {!nothingSelected && (
              <dl className="ledger execution-values">
                <div className="ledger-row">
                  <dt>{c.executionQuantity}</dt>
                  <dd>
                    {comparison.buyQuantity == null ? c.executionUnavailableValue : quantity(comparison.buyQuantity)}
                  </dd>
                </div>
                <div className="ledger-row">
                  <dt>{c.executionAverage}</dt>
                  <dd>{price(comparison.averageExecutionPrice)}</dd>
                </div>
                <div className="ledger-row execution-row-text">
                  <dt>{c.executionZone}</dt>
                  <dd>{zoneText(c, comparison.entryZoneRelation)}</dd>
                </div>
                <div className="ledger-row ledger-row-total">
                  <dt>{c.executionDelta}</dt>
                  <dd>
                    {comparison.entryPriceDelta == null
                      ? c.executionUnavailableValue
                      : formatSignedAmount(locale, comparison.entryPriceDelta)}
                  </dd>
                </div>
                <div className="ledger-row">
                  <dt>{c.executionDeltaPercent}</dt>
                  <dd>
                    {comparison.entryPriceDeltaPercent == null
                      ? c.executionUnavailableValue
                      : formatSignedPercent(locale, comparison.entryPriceDeltaPercent)}
                  </dd>
                </div>
              </dl>
            )}
            <label className="plan-wide execution-reason">
              {c.executionReason}
              <textarea
                rows={3}
                maxLength={2000}
                value={reason}
                placeholder={c.executionReasonHint}
                onChange={event => setReason(event.target.value)}
              />
            </label>
            <div className="execution-commit">
              <p className="muted">{c.executionSaveScope}</p>
              <div className="actions">
                <ActionButton
                  type="button"
                  className="secondary"
                  pending={pending}
                  disabled={!comparison.baseline || comparison.executionRevision === null}
                  onClick={() => void saveSelection()}
                >
                  {c.executionSave}
                </ActionButton>
                {!pending && (!comparison.baseline || comparison.executionRevision === null) && (
                  <span className="muted">{c.executionNeedBaseline}</span>
                )}
              </div>
            </div>
            {notice && <p role="status">{notice}</p>}
          </>
        )}
      </Disclosure>
      <dialog
        ref={dialog}
        className="plan-dialog"
        aria-labelledby="execution-picker-title"
        onCancel={event => {
          event.preventDefault()
          cancelPicker()
        }}
      >
        <header className="plan-dialog-header">
          <h2 id="execution-picker-title">{c.executionCandidates}</h2>
          <button type="button" className="secondary" onClick={cancelPicker}>
            {c.executionClose}
          </button>
        </header>
        {candidates.length === 0 ? (
          <p role="status">{c.executionNoCandidates}</p>
        ) : (
          <ul className="picker-list execution-picker-list">
            {candidates.map(candidate => {
              const disabled = Boolean(candidate.linkedPlanId && candidate.linkedPlanId !== plan.id)
              return (
                <li key={candidate.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(candidate.id)}
                      disabled={disabled}
                      onChange={() => toggleCandidate(candidate)}
                    />
                    <span>
                      <strong>
                        {candidate.type} · {amount(candidate.price)}
                      </strong>
                      <time dateTime={candidate.tradeDate}>{formatDay(candidate.tradeDate)}</time>
                      <span className="muted">{quantity(candidate.quantity)}</span>
                      {disabled && <span className="muted">{c.executionConflict}</span>}
                    </span>
                  </label>
                </li>
              )
            })}
          </ul>
        )}
        {candidatePagination && candidatePagination.totalPages > 1 && (
          <nav className="plan-pagination" aria-label={c.executionCandidates}>
            <button
              type="button"
              className="secondary"
              disabled={candidatePage <= 1}
              onClick={() => setCandidatePage(value => value - 1)}
            >
              {c.previous}
            </button>
            <span>
              {c.pickerPage} {candidatePage} / {candidatePagination.totalPages}
            </span>
            <button
              type="button"
              className="secondary"
              disabled={candidatePage >= candidatePagination.totalPages}
              onClick={() => setCandidatePage(value => value + 1)}
            >
              {c.next}
            </button>
          </nav>
        )}
        <footer className="plan-dialog-footer">
          <button type="button" className="secondary" onClick={cancelPicker}>
            {c.pickerCancel}
          </button>
          <button type="button" onClick={confirmPicker}>
            {c.pickerSelect}
          </button>
        </footer>
      </dialog>
    </section>
  )
}
