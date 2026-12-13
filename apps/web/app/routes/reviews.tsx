import { createReviewSession, reviewBuckets, reviewItemPath } from '../review-session'
import { workflowCopy } from '../review-workflow-copy'
import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams, useNavigate, useLocation } from 'react-router'
import {
  reviewGroupsResponseSchema,
  reviewQueueQuerySchema,
  type ReviewGroups,
  type ReviewItem,
} from '@diary/contracts/review-queue'
import { api, Disclosure, DisclosureSummary, LoadingBlock, useUi } from '../ui'
import { apiFailure, FailureNotice, type Failure } from '../api-error'
import { thesisCopy } from '../thesis-copy'
import { signInPath, useSessionState } from '../session'
import { useOptionalViewer } from '../shell-context'
import { defineCopy } from '../locale-copy'
import '../workspace-forms.css'
import '../review-queue.css'

const queueFilterCopy = defineCopy(
  {
    searchLabel: '依代號或關鍵字篩選',
    searchPlaceholder: '例如 AAPL 或論點關鍵字…',
    clear: '清除篩選',
    noMatches: '沒有符合目前條件的項目。',
  },
  {
    'zh-CN': {
      searchLabel: '按代码或关键字筛选',
      searchPlaceholder: '例如 AAPL 或论点关键字…',
      clear: '清除筛选',
      noMatches: '没有符合当前条件的项目。',
    },
    en: {
      searchLabel: 'Filter by symbol or keyword',
      searchPlaceholder: 'e.g. AAPL or thesis keyword…',
      clear: 'Clear',
      noMatches: 'No items match this filter.',
    },
  },
)
const buckets = ['overdue', 'today', 'upcoming', 'unscheduled', 'completed'] as const
type Bucket = (typeof buckets)[number]
const pageParameters: Record<Bucket, string> = {
  overdue: 'overduePage',
  today: 'todayPage',
  upcoming: 'upcomingPage',
  unscheduled: 'unscheduledPage',
  completed: 'completedPage',
}
const priorityBuckets = ['overdue', 'today', 'upcoming'] as const,
  secondaryBuckets = ['unscheduled', 'completed'] as const
