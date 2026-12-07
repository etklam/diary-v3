import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { diarySummaryListResponseSchema, type DiarySummary } from '@diary/contracts/diary-summary'
import { holdingsResponseSchema } from '@diary/contracts/ledger'
import { tradePlanListResponseSchema, type TradePlanResponse } from '@diary/contracts/trade-plan'
import { stockWatchlistResponseSchema } from '@diary/contracts/watchlist'
import {
  guruDirectoryQuerySchema,
  guruDirectoryResponseSchema,
  guruStocksQuerySchema,
  guruStocksResponseSchema,
} from '@diary/contracts'
import { api, useUi } from './ui'
import { useSessionState } from './session'
import { Icon, type IconName } from './icons'
import { destinationLabel, destinations, matchScore, symbolCandidate } from './destinations'
import { defineCopy } from './locale-copy'
import { readRecentVisits, type RecentVisit } from './recent-visits'
import { OPEN_SHORTCUTS_EVENT } from './shortcuts-dialog'
import './command-palette.css'

const paletteExtraCopy = defineCopy(
  {
    recentVisits: '最近造訪',
    actionShortcuts: '鍵盤快捷鍵說明 (?)',
    visitStock: '公司',
    visitDiary: '日記',
    visitPlan: '交易計劃',
  },
  {
    'zh-CN': {
      recentVisits: '最近访问',
      actionShortcuts: '键盘快捷键说明 (?)',
      visitStock: '公司',
      visitDiary: '日记',
      visitPlan: '交易计划',
    },
    en: {
      recentVisits: 'Recent visits',
      actionShortcuts: 'Keyboard shortcuts (?)',
      visitStock: 'Company',
      visitDiary: 'Diary',
      visitPlan: 'Trade plan',
    },
  },
)

const PALETTE_CACHE_TTL_MS = 60_000
type PaletteCache = {
  revision: number
  loadedAt: number
  diaries: DiarySummary[]
  tradePlans: TradePlanResponse[]
  userStocks: UserStockSearchItem[]
}
let paletteCache: PaletteCache | null = null

export function invalidatePaletteCache() {
  paletteCache = null
}

function getFreshPaletteCache(revision: number): PaletteCache | null {
  if (!paletteCache || paletteCache.revision !== revision) return null
  if (Date.now() - paletteCache.loadedAt >= PALETTE_CACHE_TTL_MS) return null
  return paletteCache
}

