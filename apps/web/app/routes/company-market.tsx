import { CompanyContext } from '../company-context'
import { buildCapturePath, captureContextForCompanySymbol } from '../capture-context'
import { StockNotes } from '../stock-notes'
import type { CompanyHubResponse } from '@diary/contracts/company-hub'
import {
  stockSymbolSchema,
  stockWatchlistCreateRequestSchema,
  stockWatchlistResponseSchema,
} from '@diary/contracts/watchlist'
import { Evidence } from '../evidence'
import { StockGuruPanel } from '../stock-guru-panel'
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { marketSymbolSchema, type MarketQuote, type MarketHistorical, type MarketRange } from '@diary/contracts/market'
import { ActionButton, api, Disclosure, DisclosureSummary, LoadingBlock, useUi } from '../ui'
import { defineCopy } from '../locale-copy'
import { apiFailure, FailureNotice, type Failure } from '../api-error'
import { useSessionState } from '../session'
import {
  formatAmount,
  formatDay,
  formatInstantUtc,
  formatMarketValue,
  formatSignedPercent,
  marketClass,
} from '../market-display'
import './company-market.css'

const copy = {
  'zh-TW': {
    title: '市場研究',
    intro: '查詢個股或指數的最新報價與歷史收盤價。',
    symbol: '股票或指數代號',
    open: '查看行情',
    invalid: '請輸入有效代號，例如 AAPL、SPY 或 SPX。',
    quote: '最新報價',
    price: '價格',
    currency: '貨幣',
    previous: '前收盤價',
    change: '變動',
    percent: '變動百分比',
    state: '市場狀態',
    time: '報價時間',
    unknown: '未提供',
    refresh: '更新報價',
    refreshing: '正在更新，暫時顯示上次確認的資料。',
    stale: '目前顯示上次成功取得的資料；供應商暫時未能更新。',
    fetched: '資料取得時間',
    history: '歷史收盤價',
    range: '歷史範圍',
    date: '日期（UTC）',
    close: '收盤價',
    empty: '這個範圍沒有可用的歷史價格。',
    showHistory: '顯示歷史收盤價',
    quoteError: '未能取得報價。請重試，或檢查代號。',
    historyError: '未能取得歷史價格。請重試或選擇其他範圍。',
    previousPage: '上一頁',
    nextPage: '下一頁',
    page: '頁',
    personal: '登入後可開始記錄自己的投資判斷。',
    signIn: '登入',
    readSource: '資料來源：Yahoo Finance。',
    sections: '這個公司的區段',
    jump: {
      research: '你的公司研究',
      gurus: '大師持倉',
      quote: '最新報價',
      history: '歷史收盤價',
      notes: '公司筆記',
      evidence: '研究證據',
    },
    ranges: ['一個月', '三個月', '六個月', '一年', '五年', '全部'],
    states: { REGULAR: '交易時段', CLOSED: '休市', PRE: '盤前', PREPRE: '盤前', POST: '盤後', POSTPOST: '盤後' },
  },
  'zh-CN': {
    title: '市场研究',
    intro: '查询个股或指数的最新报价与历史收盘价。',
    symbol: '股票或指数代码',
    open: '查看行情',
    invalid: '请输入有效代码，例如 AAPL、SPY 或 SPX。',
    quote: '最新报价',
    price: '价格',
    currency: '货币',
    previous: '前收盘价',
    change: '变动',
    percent: '变动百分比',
    state: '市场状态',
    time: '报价时间',
    unknown: '未提供',
    refresh: '更新报价',
    refreshing: '正在更新，暂时显示上次确认的数据。',
    stale: '目前显示上次成功获取的数据；供应商暂时无法更新。',
    fetched: '数据获取时间',
    history: '历史收盘价',
    range: '历史范围',
    date: '日期（UTC）',
    close: '收盘价',
    empty: '这个范围没有可用的历史价格。',
    showHistory: '显示历史收盘价',
    quoteError: '无法获取报价。请重试，或检查代码。',
    historyError: '无法获取历史价格。请重试或选择其他范围。',
    previousPage: '上一页',
    nextPage: '下一页',
    page: '页',
    personal: '登录后可开始记录自己的投资判断。',
    signIn: '登录',
    readSource: '数据来源：Yahoo Finance。',
    sections: '这个公司的区段',
    jump: {
      research: '你的公司研究',
      gurus: '大师持仓',
      quote: '最新报价',
      history: '历史收盘价',
      notes: '公司笔记',
      evidence: '研究证据',
    },
    ranges: ['一个月', '三个月', '六个月', '一年', '五年', '全部'],
    states: { REGULAR: '交易时段', CLOSED: '休市', PRE: '盘前', PREPRE: '盘前', POST: '盘后', POSTPOST: '盘后' },
  },
  en: {
    title: 'Market research',
    intro: 'Look up the latest quote and historical closes for any stock or index.',
    symbol: 'Stock or index symbol',
    open: 'View market data',
    invalid: 'Enter a valid symbol, such as AAPL, SPY, or SPX.',
    quote: 'Latest quote',
    price: 'Price',
    currency: 'Currency',
    previous: 'Previous close',
    change: 'Change',
    percent: 'Change percent',
    state: 'Market state',
    time: 'Quote time',
    unknown: 'Not provided',
    refresh: 'Refresh quote',
    refreshing: 'Updating; showing the last confirmed data.',
    stale: 'Showing the last successful data. The provider could not refresh it.',
    fetched: 'Data fetched at',
    history: 'Historical closing prices',
    range: 'History range',
    date: 'Date (UTC)',
    close: 'Close',
    empty: 'No historical prices are available for this range.',
    showHistory: 'Show historical closes',
    quoteError: 'Unable to get a quote. Try again or check the symbol.',
    historyError: 'Unable to get historical prices. Try again or select another range.',
    previousPage: 'Previous page',
    nextPage: 'Next page',
    page: 'Page',
    personal: 'Sign in to start recording your own investment reasoning.',
    signIn: 'Sign in',
    readSource: 'Source: Yahoo Finance.',
    sections: 'Sections for this company',
    jump: {
      research: 'Your company research',
      gurus: 'Guru holdings',
      quote: 'Latest quote',
      history: 'Historical closes',
      notes: 'Company notes',
      evidence: 'Research evidence',
    },
    ranges: ['One month', 'Three months', 'Six months', 'One year', 'Five years', 'All history'],
    states: {
      REGULAR: 'Regular session',
      CLOSED: 'Closed',
      PRE: 'Pre-market',
      PREPRE: 'Pre-market',
      POST: 'Post-market',
      POSTPOST: 'Post-market',
    },
  },
}
type ReadState<T> = {
  symbol: string | null
  data: T | null
  pending: boolean
  error: Failure | null
  source: string | null
  fetchedAt: string | null
}
const initial = <T,>(symbol: string | null = null): ReadState<T> => ({
  symbol,
  data: null,
  pending: true,
  error: null,
  source: null,
  fetchedAt: null,
})
const ranges: MarketRange[] = ['1mo', '3mo', '6mo', '1y', '5y', 'max']
const watchlistHeaders = { 'x-watchlist-features': 'management-v1' } as const
const MarketChart = lazy(() => import('../market-chart'))