// Day difference between an instant and now counted in account-local calendar
// days, so the text matches the bucket classification instead of UTC days.
const dayFormatters = new Map<string, Intl.DateTimeFormat>()
const dayKey = (timezone: string) => {
  let formatter = dayFormatters.get(timezone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
    dayFormatters.set(timezone, formatter)
  }
  return formatter
}
export function accountDayDiff(instant: string, now: Date, timezone: string): number {
  const day = (date: Date) => {
    const parts = dayKey(timezone).formatToParts(date)
    const value = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find(part => part.type === type)!.value)
    return Date.UTC(value('year'), value('month') - 1, value('day'))
  }
  return (day(new Date(instant)) - day(now)) / 86400000
}
export const copy = {
  en: {
    title: 'Review queue',
    hint: 'Check past calls against how things actually played out.',
    overdue: 'Overdue',
    today: 'Today',
    upcoming: 'Upcoming',
    unscheduled: 'Unscheduled',
    completed: 'Completed',
    diary: 'Diary',
    thesis: 'Investment thesis',
    diaries: 'Diaries',
    theses: 'Investment theses',
    all: 'All',
    filter: 'Filter by type',
    empty: 'No items on this page.',
    emptyOverdue: 'Nothing overdue.',
    emptyToday: 'Nothing due today.',
    emptyUpcoming: 'Nothing scheduled next.',
    emptyAll: 'Nothing waiting for review right now.',
    library: 'Diary library',
    previous: 'Previous page',
    next: 'Next page',
    page: 'Page',
    pagination: 'Pagination',
    date: 'Review date',
    more: 'Other — unscheduled and completed',
    stateNone: 'No review due',
    statePending: 'Review pending',
    stateReviewed: 'Reviewed',
    dueToday: 'Due today',
    overdueOne: '1 day overdue',
    overdueDays: '{n} days overdue',
    dueInOne: 'Due in 1 day',
    dueInDays: 'Due in {n} days',
    overdueSince: 'Overdue since {date}',
    dueOn: 'Due {date}',
    reviewDiary: 'Review diary',
    reviewThesis: 'Review thesis',
  },
  'zh-TW': {
    title: '複盤清單',
    hint: '把先前的判斷拿出來，對照現在的結果重新檢視。',
    overdue: '逾期',
    today: '今天',
    upcoming: '即將到期',
    unscheduled: '未排程',
    completed: '已完成',
    diary: '日記',
    thesis: '投資論點',
    diaries: '日記',
    theses: '投資論點',
    all: '全部',
    filter: '依類型篩選',
    empty: '這頁沒有項目。',
    emptyOverdue: '沒有逾期項目。',
    emptyToday: '今天沒有到期複盤。',
    emptyUpcoming: '接下來沒有排定複盤。',
    emptyAll: '目前沒有待複盤的項目。',
    library: '日記庫',
    previous: '上一頁',
    next: '下一頁',
    page: '頁',
    pagination: '分頁',
    date: '複盤日期',
    more: '其他 — 未排程與已完成',
    stateNone: '未安排複盤',
    statePending: '待複盤',
    stateReviewed: '已複盤',
    dueToday: '今天到期',
    overdueOne: '逾期 1 天',
    overdueDays: '逾期 {n} 天',
    dueInOne: '1 天後到期',
    dueInDays: '{n} 天後到期',
    overdueSince: '自 {date} 起逾期',
    dueOn: '{date} 到期',
    reviewDiary: '複盤日記',
    reviewThesis: '複盤論點',
  },
  'zh-CN': {
    title: '复盘列表',
    hint: '把先前的判断拿出来，对照现在的结果重新检视。',
    overdue: '逾期',
    today: '今天',
    upcoming: '即将到期',
    unscheduled: '未排程',
    completed: '已完成',
    diary: '日记',
    thesis: '投资论点',
    diaries: '日记',
    theses: '投资论点',
    all: '全部',
    filter: '按类型筛选',
    empty: '这页没有项目。',
    emptyOverdue: '没有逾期项目。',
    emptyToday: '今天没有到期复盘。',
    emptyUpcoming: '接下来没有排定复盘。',
    emptyAll: '目前没有待复盘的项目。',
    library: '日记库',
    previous: '上一页',
    next: '下一页',
    page: '页',
    pagination: '分页',
    date: '复盘日期',
    more: '其他 — 未排程与已完成',
    stateNone: '未安排复盘',
    statePending: '待复盘',
    stateReviewed: '已复盘',
    dueToday: '今天到期',
    overdueOne: '逾期 1 天',
    overdueDays: '逾期 {n} 天',
    dueInOne: '1 天后到期',
    dueInDays: '{n} 天后到期',
    overdueSince: '自 {date} 起逾期',
    dueOn: '{date} 到期',
    reviewDiary: '复盘日记',
    reviewThesis: '复盘论点',
  },
}
const bucketCopy = {
  en: {
    emptyUnscheduled: 'Nothing waiting to be scheduled.',
    emptyCompleted: 'No completed reviews yet.',
    updating: 'Updating review queue…',
    corrected: 'This bucket changed while you were away. Showing its last available page.',
  },
  'zh-TW': {
    emptyUnscheduled: '目前沒有未排程項目。',
    emptyCompleted: '尚無已完成的複盤。',
    updating: '正在更新複盤清單…',
    corrected: '這個分桶的內容已變更，已顯示最後一頁。',
  },
  'zh-CN': {
    emptyUnscheduled: '目前没有未排程项目。',
    emptyCompleted: '尚无已完成的复盘。',
    updating: '正在更新复盘列表…',
    corrected: '这个分桶的内容已变更，已显示最后一页。',
  },
} as const
// Past 60 days a day count is noise; the date itself communicates.
export const dueLine = (days: number, c: (typeof copy)[keyof typeof copy], date: string) =>
  Math.abs(days) < 60
    ? days === 0
      ? c.dueToday
      : days < 0
        ? days === -1
          ? c.overdueOne
          : c.overdueDays.replace('{n}', String(-days))
        : days === 1
          ? c.dueInOne
          : c.dueInDays.replace('{n}', String(days))
    : (days < 0 ? c.overdueSince : c.dueOn).replace('{date}', date)
