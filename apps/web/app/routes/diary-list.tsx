import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useOutletContext, useSearchParams } from 'react-router'
import { calendarDateInTimezone } from '@diary/domain'
import { diaryListQuerySchema } from '@diary/contracts/diary-list'
import { diarySummaryListResponseSchema } from '@diary/contracts/diary-summary'
import type { z } from 'zod'
import { api } from '../api-client'
import { useConfirm, useUi } from '../ui'
import { apiFailure, FailureNotice, type Failure } from '../api-error'
import { getSessionRevision, signInPath, useSessionState } from '../session'
import { diaryCopy } from '../diary-copy'
import { diaryListCopy } from '../diary-list-copy'
import { diaryLibraryCopy, type DiaryLibraryCopy } from '../diary-library-copy'
import { useRecentTags } from '../recent-tags'
import { deviceTimeZone } from '../market-display'
import type { ShellOutletContext } from '../root'
import '../diary-list.css'
import { DiaryFilterForm } from '../features/diary-list/diary-filter-form'
import { SavedViewsBar } from '../features/diary-list/saved-views-bar'
import { displayQuery, queryFingerprint, savedViewKeys } from '../features/diary-list/saved-view-query'
import { useDiarySavedViews } from '../features/diary-list/use-diary-saved-views'

type Result = z.infer<typeof diarySummaryListResponseSchema>
type SearchSnippet = NonNullable<Result['data'][number]['searchSnippet']>
const diarySearchSnippetHeaders = { 'x-diary-search-snippet': '1' } as const

function SearchSnippetView({ snippet, c }: { snippet: SearchSnippet; c: DiaryLibraryCopy }) {
  const sourceKey = {
    title: 'sourceTitle',
    content: 'sourceContent',
    thesis: 'sourceThesis',
    risk: 'sourceRisk',
    execution: 'sourceExecution',
    tag: 'sourceTag',
    symbol: 'sourceSymbol',
  } as const
  const before = snippet.text.slice(0, snippet.matchStart)
  const hit = snippet.text.slice(snippet.matchStart, snippet.matchEnd)
  const after = snippet.text.slice(snippet.matchEnd)
  return (
    <p className="diary-row-excerpt diary-search-snippet">
      <span className="diary-snippet-source">{c[sourceKey[snippet.source]]}</span> {before}
      <mark>{hit}</mark>
      {after}
    </p>
  )
}