const companyActionCopy = defineCopy(
  {
    addWatchlist: '加入關注清單',
    inWatchlist: '已在關注清單（移除）',
    watchlistAdded: '已加入關注清單。',
    watchlistRemoved: '已從關注清單移除。',
    watchlistFailed: '暫時無法更新關注清單。',
    logTrade: '記錄交易',
    tradePlan: '建立交易計劃',
    positionSizing: '計算倉位',
    priceAlert: '價格提醒',
    thesis: '投資論點',
  },
  {
    'zh-CN': {
      addWatchlist: '加入关注清单',
      inWatchlist: '已在关注清单（移除）',
      watchlistAdded: '已加入关注清单。',
      watchlistRemoved: '已从关注清单移除。',
      watchlistFailed: '暂时无法更新关注清单。',
      logTrade: '记录交易',
      tradePlan: '创建交易计划',
      positionSizing: '计算仓位',
      priceAlert: '价格提醒',
      thesis: '投资论点',
    },
    en: {
      addWatchlist: 'Add to watchlist',
      inWatchlist: 'In watchlist (remove)',
      watchlistAdded: 'Added to watchlist.',
      watchlistRemoved: 'Removed from watchlist.',
      watchlistFailed: 'Unable to update watchlist.',
      logTrade: 'Log trade',
      tradePlan: 'Create trade plan',
      positionSizing: 'Position sizing',
      priceAlert: 'Price alert',
      thesis: 'Investment thesis',
    },
  },
)