export default function Reviews() {
  const { locale, t } = useUi(),
    c = copy[locale],
    [params, setParams] = useSearchParams()
  const [data, setData] = useState<ReviewGroups | null>(null),
    [error, setError] = useState<Failure | null>(null),
    [attempt, retry] = useState(0),
    [timezone, setTimezone] = useState('UTC'),
    [loading, setLoading] = useState(true),
    [loadedQuery, setLoadedQuery] = useState(''),
    [corrected, setCorrected] = useState(false)
  const labels = thesisCopy[locale],
    workflow = workflowCopy[locale],
    navigate = useNavigate(),
    location = useLocation(),
    session = useSessionState()
  const [owner, setOwner] = useState('')
  const [keyword, setKeyword] = useState(() => params.get('search') ?? '')
  const searchTerm = (params.get('search') ?? '').trim()
  // Filtering is applied by the API so counts and page slices include matches
  // beyond the visible page; the input stays responsive and settles into the URL
  // after a short idle instead of issuing a request per keystroke.
  useEffect(() => {
    const next = keyword.trim()
    if (next === searchTerm) return
    const timer = window.setTimeout(() => {
      const updated = new URLSearchParams(params)
      if (next) updated.set('search', next)
      else updated.delete('search')
      updated.delete('page')
      for (const key of Object.values(pageParameters)) updated.delete(key)
      setParams(updated, { replace: true })
    }, 250)
    return () => window.clearTimeout(timer)
  }, [keyword, params, searchTerm, setParams])
  useEffect(() => {
    setKeyword(current => (current.trim() === searchTerm ? current : searchTerm))
  }, [searchTerm])
  function start() {
    if (!data || loading || loadedQuery !== query || !owner) return
    const first = reviewBuckets.flatMap(bucket => data[bucket]).find(item => item.targetType === 'diary' || item.symbol)
    if (!first) return
    try {
      const id = createReviewSession(owner, query, data)
      navigate(reviewItemPath(first, id), { state: { queueSearch: query } })
    } catch {
      setError(apiFailure(null, translate.current('failed')))
    }
  }
  const dateFmt = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: timezone })
  const label = (value: string) => (Object.hasOwn(labels, value) ? labels[value as keyof typeof labels] : value)
  const translate = useRef(t)
  translate.current = t
  const query = params.toString(),
    parsed = reviewQueueQuerySchema.safeParse({
      page: params.get('page') ?? undefined,
      limit: 20,
      target: params.get('target') ?? undefined,
      search: params.get('search') ?? undefined,
      overduePage: params.get('overduePage') ?? undefined,
      todayPage: params.get('todayPage') ?? undefined,
      upcomingPage: params.get('upcomingPage') ?? undefined,
      unscheduledPage: params.get('unscheduledPage') ?? undefined,
      completedPage: params.get('completedPage') ?? undefined,
    })
  const resultsHeading = useRef<HTMLHeadingElement>(null),
    focusResults = useRef(false),
    focusBucket = useRef<Bucket | null>(null)
  const bucketHeadings = useRef<Record<Bucket, HTMLHeadingElement | null>>({
    overdue: null,
    today: null,
    upcoming: null,
    unscheduled: null,
    completed: null,
  })
  const pages = parsed.success
    ? {
        overdue: parsed.data.overduePage ?? parsed.data.page,
        today: parsed.data.todayPage ?? parsed.data.page,
        upcoming: parsed.data.upcomingPage ?? parsed.data.page,
        unscheduled: parsed.data.unscheduledPage ?? parsed.data.page,
        completed: parsed.data.completedPage ?? parsed.data.page,
      }
    : { overdue: 1, today: 1, upcoming: 1, unscheduled: 1, completed: 1 }
  const viewerContext = useOptionalViewer()
  const contextViewer = viewerContext?.viewer ?? null
  useEffect(() => {
    const controller = new AbortController()
    setError(null)
    setLoading(true)
    if (session.authenticated === false) {
      setData(null)
      setOwner('')
      setLoading(false)
      return
    }
    const raw = new URLSearchParams(query)
    const parsed = reviewQueueQuerySchema.safeParse({
      page: raw.get('page') ?? undefined,
      limit: 20,
      target: raw.get('target') ?? undefined,
      search: raw.get('search') ?? undefined,
      overduePage: raw.get('overduePage') ?? undefined,
      todayPage: raw.get('todayPage') ?? undefined,
      upcomingPage: raw.get('upcomingPage') ?? undefined,
      unscheduledPage: raw.get('unscheduledPage') ?? undefined,
      completedPage: raw.get('completedPage') ?? undefined,
    })
    if (!parsed.success) {
      setData(null)
      setError({ message: translate.current('failed'), code: 'SYS_VALIDATION_ERROR', fields: [] })
      setLoading(false)
      return
    }
    if (viewerContext && !contextViewer) {
      if (viewerContext.viewerError) setError(apiFailure(null, translate.current('failed')))
      setLoading(false)
      return
    }
    const reviewsRequest = api.GET('/api/reviews', { params: { query: parsed.data }, signal: controller.signal })
    const accountRequest =
      viewerContext && contextViewer
        ? Promise.resolve({
            ok: true,
            id: contextViewer.id,
            timezone: contextViewer.timezone,
            status: 200,
            error: undefined as unknown,
          })
        : api.GET('/api/auth/me', { signal: controller.signal }).then(user => ({
            ok: user.response.ok && Boolean(user.data),
            id: user.data?.data.id ?? '',
            timezone: user.data?.data.timezone ?? 'UTC',
            status: user.response.status,
            error: user.error as unknown,
          }))
    Promise.all([reviewsRequest, accountRequest])
      .then(([result, account]) => {
        if (controller.signal.aborted) return
        const value = reviewGroupsResponseSchema.safeParse(result.data)
        if (!value.success || !account.ok) {
          if ([401, 403].includes(result.response.status) || [401, 403].includes(account.status)) {
            setData(null)
            setOwner('')
          }
          setError(apiFailure(result.error ?? account.error, translate.current('failed')))
          setLoading(false)
          return
        }
        setOwner(account.id)
        setData(value.data)
        setTimezone(account.timezone)
        setLoadedQuery(query)
        setLoading(false)
        const rawPages = {
          overdue: parsed.data.overduePage ?? parsed.data.page,
          today: parsed.data.todayPage ?? parsed.data.page,
          upcoming: parsed.data.upcomingPage ?? parsed.data.page,
          unscheduled: parsed.data.unscheduledPage ?? parsed.data.page,
          completed: parsed.data.completedPage ?? parsed.data.page,
        }
        const correctedPages = { ...rawPages }
        let changed = false
        for (const bucket of buckets) {
          const lastPage = Math.max(1, Math.ceil(value.data.counts[bucket] / 20))
          if (rawPages[bucket] > lastPage) {
            correctedPages[bucket] = lastPage
            changed = true
          }
        }
        if (changed) {
          const next = new URLSearchParams(raw)
          next.delete('page')
          for (const bucket of buckets) {
            const key = pageParameters[bucket]
            if (correctedPages[bucket] > 1) next.set(key, String(correctedPages[bucket]))
            else next.delete(key)
          }
          setCorrected(true)
          setParams(next, { replace: true })
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setError(apiFailure(null, translate.current('connection')))
          setLoading(false)
        }
      })
    return () => controller.abort()
  }, [
    query,
    attempt,
    session.revision,
    session.authenticated,
    viewerContext,
    contextViewer?.id,
    contextViewer?.timezone,
  ])
  useEffect(() => {
    if (!data || loading || loadedQuery !== query) return
    if (focusBucket.current) {
      bucketHeadings.current[focusBucket.current]?.focus()
      focusBucket.current = null
    } else if (focusResults.current) {
      resultsHeading.current?.focus()
      focusResults.current = false
    }
  }, [data, loading, loadedQuery, query])
  const turn = (bucket: Bucket, nextPage: number) => {
    const updated = new URLSearchParams(params)
    updated.delete('page')
    for (const currentBucket of buckets) {
      const key = pageParameters[currentBucket]
      const currentPage = updated.has(key) ? Number(updated.get(key)) : parsed.success ? pages[currentBucket] : 1
      if (currentPage > 1) updated.set(key, String(currentPage))
      else updated.delete(key)
    }
    const key = pageParameters[bucket]
    if (nextPage > 1) updated.set(key, String(nextPage))
    else updated.delete(key)
    focusBucket.current = bucket
    focusResults.current = false
    setCorrected(false)
    setParams(updated)
  }
  const filterTo = (target: string) => {
    const updated = new URLSearchParams(params)
    if (target) updated.set('target', target)
    else updated.delete('target')
    updated.delete('page')
    for (const key of Object.values(pageParameters)) updated.delete(key)
    return `/reviews${updated.toString() ? `?${updated}` : ''}`
  }
  const stateLabel = (status: ReviewItem['reviewStatus']) =>
    status === 'reviewed' ? c.stateReviewed : status === 'pending' ? c.statePending : c.stateNone
  const dueClass = (days: number) =>
    days < 0 ? 'queue-due-overdue' : days === 0 ? 'queue-due-today' : 'queue-due-upcoming'
  const renderItem = (item: ReviewItem) => {
    const due =
      item.reviewDueAt && item.reviewStatus !== 'reviewed'
        ? accountDayDiff(item.reviewDueAt, new Date(), timezone)
        : null
    const href =
      item.targetType === 'diary'
        ? `/diaries/${item.id}/review`
        : item.symbol && `/stocks/${encodeURIComponent(item.symbol)}/thesis`
    const title = (
      <>
        <span className="queue-sr">{item.targetType === 'diary' ? `${c.reviewDiary}: ` : `${c.reviewThesis}: `}</span>
        {item.targetType === 'thesis' ? (item.symbol ? `${item.symbol} · ${c.thesis}` : c.thesis) : item.title}
      </>
    )
    return (
      <li key={item.id} data-testid="review-queue-item" className="queue-item">
        <header className="plan-header">
          <h3>
            {href ? (
              <Link to={href} state={{ queueSearch: query }}>
                {title}
              </Link>
            ) : (
              title
            )}
          </h3>
          <span className="queue-badge">{c[item.targetType]}</span>
        </header>
        <p className="queue-meta">
          {item.targetType === 'diary' && <time dateTime={item.date}>{item.date}</time>}
          {item.reviewDueAt && item.reviewStatus !== 'reviewed' && (
            <span>
              {c.date}: <time dateTime={item.reviewDueAt}>{dateFmt.format(new Date(item.reviewDueAt))}</time>
            </span>
          )}
          {item.reviewDueAt && due !== null && (
            <span className={`queue-due ${dueClass(due)}`}>
              {dueLine(due, c, dateFmt.format(new Date(item.reviewDueAt)))}
            </span>
          )}
          <span>
            {item.reviewOutcome ? `${labels.outcome}: ${label(item.reviewOutcome)}` : stateLabel(item.reviewStatus)}
          </span>
          {item.targetType === 'thesis' && item.portfolioDecision && (
            <span>
              {labels.portfolioDecision}: {label(item.portfolioDecision)}
            </span>
          )}
        </p>
        {item.targetType === 'diary' && item.stockSymbols.length > 0 && (
          <ul className="queue-symbols">
            {item.stockSymbols.map(symbol => (
              <li key={symbol}>
                <Link className="review-symbol-link" to={`/stocks/${encodeURIComponent(symbol)}`}>
                  {symbol}
                </Link>
              </li>
            ))}
          </ul>
        )}
        {item.thesis && <p className="queue-summary queue-clamp">{item.thesis}</p>}
      </li>
    )
  }
  // The API has already narrowed buckets and counts to the search term, so the
  // page slice is the complete result for that term.
  const filtering = searchTerm.length > 0
  const bucketItems = (bucket: Bucket) => (data ? data[bucket] : [])
  const filterUi = queueFilterCopy[locale]
  const emptyLine = {
    overdue: c.emptyOverdue,
    today: c.emptyToday,
    upcoming: c.emptyUpcoming,
    unscheduled: bucketCopy[locale].emptyUnscheduled,
    completed: bucketCopy[locale].emptyCompleted,
  } as const
  const group = (bucket: Bucket, level: 'h2' | 'h3') => {
    if (data === null) return null
    const Heading = level
    const totalPages = Math.ceil(data.counts[bucket] / 20)
    const items = bucketItems(bucket)
    return (
      <section className="queue-group" id={`queue-${bucket}`} key={bucket} aria-label={c[bucket]}>
        <Heading
          tabIndex={-1}
          ref={node => {
            bucketHeadings.current[bucket] = node
          }}
        >
          {c[bucket]}
        </Heading>
        {items.length ? (
          <ul className="plan-list">{items.map(renderItem)}</ul>
        ) : (
          <p className="queue-empty-line">{filtering ? filterUi.noMatches : emptyLine[bucket]}</p>
        )}
        {totalPages > 1 && (
          <nav className="queue-pagination" aria-label={`${c[bucket]} ${c.pagination}`}>
            <span>
              {c.page} {pages[bucket]} / {totalPages}
            </span>
            <div>
              <button
                className="secondary"
                disabled={pages[bucket] <= 1}
                onClick={() => turn(bucket, pages[bucket] - 1)}
              >
                {c.previous}
              </button>
              <button
                className="secondary"
                disabled={pages[bucket] >= totalPages}
                onClick={() => turn(bucket, pages[bucket] + 1)}
              >
                {c.next}
              </button>
            </div>
          </nav>
        )}
      </section>
    )
  }
  // Secondary buckets stay collapsed unless there is nothing urgent to review.
  const hasSecondaryMatch =
    filtering && data !== null && secondaryBuckets.some(bucket => bucketItems(bucket).length > 0)
  const showSecondary =
    data !== null &&
    ((priorityBuckets.every(bucket => data.counts[bucket] === 0) && data.unscheduled.length > 0) || hasSecondaryMatch)
  // An empty queue gets the welcome block alone; buckets, counts and paging are all noise there.
  const emptyQueue = data !== null && !filtering && buckets.every(bucket => data.counts[bucket] === 0)
  if (session.authenticated === false) return <Link to={signInPath('/reviews')}>{t('login')}</Link>
  return (
    <section className="plan-page">
      <h1>{c.title}</h1>
      <p className="lede">{c.hint}</p>
      {location.state?.reviewSessionFinished && <p role="status">{workflow.finish}</p>}
      {data && reviewBuckets.some(bucket => data.counts[bucket] > 0) && (
        <button disabled={loading || loadedQuery !== query} onClick={start}>
          {workflow.start}
        </button>
      )}
      {loading && data !== null && (
        <p role="status" aria-live="polite">
          {bucketCopy[locale].updating}
        </p>
      )}
      {corrected && (
        <p role="status" aria-live="polite">
          {bucketCopy[locale].corrected}
        </p>
      )}
      {error && (
        <>
          <FailureNotice failure={error} />
          {error.code?.startsWith('AUTH_') && <Link to={signInPath('/reviews')}>{t('login')}</Link>}
          <button onClick={() => retry(value => value + 1)}>{t('retry')}</button>
        </>
      )}
      {!data ? (
        error ? null : (
          <LoadingBlock label={t('loading')} variant="list" lines={4} />
        )
      ) : (
        <>
          <div className="queue-toolbar">
            <nav className="queue-filter" aria-label={c.filter}>
              {(
                [
                  ['', c.all],
                  ['diary', c.diaries],
                  ['thesis', c.theses],
                ] as const
              ).map(([value, name]) => (
                <Link
                  key={value}
                  to={filterTo(value)}
                  aria-current={(params.get('target') ?? '') === value ? 'true' : undefined}
                  onClick={() => {
                    if ((params.get('target') ?? '') !== value) {
                      focusResults.current = true
                      setCorrected(false)
                    }
                  }}
                >
                  {name}
                </Link>
              ))}
            </nav>
            <div className="review-queue-filter">
              <label>
                <span className="sr-only">{filterUi.searchLabel}</span>
                <input
                  type="search"
                  value={keyword}
                  aria-label={filterUi.searchLabel}
                  placeholder={filterUi.searchPlaceholder}
                  onChange={event => setKeyword(event.target.value)}
                />
              </label>
              {keyword && (
                <button type="button" className="secondary button-compact" onClick={() => setKeyword('')}>
                  {filterUi.clear}
                </button>
              )}
            </div>
          </div>
          {emptyQueue ? (
            <div className="queue-empty" data-testid="queue-empty">
              <p>{c.emptyAll}</p>
              <div className="actions">
                <Link className="button" to="/diaries/quick">
                  {t('quick')}
                </Link>
                <Link className="button secondary" to="/diaries">
                  {c.library}
                </Link>
              </div>
            </div>
          ) : (
            <>
              <div className="queue-priorities">
                {priorityBuckets.map(bucket => (
                  <a
                    key={bucket}
                    className={`queue-priority${data.counts[bucket] > 0 ? ` queue-priority-${bucket}` : ''}`}
                    href={`#queue-${bucket}`}
                    data-testid={`queue-count-${bucket}`}
                  >
                    <strong>{data.counts[bucket]}</strong> {c[bucket]}
                  </a>
                ))}
              </div>
              <section className="queue-attention">
                <h2 ref={resultsHeading} tabIndex={-1}>
                  {t('attention')}
                </h2>
                {group('overdue', 'h3')}
                {group('today', 'h3')}
              </section>
              {group('upcoming', 'h2')}
              <Disclosure className="queue-secondary" data-testid="queue-secondary" open={showSecondary || undefined}>
                <DisclosureSummary>{c.more}</DisclosureSummary>
                {secondaryBuckets.map(bucket => group(bucket, 'h2'))}
              </Disclosure>
            </>
          )}
        </>
      )}
    </section>
  )
}