export default function DiaryListPage() {
  const { locale, t } = useUi()
  const confirm = useConfirm()
  const location = useLocation()
  const session = useSessionState()
  const outletContext = useOutletContext<ShellOutletContext | undefined>()
  const viewer = outletContext?.viewer ?? null
  const [recentTags] = useRecentTags(viewer?.id ?? '')
  const c = diaryListCopy[locale]
  const libraryCopy = diaryLibraryCopy[locale]
  const [params, setParams] = useSearchParams()
  const queryString = params.toString()
  const [result, setResult] = useState<Result | null>(null)
  const [error, setError] = useState<Failure | null>(null)
  const [loading, setLoading] = useState(true)
  const [displayedQueryString, setDisplayedQueryString] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)
  const [resultSessionRevision, setResultSessionRevision] = useState<number | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const focusResults = useRef(false)
  const privateEpoch = useRef(0)

  const clearResultState = useCallback(() => {
    setResult(null)
    setDisplayedQueryString(null)
    setResultSessionRevision(null)
  }, [])

  const currentViewQuery = displayQuery(params)
  const currentViewFingerprint = queryFingerprint(currentViewQuery)

  const {
    savedViewsLoading,
    savedViewsError,
    savedViewNotice,
    savedViewName,
    savedViewEditor,
    savedViewPending,
    sessionScopedSavedViews,
    selectedView,
    selectedViewIsDirty,
    setSavedViewEditor,
    setSavedViewName,
    setSavedViewNotice,
    setSavedViewsRetry,
    applySavedView,
    saveSavedView,
    updateSelectedView,
    deleteSelectedView,
    clearActiveView,
    clearPrivateResults,
  } = useDiarySavedViews({
    session: { authenticated: session.authenticated, revision: session.revision },
    privateEpoch,
    setParams,
    currentViewQuery,
    currentViewFingerprint,
    focusResults,
    libraryCopy,
    t,
    confirm,
    onClearResults: clearResultState,
  })

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    const requestEpoch = privateEpoch.current
    const requestSessionRevision = session.revision
    setError(null)
    setLoading(true)
    if (session.authenticated === false) {
      clearPrivateResults()
      setError({ message: t('failed'), code: 'AUTH_UNAUTHORIZED', fields: [] })
      setLoading(false)
      return () => {
        active = false
        controller.abort()
      }
    }
    const parsed = diaryListQuerySchema.safeParse(Object.fromEntries(new URLSearchParams(queryString)))
    if (!parsed.success) {
      setError({
        message: c.invalid,
        code: 'SYS_VALIDATION_ERROR',
        fields: parsed.error.issues.map(issue => issue.path.join('.')),
      })
      setLoading(false)
      return () => {
        active = false
        controller.abort()
      }
    }
    api
      .GET('/api/diaries/summary', {
        params: { query: parsed.data },
        headers: diarySearchSnippetHeaders,
        signal: controller.signal,
      })
      .then(response => {
        if (!active || requestEpoch !== privateEpoch.current) return
        if (response.response.status === 401 || response.response.status === 403) {
          clearPrivateResults()
          setError(apiFailure(response.error, t('failed')))
          setLoading(false)
        } else if (requestSessionRevision !== getSessionRevision()) {
          return
        } else if (response.data && response.response.ok) {
          setResult(diarySummaryListResponseSchema.parse(response.data))
          setResultSessionRevision(requestSessionRevision)
          setDisplayedQueryString(queryString)
          setError(null)
        } else setError(apiFailure(response.error, t('failed')))
      })
      .catch(() => {
        if (active && requestSessionRevision === getSessionRevision()) setError(apiFailure(null, t('connection')))
      })
      .finally(() => {
        if (active && requestSessionRevision === getSessionRevision()) setLoading(false)
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [queryString, retry, session.authenticated, session.revision, clearPrivateResults])

  useEffect(() => {
    if (!loading && result && focusResults.current) {
      heading.current?.focus()
      focusResults.current = false
    }
  }, [loading, result])

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = new URLSearchParams()
    for (const [key, value] of new FormData(event.currentTarget)) {
      if (typeof value === 'string' && value.trim()) next.set(key, value.trim())
    }
    focusResults.current = true
    if (next.toString() === queryString) setRetry(value => value + 1)
    else setParams(next)
  }
  function turn(page: number) {
    const next = new URLSearchParams(params)
    next.set('page', String(page))
    focusResults.current = true
    setParams(next)
  }
  const sessionScopedResult =
    session.authenticated === true && resultSessionRevision === session.revision ? result : null
  function removeFilter(key: (typeof savedViewKeys)[number]) {
    const next = new URLSearchParams(params)
    next.delete(key)
    next.delete('page')
    focusResults.current = true
    setParams(next)
  }
  function applyDatePreset(preset: '7d' | '30d' | 'quarter' | 'year') {
    const today = calendarDateInTimezone(new Date(), viewer?.timezone ?? deviceTimeZone())
    const [yearStr, monthStr] = today.split('-')
    const year = Number(yearStr)
    const month = Number(monthStr)
    let dateFrom: string
    if (preset === '7d' || preset === '30d') {
      const base = new Date(`${today}T00:00:00Z`)
      base.setUTCDate(base.getUTCDate() - (preset === '7d' ? 6 : 29))
      dateFrom = base.toISOString().slice(0, 10)
    } else if (preset === 'quarter') {
      const quarterStartMonth = Math.floor((month - 1) / 3) * 3 + 1
      dateFrom = `${yearStr}-${String(quarterStartMonth).padStart(2, '0')}-01`
    } else {
      dateFrom = `${year}-01-01`
    }
    const next = new URLSearchParams(params)
    next.set('dateFrom', dateFrom)
    next.set('dateTo', today)
    next.delete('page')
    focusResults.current = true
    setParams(next)
  }
  function resetFilters() {
    focusResults.current = true
    if (queryString) setParams({})
    else setRetry(value => value + 1)
  }
  const filtered = ['search', 'symbol', 'tag', 'dateFrom', 'dateTo', 'reviewStatus'].some(key => params.has(key))
  const showingStaleQuery = displayedQueryString !== null && displayedQueryString !== queryString
  return (
    <section className="diary-library">
      {/* Quick capture is the primary path everywhere it is offered; the full
        editor stays available next to it rather than taking its place. */}
      <header className="page-heading">
        <div>
          <h1>{c.title}</h1>
          <p className="muted">{c.intro}</p>
        </div>
        <div className="actions">
          <Link className="button secondary" to="/diaries/quick">
            {t('quick')}
          </Link>
          <Link className="button secondary" to="/diaries/new">
            {t('write')}
          </Link>
        </div>
      </header>
      {location.state?.deleted && (
        <p className="diary-library-deleted" role="status">
          {diaryCopy[locale].deleted}
        </p>
      )}
      <SavedViewsBar
        libraryCopy={libraryCopy}
        t={t}
        selectedView={selectedView}
        selectedViewIsDirty={selectedViewIsDirty}
        sessionScopedSavedViews={sessionScopedSavedViews}
        savedViewsLoading={savedViewsLoading}
        savedViewPending={savedViewPending}
        savedViewEditor={savedViewEditor}
        savedViewName={savedViewName}
        savedViewNotice={savedViewNotice}
        savedViewsError={savedViewsError}
        onApplyView={applySavedView}
        onClearActiveView={clearActiveView}
        onOpenSave={() => setSavedViewEditor('save')}
        onOpenRename={() => setSavedViewEditor('rename')}
        onUpdate={() => void updateSelectedView()}
        onDelete={() => void deleteSelectedView()}
        onSubmit={saveSavedView}
        onNameChange={setSavedViewName}
        onClearNotice={() => setSavedViewNotice(null)}
        onCancelEditor={() => setSavedViewEditor(null)}
        onRetry={() => setSavedViewsRetry(value => value + 1)}
      />
      <DiaryFilterForm
        c={c}
        params={params}
        queryString={queryString}
        recentTags={recentTags}
        error={error}
        onApply={apply}
        onRemoveFilter={removeFilter}
        onApplyPreset={applyDatePreset}
        onReset={resetFilters}
      />
      <div className="diary-results" aria-busy={loading}>
        <h2 ref={heading} tabIndex={-1}>
          {c.results}
        </h2>
        {loading && (
          <p className="diary-refreshing" role="status" aria-live="polite">
            {sessionScopedResult ? (showingStaleQuery ? c.refreshingQuery : c.refreshing) : t('loading')}
          </p>
        )}
        {!loading && !sessionScopedResult && error ? (
          <>
            <FailureNotice failure={error} />
            <div className="actions">
              <button onClick={() => setRetry(value => value + 1)}>{t('retry')}</button>
              {error.code?.startsWith('AUTH_') && (
                <Link className="button secondary" to={signInPath('/diaries')}>
                  {t('login')}
                </Link>
              )}
            </div>
          </>
        ) : (
          sessionScopedResult && (
            <>
              {!loading && showingStaleQuery && (
                <p className="diary-refreshing" role="status" aria-live="polite">
                  {c.refreshingQuery}
                </p>
              )}
              {!loading && error && (
                <>
                  <FailureNotice failure={error} />
                  <div className="actions">
                    <button onClick={() => setRetry(value => value + 1)}>{t('retry')}</button>
                    {error.code?.startsWith('AUTH_') && (
                      <Link className="button secondary" to={signInPath('/diaries')}>
                        {t('login')}
                      </Link>
                    )}
                  </div>
                </>
              )}
              <p className="muted" role="status">
                {sessionScopedResult.pagination.total} {c.total}
              </p>
              {sessionScopedResult.data.length ? (
                <ol className="diary-records">
                  {sessionScopedResult.data.map(diary => (
                    <li key={diary.id}>
                      <time dateTime={diary.date}>{diary.date}</time>
                      <div>
                        <h3>
                          <Link to={`/diaries/${diary.id}`}>{diary.title}</Link>
                        </h3>
                        <ul className="diary-library-meta" aria-label={c.context}>
                          {diary.stockSymbols.map(symbol => (
                            <li key={symbol}>
                              <Link className="diary-library-symbol" to={`/stocks/${encodeURIComponent(symbol)}`}>
                                {symbol}
                              </Link>
                            </li>
                          ))}
                          {diary.tags.slice(0, 3).map(tag => (
                            <li key={tag}>
                              <Link className="diary-library-tag" to={`/diaries?tag=${encodeURIComponent(tag)}`}>
                                {tag}
                              </Link>
                            </li>
                          ))}
                          {diary.transactionCount > 0 && (
                            <li>
                              {diary.transactionCount} {c.trades}
                            </li>
                          )}
                          {diary.reviewStatus === 'pending' && (
                            <li className="diary-library-review">
                              {c.pending}
                              {diary.reviewDueAt ? ` · ${diary.reviewDueAt.slice(0, 10)}` : ''}
                            </li>
                          )}
                          {diary.reviewStatus === 'reviewed' && <li className="diary-library-review">{c.reviewed}</li>}
                        </ul>
                        {diary.searchSnippet ? (
                          <SearchSnippetView snippet={diary.searchSnippet} c={libraryCopy} />
                        ) : (
                          diary.excerpt && <p className="diary-row-excerpt">{diary.excerpt}</p>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <div className="diary-library-empty">
                  <p>{filtered || sessionScopedResult.pagination.total > 0 ? c.empty : c.first}</p>
                  {filtered && (
                    <div className="actions diary-library-loosen">
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => removeFilter('search')}
                        disabled={!params.has('search')}
                      >
                        {libraryCopy.loosenSearch}
                      </button>
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => {
                          const next = new URLSearchParams(params)
                          next.delete('dateFrom')
                          next.delete('dateTo')
                          next.delete('page')
                          focusResults.current = true
                          setParams(next)
                        }}
                        disabled={!params.has('dateFrom') && !params.has('dateTo')}
                      >
                        {libraryCopy.loosenDates}
                      </button>
                    </div>
                  )}
                  {!filtered && sessionScopedResult.pagination.total === 0 && (
                    <Link className="button secondary" to="/diaries/new">
                      {c.start}
                    </Link>
                  )}
                </div>
              )}
              {sessionScopedResult.pagination.totalPages > 1 && (
                <nav className="diary-pagination" aria-label={c.results}>
                  <button
                    className="secondary"
                    disabled={sessionScopedResult.pagination.page <= 1}
                    onClick={() => turn(sessionScopedResult.pagination.page - 1)}
                  >
                    {c.previous}
                  </button>
                  <span>
                    {c.page} {sessionScopedResult.pagination.page} {c.of} {sessionScopedResult.pagination.totalPages}
                  </span>
                  <button
                    className="secondary"
                    disabled={sessionScopedResult.pagination.page >= sessionScopedResult.pagination.totalPages}
                    onClick={() => turn(sessionScopedResult.pagination.page + 1)}
                  >
                    {c.next}
                  </button>
                </nav>
              )}
            </>
          )
        )}
      </div>
    </section>
  )
}