const copy = {
  'zh-TW': {
    open: '搜尋與前往',
    title: '搜尋',
    placeholder: '搜尋日記、交易計劃、持有或關注標的…',
    diaries: '日記',
    goTo: '前往',
    company: '公司',
    recent: '近期日記',
    tradePlans: '交易計劃',
    myStocks: '持有與關注公司',
    holdingLabel: '持倉',
    watchlistLabel: '關注',
    quickActions: '快速動作',
    openThesis: '投資論點',
    quickNoteFor: '記一筆快記',
    newPlanFor: '建立交易計劃',
    actionQuickDiary: '快速記錄日記',
    actionFullDiary: '撰寫完整日記',
    actionNewPlan: '新增交易計劃',
    actionToggleTheme: '切換顯示模式',
    actionCycleMarketColor: '切換漲跌顏色',
    gurus: '投資大師',
    stocks: '大師持倉股票',
    empty: '沒有符合的結果。',
    searching: '搜尋中…',
    hint: '↑↓ 選擇 · Enter 開啟 · Esc 關閉',
    openCompany: '公司中心',
    failed: '日記搜尋暫時無法完成。',
    clear: '清除搜尋',
    searchAllDiaries: '在日記庫查看全部結果',
  },
  'zh-CN': {
    open: '搜索与前往',
    title: '搜索',
    placeholder: '搜索日记、交易计划、持有或关注标的…',
    diaries: '日记',
    goTo: '前往',
    company: '公司',
    recent: '近期日记',
    tradePlans: '交易计划',
    myStocks: '持有与关注公司',
    holdingLabel: '持仓',
    watchlistLabel: '关注',
    quickActions: '快捷操作',
    openThesis: '投资论点',
    quickNoteFor: '记一笔快记',
    newPlanFor: '创建交易计划',
    actionQuickDiary: '快速记录日记',
    actionFullDiary: '撰写完整日记',
    actionNewPlan: '新增交易计划',
    actionToggleTheme: '切换显示模式',
    actionCycleMarketColor: '切换涨跌颜色',
    gurus: '投资大师',
    stocks: '大师持仓股票',
    empty: '没有符合的结果。',
    searching: '搜索中…',
    hint: '↑↓ 选择 · Enter 打开 · Esc 关闭',
    openCompany: '公司中心',
    failed: '日记搜索暂时无法完成。',
    clear: '清除搜索',
    searchAllDiaries: '在日记库查看全部结果',
  },
  en: {
    open: 'Search and go',
    title: 'Search',
    placeholder: 'Search diaries, plans, holdings, watchlist or pages…',
    diaries: 'Diaries',
    goTo: 'Go to',
    company: 'Company',
    recent: 'Recent diaries',
    tradePlans: 'Trade plans',
    myStocks: 'Holdings & watchlist',
    holdingLabel: 'Holding',
    watchlistLabel: 'Watchlist',
    quickActions: 'Quick actions',
    openThesis: 'Investment thesis',
    quickNoteFor: 'Quick note',
    newPlanFor: 'New trade plan',
    actionQuickDiary: 'New quick diary',
    actionFullDiary: 'New full diary',
    actionNewPlan: 'New trade plan',
    actionToggleTheme: 'Toggle theme',
    actionCycleMarketColor: 'Cycle market color',
    gurus: 'Investors',
    stocks: 'Guru stocks',
    empty: 'No matches.',
    searching: 'Searching…',
    hint: '↑↓ select · Enter open · Esc close',
    openCompany: 'Company hub',
    failed: 'Diary search is unavailable right now.',
    clear: 'Clear search',
    searchAllDiaries: 'Search all in Diary library',
  },
} as const

/** Visible triggers open the palette through the same path the shortcut uses. */
const OPEN_EVENT = 'diary-open-palette'

/** A discoverable entry point; the shortcut alone would never be found. */
export function CommandPaletteTrigger({ compact = false }: { compact?: boolean }) {
  const { locale } = useUi()
  const c = copy[locale]
  return (
    <button
      type="button"
      className={compact ? 'secondary palette-trigger palette-trigger-compact' : 'secondary palette-trigger'}
      data-testid={compact ? 'mobile-command-palette-trigger' : 'command-palette-trigger'}
      aria-label={compact ? c.open : undefined}
      onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}
    >
      <Icon name="compass" size={17} aria-hidden="true" />
      {!compact && (
        <>
          <span>{c.open}</span>
          <kbd>⌘K</kbd>
        </>
      )}
    </button>
  )
}

const DEBOUNCE_MS = 220
const MAX_DIARIES = 6
const MAX_DESTINATIONS = 6
const MIN_SEARCH_LENGTH = 2
const CJK_SCRIPT = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u

function hasSearchableLength(text: string) {
  return text.length >= MIN_SEARCH_LENGTH || CJK_SCRIPT.test(text)
}

type Result = {
  key: string
  path: string
  label: string
  detail?: string
  icon: IconName
  section: string
  onSelect?: () => void
}
type UserStockSearchItem = { symbol: string; name?: string | null; source: 'holding' | 'watchlist' }
type GuruSearchItem = ReturnType<typeof guruDirectoryResponseSchema.parse>['data'][number]
type GuruStockSearchItem = ReturnType<typeof guruStocksResponseSchema.parse>['data']['items'][number]

/** The matched run inside a search snippet, marked without using innerHTML. */
function Snippet({ snippet }: { snippet: NonNullable<DiarySummary['searchSnippet']> }) {
  return (
    <span className="palette-snippet">
      {snippet.text.slice(0, snippet.matchStart)}
      <mark>{snippet.text.slice(snippet.matchStart, snippet.matchEnd)}</mark>
      {snippet.text.slice(snippet.matchEnd)}
    </span>
  )
}

/**
 * Diary-first search, reachable from anywhere with ⌘/Ctrl K.
 *
 * The diary library already carries full-text search with server-built
 * snippets; this gives that search a global entry point instead of requiring a
 * reader to be on /diaries first. Destinations and a bare ticker are matched in
 * the same list, which is also how routes with no sidebar slot stay reachable.
 */
