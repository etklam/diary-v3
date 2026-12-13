import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import {
  marketRotationMonitorResponseSchema,
  type MarketRotationMonitorResponse,
} from '@diary/contracts/rotation-monitor'
import {
  marketStateHistoryResponseSchema,
  marketStateSnapshotSchema,
  type MarketStateHistoryItem,
  type MarketStateSnapshot,
} from '@diary/contracts/market-state'
import {
  filterAndSortRotationRows,
  type RotationFilterKey,
  type RotationSortField,
  type RotationSortOrder,
} from '@diary/domain/market-rotation/view'
import { api, useUi } from '../ui'
import { apiFailure, FailureNotice, type Failure } from '../api-error'
import { ToolShell, toolByHref } from '../tool-shell'
import './market-rotation.css'
import { publicPageMeta } from '../route-meta'
import { copy, scopes, type Scope } from '../features/market-rotation/copy'
import { copyTable, exportCsv, exportPng, type RotationExportContext } from '../features/market-rotation/export'
import { localizedSummary } from '../features/market-rotation/format'
import { MarketStateHistory } from '../features/market-rotation/market-state-history'
import { MarketStateSummary } from '../features/market-rotation/market-state-summary'
import { RotationTable } from '../features/market-rotation/rotation-table'

export const meta = publicPageMeta('/tools/market-rotation')