function CompanyWatchlistToggle({ symbol }: { symbol: string }) {
  const { locale } = useUi()
  const c = companyActionCopy[locale]
  const [itemId, setItemId] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [pending, setPending] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    setLoaded(false)
    setItemId(null)
    setStatus('')
    setError('')
    api
      .GET('/api/stocks/watchlist', { headers: watchlistHeaders, signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted) return
        const parsed = stockWatchlistResponseSchema.safeParse(result.data)
        if (result.response.ok && parsed.success) {
          const match = parsed.data.items.find(item => item.stock.symbol.toUpperCase() === symbol.toUpperCase())
          setItemId(match?.id ?? null)
          setLoaded(true)
        }
      })
      .catch(() => {})
    return () => controller.abort()
  }, [symbol])

  async function toggle() {
    if (pending || !loaded) return
    setPending(true)
    setStatus('')
    setError('')
    try {
      if (itemId) {
        const result = await api.DELETE('/api/stocks/watchlist/{id}', { params: { path: { id: itemId } } })
        if (!result.response.ok) {
          setError(c.watchlistFailed)
          return
        }
        setItemId(null)
        setStatus(c.watchlistRemoved)
      } else {
        const body = stockWatchlistCreateRequestSchema.parse({ symbol })
        const result = await api.POST('/api/stocks/watchlist', { headers: watchlistHeaders, body })
        if (!result.response.ok || !result.data) {
          setError(c.watchlistFailed)
          return
        }
        setItemId(result.data.id)
        setStatus(c.watchlistAdded)
      }
    } catch {
      setError(c.watchlistFailed)
    } finally {
      setPending(false)
    }
  }

  return (
    <span className="company-watchlist-toggle">
      <ActionButton
        type="button"
        className="secondary button-compact"
        data-testid="company-watchlist-toggle"
        disabled={!loaded}
        pending={pending}
        aria-pressed={Boolean(itemId)}
        onClick={() => void toggle()}
      >
        {itemId ? c.inWatchlist : c.addWatchlist}
      </ActionButton>
      {status && (
        <span className="muted" role="status">
          {status}
        </span>
      )}
      {error && (
        <span className="error" role="alert">
          {error}
        </span>
      )}
    </span>
  )
}