export function CommandPalette({ role }: { role: 'USER' | 'ADMIN' | null }) {
  const { locale, t, theme, setTheme, marketColor, setMarketColor } = useUi()
  const c = copy[locale]
  const extra = paletteExtraCopy[locale]
  const session = useSessionState()
  const navigate = useNavigate()
  const location = useLocation()
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const trigger = useRef<HTMLElement | null>(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [debounced, setDebounced] = useState('')
  const [diaries, setDiaries] = useState<DiarySummary[]>([])
  const [tradePlans, setTradePlans] = useState<TradePlanResponse[]>([])
  const [userStocks, setUserStocks] = useState<UserStockSearchItem[]>([])
  const [recentVisits, setRecentVisits] = useState<RecentVisit[]>([])
  const [guruResults, setGuruResults] = useState<GuruSearchItem[]>([])
  const [stockResults, setStockResults] = useState<GuruStockSearchItem[]>([])
  const [researchSearching, setResearchSearching] = useState(false)
  const [searching, setSearching] = useState(false)
  const [failed, setFailed] = useState(false)
  const [active, setActive] = useState(0)

  const close = useCallback(() => {
    setOpen(false)
    if (dialog.current?.open) dialog.current.close()
    requestAnimationFrame(() => trigger.current?.focus())
  }, [])

  const show = useCallback(() => {
    trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const cached = getFreshPaletteCache(session.revision)
    setQuery('')
    setDebounced('')
    setDiaries(cached ? cached.diaries : [])
    setTradePlans(cached ? cached.tradePlans : [])
    setUserStocks(cached ? cached.userStocks : [])
    setRecentVisits(readRecentVisits())
    setGuruResults([])
    setStockResults([])
    setFailed(false)
    setSearching(false)
    setActive(0)
    setOpen(true)
  }, [session.revision])

  useEffect(() => {
    if (session.authenticated !== true) return
    const invalidate = () => invalidatePaletteCache()
    window.addEventListener('diary-quick-saved', invalidate)
    window.addEventListener('diary-saved', invalidate)
    window.addEventListener('trade-plan-saved', invalidate)
    window.addEventListener('diary-reminders-changed', invalidate)
    window.addEventListener('diary-price-alerts-changed', invalidate)
    window.addEventListener('diary-watchlist-changed', invalidate)
    return () => {
      window.removeEventListener('diary-quick-saved', invalidate)
      window.removeEventListener('diary-saved', invalidate)
      window.removeEventListener('trade-plan-saved', invalidate)
      window.removeEventListener('diary-reminders-changed', invalidate)
      window.removeEventListener('diary-price-alerts-changed', invalidate)
      window.removeEventListener('diary-watchlist-changed', invalidate)
    }
  }, [session.authenticated])

  useEffect(() => {
    if (session.authenticated !== true) return
    function key(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey) return
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') return
      event.preventDefault()
      if (open) close()
      else show()
    }
    window.addEventListener('keydown', key)
    window.addEventListener(OPEN_EVENT, show)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener(OPEN_EVENT, show)
    }
  }, [session.authenticated, open, close, show])

  useEffect(() => {
    if (open) dialog.current?.showModal()
  }, [open])
  useEffect(() => {
    if (session.authenticated === false) {
      invalidatePaletteCache()
      close()
    }
  }, [session.authenticated, close])
  // A navigation means the reader has arrived; the palette must not survive it.
  useEffect(() => {
    close()
  }, [location.key, close])

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [query])

  useEffect(() => {
    if (!open) return
    // An empty or one-character Latin query shows recent diaries instead of
    // searching; a single CJK character already carries a complete word/intent.
    const search = hasSearchableLength(debounced) ? debounced : undefined
    const cached = !search ? getFreshPaletteCache(session.revision) : null
    const controller = new AbortController()
    if (!cached) setSearching(true)
    setFailed(false)
    api
      .GET('/api/diaries/summary', {
        params: { query: { page: 1, limit: MAX_DIARIES, sortBy: 'date-desc', ...(search ? { search } : {}) } },
        ...(search ? { headers: { 'x-diary-search-snippet': '1' } } : {}),
        signal: controller.signal,
      })
      .then(result => {
        if (controller.signal.aborted) return
        if (!result.response.ok || !result.data) {
          if (!cached) {
            setFailed(true)
            setDiaries([])
          }
          return
        }
        const parsed = diarySummaryListResponseSchema.parse(result.data).data
        setDiaries(parsed)
        if (!search && session.revision) {
          const prev = paletteCache && paletteCache.revision === session.revision ? paletteCache : null
          paletteCache = {
            revision: session.revision,
            loadedAt: Date.now(),
            diaries: parsed,
            tradePlans: prev ? prev.tradePlans : [],
            userStocks: prev ? prev.userStocks : [],
          }
        }
      })
      .catch(() => {
        if (!controller.signal.aborted && !cached) {
          setFailed(true)
          setDiaries([])
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setSearching(false)
      })
    return () => controller.abort()
  }, [open, debounced, session.revision])

  useEffect(() => {
    if (!open || !hasSearchableLength(debounced)) {
      setGuruResults([])
      setStockResults([])
      setResearchSearching(false)
      return
    }
    const controller = new AbortController()
    setResearchSearching(true)
    const guruQuery = guruDirectoryQuerySchema.parse({ search: debounced, page: 1, limit: MAX_DIARIES, sort: 'az' })
    const stockQuery = guruStocksQuerySchema.parse({
      search: debounced,
      page: 1,
      limit: MAX_DIARIES,
      ranking: 'most-held',
    })
    void Promise.allSettled([
      api.GET('/api/gurus', { params: { query: guruQuery }, signal: controller.signal }),
      api.GET('/api/gurus/stocks', { params: { query: stockQuery }, signal: controller.signal }),
    ])
      .then(([guruResult, stockResult]) => {
        if (controller.signal.aborted) return
        if (guruResult.status === 'fulfilled' && guruResult.value.response.ok) {
          const parsed = guruDirectoryResponseSchema.safeParse(guruResult.value.data)
          setGuruResults(parsed.success ? parsed.data.data : [])
        } else setGuruResults([])
        if (stockResult.status === 'fulfilled' && stockResult.value.response.ok) {
          const parsed = guruStocksResponseSchema.safeParse(stockResult.value.data)
          setStockResults(parsed.success ? parsed.data.data.items : [])
        } else setStockResults([])
      })
      .finally(() => {
        if (!controller.signal.aborted) setResearchSearching(false)
      })
    return () => controller.abort()
  }, [open, debounced, session.revision])

  useEffect(() => {
    if (!open || session.authenticated !== true) return
    const controller = new AbortController()
    void Promise.allSettled([
      api.GET('/api/trade-plans', {
        params: { query: { page: 1, limit: 20, sortBy: 'updatedAt-desc' } },
        signal: controller.signal,
      }),
      api.GET('/api/stocks/holdings', { signal: controller.signal }),
      api.GET('/api/stocks/watchlist', { signal: controller.signal }),
    ]).then(([plansResult, holdingsResult, watchlistResult]) => {
      if (controller.signal.aborted) return
      const nextPlans =
        plansResult.status === 'fulfilled' && plansResult.value.response.ok
          ? (() => {
              const parsed = tradePlanListResponseSchema.safeParse(plansResult.value.data)
              return parsed.success ? parsed.data.data : []
            })()
          : null
      if (nextPlans !== null) setTradePlans(nextPlans)
      const seen = new Map<string, UserStockSearchItem>()
      if (holdingsResult.status === 'fulfilled' && holdingsResult.value.response.ok) {
        const parsed = holdingsResponseSchema.safeParse(holdingsResult.value.data)
        if (parsed.success) {
          for (const holding of parsed.data) {
            seen.set(holding.symbol, { symbol: holding.symbol, source: 'holding' })
          }
        }
      }
      if (watchlistResult.status === 'fulfilled' && watchlistResult.value.response.ok) {
        const parsed = stockWatchlistResponseSchema.safeParse(watchlistResult.value.data)
        if (parsed.success) {
          for (const item of parsed.data.items) {
            const existing = seen.get(item.stock.symbol)
            if (existing) {
              if (item.stock.name) existing.name = item.stock.name
            } else {
              seen.set(item.stock.symbol, { symbol: item.stock.symbol, name: item.stock.name, source: 'watchlist' })
            }
          }
        }
      }
      const nextStocks = Array.from(seen.values())
      setUserStocks(nextStocks)
      if (session.revision) {
        const prev = paletteCache && paletteCache.revision === session.revision ? paletteCache : null
        paletteCache = {
          revision: session.revision,
          loadedAt: Date.now(),
          diaries: prev ? prev.diaries : [],
          tradePlans: nextPlans ?? (prev ? prev.tradePlans : []),
          userStocks: nextStocks,
        }
      }
    })
    return () => controller.abort()
  }, [open, session.authenticated, session.revision])

  const results = useMemo<Result[]>(() => {
    const text = debounced
    const symbol = symbolCandidate(text)
    const matched = destinations(locale)
      .filter(destination => role === 'ADMIN' || !destination.admin)
      .map(destination => {
        const label = destinationLabel(destination, locale)
        const score = matchScore(label, text)
        return score === null ? null : { destination, label, score }
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
      .sort((a, b) => a.score - b.score || a.label.localeCompare(b.label))
      .slice(0, MAX_DESTINATIONS)
    const explicitTicker =
      symbol !== null && (/[.\d-]/.test(text) || text === symbol || (matched.length === 0 && diaries.length === 0))
    const encodedSymbol = symbol ? encodeURIComponent(symbol) : ''
    const companyEntry: Result[] = symbol
      ? [
          {
            key: `symbol:${symbol}:hub`,
            path: `/stocks/${encodedSymbol}`,
            label: symbol,
            detail: c.openCompany,
            icon: 'chart',
            section: c.company,
          },
          {
            key: `symbol:${symbol}:thesis`,
            path: `/stocks/${encodedSymbol}/thesis`,
            label: `${symbol} · ${c.openThesis}`,
            icon: 'book',
            section: c.company,
          },
          {
            key: `symbol:${symbol}:quick`,
            path: `/diaries/quick?symbol=${encodedSymbol}&source=company`,
            label: `${symbol} · ${c.quickNoteFor}`,
            icon: 'pen',
            section: c.company,
          },
          {
            key: `symbol:${symbol}:plan`,
            path: `/trade-plans/new?symbol=${encodedSymbol}`,
            label: `${symbol} · ${c.newPlanFor}`,
            icon: 'clipboard',
            section: c.company,
          },
        ]
      : []
    const userStockEntries: Result[] = (
      text
        ? userStocks
            .map(item => {
              const target = item.name ? `${item.symbol} ${item.name}` : item.symbol
              const score = matchScore(target, text)
              return score === null ? null : { item, score }
            })
            .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
            .sort((a, b) => a.score - b.score || a.item.symbol.localeCompare(b.item.symbol))
            .slice(0, MAX_DIARIES)
            .map(entry => entry.item)
        : userStocks.slice(0, 4)
    ).map(item => ({
      key: `mystock:${item.symbol}`,
      path: `/stocks/${encodeURIComponent(item.symbol)}`,
      label: item.name ? `${item.symbol} · ${item.name}` : item.symbol,
      detail: item.source === 'holding' ? c.holdingLabel : c.watchlistLabel,
      icon: 'chart',
      section: c.myStocks,
    }))
    const tradePlanEntries: Result[] = (
      text
        ? tradePlans
            .map(plan => {
              const score = matchScore(`${plan.symbol} ${plan.setupType ?? ''} ${plan.status}`, text)
              return score === null ? null : { plan, score }
            })
            .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
            .sort((a, b) => a.score - b.score)
            .slice(0, MAX_DIARIES)
            .map(entry => entry.plan)
        : tradePlans.slice(0, 3)
    ).map(plan => ({
      key: `plan:${plan.id}`,
      path: `/trade-plans/${plan.id}`,
      label: plan.setupType ? `${plan.symbol} · ${plan.setupType}` : plan.symbol,
      detail: plan.status,
      icon: 'clipboard',
      section: c.tradePlans,
    }))
    const nextTheme = theme === 'system' ? 'dark' : theme === 'dark' ? 'light' : 'system'
    const nextMarketColor = marketColor === 'standard' ? 'cn' : marketColor === 'cn' ? 'cb' : 'standard'
    const allActions: Result[] = [
      { key: 'action:quick', path: '/diaries/quick', label: c.actionQuickDiary, icon: 'pen', section: c.quickActions },
      { key: 'action:full', path: '/diaries/new', label: c.actionFullDiary, icon: 'book', section: c.quickActions },
      {
        key: 'action:plan',
        path: '/trade-plans/new',
        label: c.actionNewPlan,
        icon: 'clipboard',
        section: c.quickActions,
      },
      {
        key: 'action:theme',
        path: '',
        label: c.actionToggleTheme,
        detail: t(theme),
        icon: 'zap',
        section: c.quickActions,
        onSelect: () => setTheme(nextTheme),
      },
      {
        key: 'action:market-color',
        path: '',
        label: c.actionCycleMarketColor,
        detail: t(marketColor === 'standard' ? 'marketStandard' : marketColor === 'cn' ? 'marketCn' : 'marketCb'),
        icon: 'star',
        section: c.quickActions,
        onSelect: () => setMarketColor(nextMarketColor),
      },
      {
        key: 'action:shortcuts',
        path: '',
        label: extra.actionShortcuts,
        icon: 'compass',
        section: c.quickActions,
        onSelect: () => {
          requestAnimationFrame(() => window.dispatchEvent(new Event(OPEN_SHORTCUTS_EVENT)))
        },
      },
    ]
    const quickActionEntries = text
      ? allActions.filter(item => matchScore(`${item.label} ${item.detail ?? ''}`, text) !== null)
      : allActions
    const recentVisitEntries: Result[] = !text
      ? recentVisits.map(visit => ({
          key: `recent-visit:${visit.path}`,
          path: visit.path,
          label: visit.label,
          detail:
            visit.kind === 'stock' ? extra.visitStock : visit.kind === 'diary' ? extra.visitDiary : extra.visitPlan,
          icon: visit.kind === 'stock' ? 'chart' : visit.kind === 'diary' ? 'book' : 'clipboard',
          section: extra.recentVisits,
        }))
      : []
    const destinationEntries: Result[] = matched.map(entry => ({
      key: `go:${entry.destination.path}`,
      path: entry.destination.path,
      label: entry.label,
      icon: entry.destination.icon,
      section: c.goTo,
    }))
    const diaryEntries: Result[] = diaries.map(diary => ({
      key: `diary:${diary.id}`,
      path: `/diaries/${diary.id}`,
      label: diary.title,
      detail: diary.date,
      icon: 'book',
      section: hasSearchableLength(text) ? c.diaries : c.recent,
    }))
    const searchAllEntry: Result[] = hasSearchableLength(text)
      ? [
          {
            key: `search-all:${text}`,
            path: `/diaries?search=${encodeURIComponent(text)}`,
            label: `${c.searchAllDiaries}: "${text}"`,
            icon: 'book',
            section: c.diaries,
          },
        ]
      : []
    return [
      ...(explicitTicker ? companyEntry : []),
      ...userStockEntries,
      ...tradePlanEntries,
      ...diaryEntries,
      ...recentVisitEntries,
      ...searchAllEntry,
      ...guruResults.map(guru => ({
        key: `guru:${guru.profile.slug}`,
        path: `/gurus/${guru.profile.slug}`,
        label: guru.profile.name,
        detail: guru.profile.managerName,
        icon: 'compass' as IconName,
        section: c.gurus,
      })),
      ...stockResults.map(stock => ({
        key: `stock-guru:${stock.securityId}`,
        path: stock.ticker ? `/stocks/${encodeURIComponent(stock.ticker)}/gurus` : '/gurus/stocks',
        label: stock.company,
        detail: stock.ticker ?? undefined,
        icon: 'chart' as IconName,
        section: c.stocks,
      })),
      ...quickActionEntries,
      ...destinationEntries,
      ...(!explicitTicker ? companyEntry : []),
    ]
  }, [
    debounced,
    diaries,
    userStocks,
    tradePlans,
    recentVisits,
    guruResults,
    stockResults,
    locale,
    role,
    c,
    extra,
    theme,
    setTheme,
    marketColor,
    setMarketColor,
    t,
  ])

  const snippets = useMemo(() => new Map(diaries.map(diary => [`diary:${diary.id}`, diary.searchSnippet])), [diaries])
  const scrollTargetRef = useRef(false)

  useEffect(() => {
    setActive(0)
  }, [debounced, diaries.length, guruResults.length, stockResults.length])

  useEffect(() => {
    if (!open || !scrollTargetRef.current) return
    scrollTargetRef.current = false
    const current = results[active]
    if (!current) return
    const element = dialog.current?.querySelector<HTMLElement>(`#palette-${CSS.escape(current.key)}`)
    element?.scrollIntoView({ block: 'nearest' })
  }, [active, open, results])

  function keys(event: React.KeyboardEvent) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (results.length === 0) return
      const delta = event.key === 'ArrowDown' ? 1 : -1
      scrollTargetRef.current = true
      setActive(current => (current + delta + results.length) % results.length)
      return
    }
    if (event.key === 'Enter') {
      const result = results[active]
      if (!result) return
      event.preventDefault()
      close()
      if (result.onSelect) result.onSelect()
      else navigate(result.path)
    }
  }

  if (session.authenticated !== true) return null

  let section = ''
  return (
    <dialog
      ref={dialog}
      className="palette-dialog"
      aria-label={c.title}
      onCancel={event => {
        event.preventDefault()
        close()
      }}
      onClick={event => {
        if (event.target === event.currentTarget) close()
      }}
    >
      <div className="palette-panel">
        <div className="palette-search">
          <Icon name="compass" size={18} aria-hidden="true" />
          <input
            ref={input}
            type="search"
            autoFocus
            value={query}
            role="combobox"
            aria-expanded
            aria-controls="palette-results"
            aria-label={c.title}
            aria-activedescendant={results[active] ? `palette-${results[active].key}` : undefined}
            placeholder={c.placeholder}
            onChange={event => setQuery(event.target.value)}
            onKeyDown={keys}
          />
          {query && (
            <button
              type="button"
              className="quiet-button button-compact"
              onClick={() => {
                setQuery('')
                input.current?.focus()
              }}
            >
              {c.clear}
            </button>
          )}
          <button type="button" className="secondary" onClick={close}>
            {t('close')}
          </button>
        </div>
        {failed && (
          <p className="palette-note" role="alert">
            {c.failed}
          </p>
        )}
        {(searching || researchSearching) && results.length === 0 && (
          <p className="palette-note" role="status">
            {c.searching}
          </p>
        )}
        {!searching && !researchSearching && results.length === 0 && !failed && (
          <p className="palette-note" role="status">
            {c.empty}
          </p>
        )}
        <ul className="palette-results" id="palette-results" role="listbox" aria-label={c.title}>
          {results.map((result, index) => {
            const heading = result.section !== section ? result.section : null
            section = result.section
            const snippet = snippets.get(result.key)
            return (
              <li key={result.key}>
                {heading && (
                  <p className="palette-section" aria-hidden="true">
                    {heading}
                  </p>
                )}
                {/* A real option row, activated by click or by Enter on the input;
                onMouseMove updates only when the pointer actually moves so resting
                the cursor never steals the keyboard's active position. */}
                <button
                  type="button"
                  role="option"
                  id={`palette-${result.key}`}
                  aria-selected={index === active}
                  className={index === active ? 'palette-option is-active' : 'palette-option'}
                  onMouseMove={() => {
                    if (active !== index) setActive(index)
                  }}
                  onClick={() => {
                    close()
                    if (result.onSelect) result.onSelect()
                    else navigate(result.path)
                  }}
                >
                  <Icon name={result.icon} size={17} aria-hidden="true" />
                  <span className="palette-label">
                    <span className="palette-title">{result.label}</span>
                    {snippet && <Snippet snippet={snippet} />}
                  </span>
                  {result.detail && <span className="palette-detail">{result.detail}</span>}
                </button>
              </li>
            )
          })}
        </ul>
        <p className="palette-hint">{c.hint}</p>
      </div>
    </dialog>
  )
}