export default function MarketRotation() {
  const { locale, t } = useUi()
  const c = copy[locale]
  const [params, setParams] = useSearchParams()
  const scopeParam = params.get('scope')
  const scope: Scope = scopes.includes(scopeParam as Scope) ? (scopeParam as Scope) : 'sectors'
  const [data, setData] = useState<MarketRotationMonitorResponse | null>(null)
  const [state, setState] = useState<MarketStateSnapshot | null>(null)
  const [stateLoading, setStateLoading] = useState(true)
  const [history, setHistory] = useState<MarketStateHistoryItem[]>([])
  const [historyLoading, setHistoryLoading] = useState(true)
  const [historyDays, setHistoryDays] = useState(30)
  const [stateError, setStateError] = useState<Failure | null>(null)
  const [historyError, setHistoryError] = useState<Failure | null>(null)
  const [error, setError] = useState<Failure | null>(null)
  const [filter, setFilter] = useState<RotationFilterKey>('all')
  const [sortField, setSortField] = useState<RotationSortField>('rotationRank')
  const [sortOrder, setSortOrder] = useState<RotationSortOrder>('asc')
  const [copyStatus, setCopyStatus] = useState<string | null>(null)
  const [copyText, setCopyText] = useState('')
  const [attempt, retry] = useState(0)
  const messages = useRef({ c, t })
  messages.current = { c, t }

  useEffect(() => {
    const controller = new AbortController()
    setData(null)
    setState(null)
    setError(null)
    setStateError(null)
    setStateLoading(true)
    api
      .GET('/api/market/rotation-monitor', { params: { query: { scope } }, signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted) return
        const parsed = marketRotationMonitorResponseSchema.safeParse(result.data)
        if (result.response.ok && parsed.success) setData(parsed.data)
        else setError(apiFailure(result.error, messages.current.t('failed')))
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(apiFailure(null, messages.current.t('connection')))
      })
    api
      .GET('/api/market/state/snapshot', { signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted) return
        const parsed = marketStateSnapshotSchema.safeParse(result.data)
        if (result.response.ok && parsed.success) setState(parsed.data)
        else if (result.response.status !== 404) setStateError(apiFailure(result.error, messages.current.t('failed')))
      })
      .catch(() => {
        if (!controller.signal.aborted) setStateError(apiFailure(null, messages.current.t('connection')))
      })
      .finally(() => {
        if (!controller.signal.aborted) setStateLoading(false)
      })
    return () => controller.abort()
  }, [scope, attempt])

  useEffect(() => {
    const controller = new AbortController()
    setHistory([])
    setHistoryError(null)
    setHistoryLoading(true)
    api
      .GET('/api/market/state/history', { params: { query: { days: historyDays } }, signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted) return
        const parsed = marketStateHistoryResponseSchema.safeParse(result.data)
        if (result.response.ok && parsed.success) setHistory(parsed.data)
        else setHistoryError(apiFailure(result.error, messages.current.t('failed')))
      })
      .catch(() => {
        if (!controller.signal.aborted) setHistoryError(apiFailure(null, messages.current.t('connection')))
      })
      .finally(() => {
        if (!controller.signal.aborted) setHistoryLoading(false)
      })
    return () => controller.abort()
  }, [attempt, historyDays])

  function changeScope(value: Scope) {
    setFilter('all')
    setParams(value === 'sectors' ? {} : { scope: value })
  }

  function changeSort(field: RotationSortField) {
    if (sortField === field) {
      setSortOrder(value => (value === 'asc' ? 'desc' : 'asc'))
      return
    }
    setSortField(field)
    setSortOrder(field === 'symbol' || field === 'sectorName' || field === 'rotationRank' ? 'asc' : 'desc')
  }

  const summaryText = data ? localizedSummary(data, c, locale) : ''
  const filteredRows = data ? filterAndSortRotationRows(data.rows, filter, sortField, sortOrder) : []

  function exportContext(): RotationExportContext | null {
    return data ? { data, filteredRows, locale, c, summaryText, filter, sortField, sortOrder } : null
  }

  function handleExportCsv() {
    const context = exportContext()
    if (context) setCopyStatus(exportCsv(context))
  }

  function handleCopyTable() {
    const context = exportContext()
    if (!context) return
    void copyTable(context).then(({ status, text }) => {
      setCopyStatus(status)
      setCopyText(text)
    })
  }

  function handleExportPng() {
    const context = exportContext()
    if (context) void exportPng(context).then(setCopyStatus)
  }

  return (
    <section className="rotation-page">
      <ToolShell
        tool={toolByHref('/tools/market-rotation')}
        title={c.title}
        intro={c.intro}
        actions={
          <label>
            {c.scope}
            <select aria-label={c.scope} value={scope} onChange={event => changeScope(event.target.value as Scope)}>
              {scopes.map(value => (
                <option key={value} value={value}>
                  {c[value]}
                </option>
              ))}
            </select>
          </label>
        }
      />
      {error ? (
        error.code === 'SYS_NOT_FOUND' ? (
          <>
            <p role="status">{c.empty}</p>
            <button onClick={() => retry(value => value + 1)}>{t('retry')}</button>
          </>
        ) : (
          <>
            <FailureNotice failure={error} />
            <button onClick={() => retry(value => value + 1)}>{t('retry')}</button>
          </>
        )
      ) : !data ? (
        <p role="status">{t('loading')}</p>
      ) : (
        <>
          <MarketStateSummary
            copy={c}
            locale={locale}
            t={t}
            data={data}
            state={state}
            stateLoading={stateLoading}
            stateError={stateError}
            summaryText={summaryText}
            onRetry={() => retry(value => value + 1)}
          />
          <MarketStateHistory
            copy={c}
            locale={locale}
            t={t}
            history={history}
            historyLoading={historyLoading}
            historyError={historyError}
            historyDays={historyDays}
            onHistoryDaysChange={setHistoryDays}
            onRetry={() => retry(value => value + 1)}
          />
          <RotationTable
            copy={c}
            locale={locale}
            data={data}
            filteredRows={filteredRows}
            filter={filter}
            sortField={sortField}
            sortOrder={sortOrder}
            copyStatus={copyStatus}
            copyText={copyText}
            onFilterChange={setFilter}
            onChangeSort={changeSort}
            onExportCsv={handleExportCsv}
            onCopyTable={handleCopyTable}
            onExportPng={handleExportPng}
          />
        </>
      )}
    </section>
  )
}