export default function CompanyMarket() {
  const { locale, t } = useUi()
  const text = copy[locale]
  const session = useSessionState()
  const params = useParams()
  const parsed = marketSymbolSchema.safeParse(params.symbol)
  const symbol = parsed.success ? parsed.data : ''
  const navigate = useNavigate()
  const [input, setInput] = useState(params.symbol ?? '')
  const [inputError, setInputError] = useState(false)
  const [quote, setQuote] = useState<ReadState<MarketQuote>>(initial)
  const [history, setHistory] = useState<ReadState<MarketHistorical>>(initial)
  const [range, setRange] = useState<MarketRange>('1y')
  const [page, setPage] = useState(0)
  const [mounted, setMounted] = useState(false)
  const [hubData, setHubData] = useState<CompanyHubResponse | null>(null)
  const quoteVersion = useRef(0)
  const historyVersion = useRef(0)
  useEffect(() => {
    setMounted(true)
  }, [])
  const number = (value: number | null) => formatAmount(locale, value)
  const signed = (value: number | null) => formatMarketValue(locale, value, 2)
  const capture = useMemo(() => captureContextForCompanySymbol(symbol), [symbol])
  const captureCopy =
    locale === 'en'
      ? {
          record: 'Record a thought',
          full: 'Write a full diary',
          unsupported: 'This market symbol cannot be linked to a diary, so diary writing is not available here.',
        }
      : locale === 'zh-CN'
        ? {
            record: '记录想法',
            full: '写完整日记',
            unsupported: '此市场代码无法关联日记，因此这里不提供日记书写入口。',
          }
        : {
            record: '記錄想法',
            full: '寫完整日記',
            unsupported: '此市場代號無法關聯日記，因此這裡不提供日記書寫入口。',
          }
  const instant = (value: string | null) => (value === null ? text.unknown : formatInstantUtc(locale, value))
  async function loadQuote(bypass = false) {
    const version = ++quoteVersion.current
    setQuote(current =>
      current.symbol === symbol && current.data ? { ...current, pending: true, error: null } : initial(symbol),
    )
    try {
      const result = await api.GET('/api/market/quote/{symbol}', {
        params: { path: { symbol }, query: bypass ? { nocache: '1' } : {} },
      })
      if (version !== quoteVersion.current) return
      if (result.response.ok) {
        setQuote({
          symbol,
          data: result.data ?? null,
          pending: false,
          error: null,
          source: result.response.headers.get('x-market-data-source'),
          fetchedAt: result.response.headers.get('x-market-data-fetched-at'),
        })
      } else {
        const failure = apiFailure(result.error, text.quoteError)
        setQuote(current =>
          bypass && current.symbol === symbol && current.data
            ? { ...current, pending: false, error: failure }
            : { ...initial(symbol), pending: false, error: failure },
        )
      }
    } catch {
      if (version === quoteVersion.current) {
        const failure = apiFailure(null, text.quoteError)
        setQuote(current =>
          bypass && current.symbol === symbol && current.data
            ? { ...current, pending: false, error: failure }
            : { ...initial(symbol), pending: false, error: failure },
        )
      }
    }
  }
  async function loadHistory() {
    const version = ++historyVersion.current
    setHistory(current =>
      current.symbol === symbol && current.data ? { ...current, pending: true, error: null } : initial(symbol),
    )
    setPage(0)
    try {
      const result = await api.GET('/api/market/historical', { params: { query: { symbol, range } } })
      if (version !== historyVersion.current) return
      if (result.response.ok) {
        setHistory({
          symbol,
          data: result.data ?? null,
          pending: false,
          error: null,
          source: result.response.headers.get('x-market-data-source'),
          fetchedAt: result.response.headers.get('x-market-data-fetched-at'),
        })
      } else {
        setHistory({
          ...initial(symbol),
          pending: false,
          error: apiFailure(result.error, text.historyError),
        })
      }
    } catch {
      if (version === historyVersion.current)
        setHistory({ ...initial(symbol), pending: false, error: apiFailure(null, text.historyError) })
    }
  }
  useEffect(() => {
    setInput(params.symbol ?? '')
    setInputError(false)
    if (symbol) void loadQuote()
    return () => {
      quoteVersion.current++
    }
  }, [symbol])
  useEffect(() => {
    if (symbol) void loadHistory()
    return () => {
      historyVersion.current++
    }
  }, [symbol, range])
  function lookup(event: FormEvent) {
    event.preventDefault()
    const value = marketSymbolSchema.safeParse(input)
    setInputError(!value.success)
    if (value.success) navigate(`/stocks/${encodeURIComponent(value.data)}`)
  }
  const quoteFailure = useMemo(
    () => (quote.error ? { ...quote.error, message: text.quoteError } : null),
    [quote.error, text.quoteError],
  )
  const historyFailure = useMemo(
    () => (history.error ? { ...history.error, message: text.historyError } : null),
    [history.error, text.historyError],
  )
  const actionsCopy = companyActionCopy[locale]
  const positionSizingHref = `/tools/position-sizing?symbol=${encodeURIComponent(symbol)}${
    quote.data && quote.data.regularMarketPrice > 0
      ? `&price=${encodeURIComponent(String(quote.data.regularMarketPrice))}`
      : ''
  }`
  const rows = history.data ? [...history.data].reverse() : []
  const count = Math.max(1, Math.ceil(rows.length / 50))
  const company = stockSymbolSchema.safeParse(symbol).success
  const personal = company && session.authenticated === true
  useEffect(() => {
    if (!personal) setHubData(null)
  }, [symbol, personal])
  // Eight jobs share this address and each is independently useful, so the page
  // stays one page and gains a way into each of them. Only the sections that
  // actually render are listed.
  const jump = [
    ...(personal ? [['company-research', text.jump.research]] : []),
    ...(company ? [['company-gurus', text.jump.gurus]] : []),
    ...(symbol
      ? [
          ['market-quote', text.jump.quote],
          ['market-history', text.jump.history],
        ]
      : []),
    ...(personal
      ? [
          ['company-notes', text.jump.notes],
          ['company-evidence', text.jump.evidence],
        ]
      : []),
  ]
  return (
    <section className="company-market">
      <h1>{symbol || text.title}</h1>
      <p className="lede">{text.intro}</p>
      {symbol && (
        <div className="market-capture">
          {capture ? (
            <>
              <Link className="button" to={buildCapturePath('quick', capture)}>
                {captureCopy.record}
              </Link>
              <Link className="button secondary" to={buildCapturePath('new', capture)}>
                {captureCopy.full}
              </Link>
              {personal && (
                <>
                  <Link
                    className="button quiet-button button-compact"
                    to={`/diaries/new?symbol=${encodeURIComponent(symbol)}&source=company&open=transactions`}
                  >
                    {actionsCopy.logTrade}
                  </Link>
                  <Link
                    className="button quiet-button button-compact"
                    to={`/trade-plans/new?symbol=${encodeURIComponent(symbol)}`}
                  >
                    {actionsCopy.tradePlan}
                  </Link>
                  <Link
                    className="button quiet-button button-compact"
                    to={`/stocks/alerts?symbol=${encodeURIComponent(symbol)}`}
                  >
                    {actionsCopy.priceAlert}
                  </Link>
                  <Link
                    className="button quiet-button button-compact"
                    to={`/stocks/${encodeURIComponent(symbol)}/thesis`}
                  >
                    {actionsCopy.thesis}
                  </Link>
                </>
              )}
              <Link className="button quiet-button button-compact" to={positionSizingHref}>
                {actionsCopy.positionSizing}
              </Link>
              {personal && <CompanyWatchlistToggle symbol={symbol} />}
            </>
          ) : (
            <p className="muted">{captureCopy.unsupported}</p>
          )}
        </div>
      )}
      {jump.length > 1 && (
        <nav className="company-sections" aria-label={text.sections}>
          <ul>
            {jump.map(([id, label]) => (
              <li key={id}>
                <a href={`#${id}`}>{label}</a>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <form className="market-lookup" onSubmit={lookup}>
        <label>
          {text.symbol}
          <input
            value={input}
            onChange={event => setInput(event.target.value)}
            required
            maxLength={32}
            autoCapitalize="characters"
            spellCheck={false}
            aria-invalid={inputError || !symbol || undefined}
            aria-describedby={inputError || !symbol ? 'symbol-error' : undefined}
          />
        </label>
        <button className="secondary" type="submit">
          {text.open}
        </button>
      </form>
      {(inputError || !symbol) && (
        <p id="symbol-error" className="error" role="alert">
          {text.invalid}
        </p>
      )}
      {personal && (
        <div id="company-research" tabIndex={-1}>
          <CompanyContext key={`context-${symbol}`} symbol={symbol} onLoaded={setHubData} />
        </div>
      )}
      {company && (
        <div id="company-gurus" tabIndex={-1}>
          <StockGuruPanel key={`guru-context-${symbol}`} symbol={symbol} />
        </div>
      )}
      {symbol && (
        <>
          <section
            id="market-quote"
            tabIndex={-1}
            className="market-section"
            aria-labelledby="market-quote-title"
            aria-busy={quote.pending || undefined}
          >
            <div className="market-heading">
              <h2 id="market-quote-title">{text.quote}</h2>
              <ActionButton
                type="button"
                className="secondary"
                pending={quote.pending}
                onClick={() => void loadQuote(true)}
              >
                {text.refresh}
              </ActionButton>
            </div>
            {quoteFailure && <FailureNotice failure={quoteFailure} id="quote-error" />}
            {quote.pending && !quote.data ? (
              <LoadingBlock label={t('loading')} variant="metrics" lines={2} />
            ) : (
              quote.data && (
                <>
                  {quote.pending && (
                    <p role="status" className="muted">
                      {text.refreshing}
                    </p>
                  )}
                  {quote.source === 'stale' && (
                    <p role="status" className="market-stale">
                      {text.stale}
                    </p>
                  )}
                  <dl className="market-metrics">
                    <div>
                      <dt>{text.price}</dt>
                      <dd data-testid="market-price">{number(quote.data.regularMarketPrice)}</dd>
                    </div>
                    <div>
                      <dt>{text.currency}</dt>
                      <dd>{quote.data.currency ?? text.unknown}</dd>
                    </div>
                    <div>
                      <dt>{text.previous}</dt>
                      <dd>{number(quote.data.previousClose)}</dd>
                    </div>
                    <div>
                      <dt>{text.change}</dt>
                      <dd className={marketClass(quote.data.change)}>{signed(quote.data.change)}</dd>
                    </div>
                    <div>
                      <dt>{text.percent}</dt>
                      <dd className={marketClass(quote.data.changePercent)}>
                        {formatSignedPercent(locale, quote.data.changePercent)}
                      </dd>
                    </div>
                    <div>
                      <dt>{text.state}</dt>
                      <dd>
                        {quote.data.marketState
                          ? (text.states[quote.data.marketState as keyof typeof text.states] ?? quote.data.marketState)
                          : text.unknown}
                      </dd>
                    </div>
                  </dl>
                  <p className="market-timestamp">
                    {text.time}:{' '}
                    <time dateTime={quote.data.lastUpdateTime ?? undefined}>{instant(quote.data.lastUpdateTime)}</time>
                  </p>
                  <p className="market-timestamp">
                    {text.fetched}: <time dateTime={quote.fetchedAt ?? undefined}>{instant(quote.fetchedAt)}</time>
                  </p>
                </>
              )
            )}
          </section>
          <section
            id="market-history"
            tabIndex={-1}
            className="market-section"
            aria-labelledby="market-history-title"
            aria-busy={history.pending || undefined}
          >
            <div className="market-heading">
              <h2 id="market-history-title">{text.history}</h2>
              <label>
                {text.range}
                <select value={range} onChange={event => setRange(event.target.value as MarketRange)}>
                  {ranges.map((value, index) => (
                    <option key={value} value={value}>
                      {text.ranges[index]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {mounted && !history.error && (history.pending || rows.length > 0) && (
              <Suspense fallback={null}>
                <MarketChart symbol={symbol} range={range} overlays={personal ? hubData : null} />
              </Suspense>
            )}
            {history.pending && !history.data ? (
              <p role="status">{t('loading')}</p>
            ) : history.error ? (
              <>
                <FailureNotice failure={historyFailure} id="history-error" />
                <button type="button" className="secondary" onClick={() => void loadHistory()}>
                  {t('retry')}
                </button>
              </>
            ) : (
              <>
                {history.pending && (
                  <p role="status" className="muted">
                    {text.refreshing}
                  </p>
                )}
                {history.source === 'stale' && (
                  <p role="status" className="market-stale">
                    {text.stale}
                  </p>
                )}
                {rows.length === 0 ? (
                  <p>{text.empty}</p>
                ) : (
                  <Disclosure className="market-history-details">
                    <DisclosureSummary>
                      {text.showHistory} · {rows.length}
                    </DisclosureSummary>
                    <>
                      <div className="market-table">
                        <table>
                          <caption>
                            {symbol} · {text.history}
                          </caption>
                          <thead>
                            <tr>
                              <th scope="col">{text.date}</th>
                              <th scope="col">{text.close}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {rows.slice(page * 50, page * 50 + 50).map((row, index) => (
                              <tr key={`${row.timestamp}-${index}`}>
                                <td>
                                  <time dateTime={new Date(row.timestamp * 1000).toISOString()}>
                                    {formatDay(new Date(row.timestamp * 1000).toISOString())}
                                  </time>
                                </td>
                                <td>{number(row.close)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      {count > 1 && (
                        <div className="market-pagination">
                          <button
                            className="secondary"
                            disabled={page === 0}
                            onClick={() => setPage(value => value - 1)}
                          >
                            {text.previousPage}
                          </button>
                          <span>
                            {text.page} {page + 1} / {count}
                          </span>
                          <button
                            className="secondary"
                            disabled={page + 1 === count}
                            onClick={() => setPage(value => value + 1)}
                          >
                            {text.nextPage}
                          </button>
                        </div>
                      )}
                    </>
                  </Disclosure>
                )}
              </>
            )}
            <p className="market-timestamp">
              {text.fetched}: <time dateTime={history.fetchedAt ?? undefined}>{instant(history.fetchedAt)}</time>
            </p>
          </section>
          <p className="muted">{text.readSource}</p>
        </>
      )}
      {personal && (
        <p>
          <Link to={`/stocks/alerts?symbol=${encodeURIComponent(symbol)}`}>
            {locale === 'en' ? 'Price reminders' : locale === 'zh-CN' ? '价格提醒' : '價格提醒'}
          </Link>
          {' · '}
          <Link to={`/stocks/${symbol}/thesis`}>
            {locale === 'en' ? 'Investment thesis' : locale === 'zh-CN' ? '投资论点' : '投資論點'}
          </Link>
        </p>
      )}
      {personal && (
        <div id="company-notes" tabIndex={-1}>
          <StockNotes key={`notes-${symbol}`} symbol={symbol} />
        </div>
      )}
      {personal && (
        <div id="company-evidence" tabIndex={-1}>
          <Evidence key={`evidence-${symbol}`} symbol={symbol} collapsed />
        </div>
      )}
      {session.authenticated === false && (
        <p className="market-personal">
          {text.personal} <Link to="/login">{text.signIn}</Link>
        </p>
      )}
    </section>
  )
}
