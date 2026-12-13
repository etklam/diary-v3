import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Link } from 'react-router'
import {
  AreaSeries,
  BarSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type SeriesMarker,
  type SeriesType,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts'
import { marketOhlcvSchema, type MarketInterval, type MarketOhlcvBar, type MarketRange } from '@diary/contracts/market'
import type { CompanyHubDiary, CompanyHubResponse, CompanyHubTrade } from '@diary/contracts/company-hub'
import {
  computeAtr,
  computeBollingerBands,
  computeEma,
  computeHeikinAshi,
  computeMacd,
  computeRsi,
  computeSma,
} from '@diary/domain/indicators'
import {
  computeRulerMetrics,
  createDrawingId,
  filterDrawingsForReplay,
  readChartDrawings,
  writeChartDrawings,
  type ChartDrawing,
  type DrawingAnchor,
  type DrawingTool,
  type RulerMetrics,
} from './chart-drawings'
import { ChartDrawingsPrimitive } from './chart-primitives'
import { alignRecordTimestamp, barDayUtc } from './chart-overlays'
import {
  MIN_REPLAY_BARS,
  REPLAY_SPEEDS,
  createInitialReplayState,
  exitBarReplay,
  seekReplay,
  setReplaySpeed,
  sliceReplayBars,
  startBarReplay,
  stepReplayBackward,
  stepReplayForward,
  toggleReplayPlaying,
  type BarReplayState,
  type ReplaySpeedMs,
} from './chart-replay'
import { resolveChartTheme, type MarketChartTheme } from './chart-theme'
import { defineCopy } from './locale-copy'
import {
  formatAmount,
  formatCount,
  formatDay,
  formatQuantity,
  formatSignedAmount,
  formatSignedPercent,
  marketClass,
} from './market-display'
import { useSessionState } from './session'
import { useOptionalViewer } from './shell-context'
import { api, useUi } from './ui'
import './market-chart.css'

const useClientLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

export type ChartStyle = 'candlestick' | 'bar' | 'line' | 'area' | 'heikin-ashi'

export type IndicatorState = {
  sma: boolean
  ema: boolean
  boll: boolean
  volume: boolean
  rsi: boolean
  macd: boolean
  atr: boolean
}

export type OverlayLayerState = {
  trades: boolean
  diaries: boolean
  averageCost: boolean
  tradePlans: boolean
  priceAlerts: boolean
}

const DEFAULT_INDICATORS: IndicatorState = {
  sma: false,
  ema: false,
  boll: false,
  volume: true,
  rsi: false,
  macd: false,
  atr: false,
}

const DEFAULT_OVERLAYS: OverlayLayerState = {
  trades: true,
  diaries: true,
  averageCost: true,
  tradePlans: true,
  priceAlerts: true,
}

const INTERVALS: readonly MarketInterval[] = ['1d', '1wk', '1mo']

const chartCopy = defineCopy(
  {
    regionLabel: '互動式市場圖表',
    intervalGroup: 'K 線週期',
    intervals: {
      '1d': '1D',
      '1wk': '1W',
      '1mo': '1M',
    },
    styleLabel: '圖表樣式',
    styles: {
      candlestick: 'K 線圖',
      bar: '美國線',
      line: '折線圖',
      area: '面積圖',
      'heikin-ashi': '平均 K 線',
    },
    indicatorsLabel: '技術指標',
    indicatorNames: {
      sma: 'SMA 20/50',
      ema: 'EMA 20',
      boll: 'BOLL 20',
      volume: '成交量',
      rsi: 'RSI 14',
      macd: 'MACD',
      atr: 'ATR 14',
    },
    overlaysLabel: '決策疊層',
    overlayNames: {
      trades: '已執行交易',
      diaries: '決策日記',
      averageCost: '平均成本',
      tradePlans: '交易計劃',
      priceAlerts: '價格提醒',
    },
    drawingToolsLabel: '繪圖工具',
    drawHorizontal: '水平線',
    drawTrendline: '趨勢線',
    drawRuler: '測距尺',
    clearDrawings: '清除繪圖',
    cancelTool: '取消',
    drawPromptHorizontal: '點選圖表或按 Enter 放置水平線。',
    drawPromptStart: '點選起點位置，或使用方向鍵後按 Enter。',
    drawPromptEnd: '點選終點位置完成繪製（Esc 取消）。',
    drawingsListLabel: '圖表標記清單',
    removeDrawing: '刪除',
    barsUnit: '根',
    daysUnit: '天',
    replayToggle: 'K 線回放',
    replayRegionLabel: 'K 線回放控制列',
    replayStepBack: '上一根',
    replayPlay: '播放',
    replayPause: '暫停',
    replayStepForward: '下一根',
    replaySpeed: '速度',
    replayScrubber: '回放進度',
    replayExit: '結束回放',
    staleNotice: '圖表暫時顯示上次成功取得的 K 線資料。',
    unavailableNotice: '互動式圖表暫時無法載入；下方歷史收盤價表格仍可正常使用。',
    retry: '重試',
    loading: '正在載入圖表…',
    readoutDate: '日期',
    readoutOpen: '開',
    readoutHigh: '高',
    readoutLow: '低',
    readoutClose: '收',
    readoutVolume: '量',
    avgCostLine: '平均成本',
    entryLine: '進場',
    entryLowLine: '區間下限',
    entryHighLine: '區間上限',
    stopLine: '停損',
    targetLine: '目標',
    alertAboveLine: '高於提醒',
    alertBelowLine: '低於提醒',
    clickedPriceLabel: '點選價位',
    addAlertAction: '新增價格提醒',
    newPlanAction: '以此價位建立計劃',
    dismiss: '關閉',
    decisionOnBar: '對應決策與交易',
    tradeBuy: '買入',
    tradeSell: '賣出',
    readDiary: '閱讀日記',
  },
  {
    'zh-CN': {
      regionLabel: '交互式市场图表',
      intervalGroup: 'K 线周期',
      intervals: {
        '1d': '1D',
        '1wk': '1W',
        '1mo': '1M',
      },
      styleLabel: '图表样式',
      styles: {
        candlestick: 'K 线图',
        bar: '美国线',
        line: '折线图',
        area: '面积图',
        'heikin-ashi': '平均 K 线',
      },
      indicatorsLabel: '技术指标',
      indicatorNames: {
        sma: 'SMA 20/50',
        ema: 'EMA 20',
        boll: 'BOLL 20',
        volume: '成交量',
        rsi: 'RSI 14',
        macd: 'MACD',
        atr: 'ATR 14',
      },
      overlaysLabel: '决策叠层',
      overlayNames: {
        trades: '已执行交易',
        diaries: '决策日记',
        averageCost: '平均成本',
        tradePlans: '交易计划',
        priceAlerts: '价格提醒',
      },
      drawingToolsLabel: '绘图工具',
      drawHorizontal: '水平线',
      drawTrendline: '趋势线',
      drawRuler: '测距尺',
      clearDrawings: '清除绘图',
      cancelTool: '取消',
      drawPromptHorizontal: '点击图表或按 Enter 放置水平线。',
      drawPromptStart: '点击起点位置，或使用方向键后按 Enter。',
      drawPromptEnd: '点击终点位置完成绘制（Esc 取消）。',
      drawingsListLabel: '图表标记清单',
      removeDrawing: '删除',
      barsUnit: '根',
      daysUnit: '天',
      replayToggle: 'K 线回放',
      replayRegionLabel: 'K 线回放控制栏',
      replayStepBack: '上一根',
      replayPlay: '播放',
      replayPause: '暂停',
      replayStepForward: '下一根',
      replaySpeed: '速度',
      replayScrubber: '回放进度',
      replayExit: '结束回放',
      staleNotice: '图表暂时显示上次成功获取的 K 线数据。',
      unavailableNotice: '交互式图表暂时无法加载；下方历史收盘价表格仍可正常使用。',
      retry: '重试',
      loading: '正在加载图表…',
      readoutDate: '日期',
      readoutOpen: '开',
      readoutHigh: '高',
      readoutLow: '低',
      readoutClose: '收',
      readoutVolume: '量',
      avgCostLine: '平均成本',
      entryLine: '进场',
      entryLowLine: '区间下限',
      entryHighLine: '区间上限',
      stopLine: '止损',
      targetLine: '目标',
      alertAboveLine: '高于提醒',
      alertBelowLine: '低于提醒',
      clickedPriceLabel: '点击价位',
      addAlertAction: '新增价格提醒',
      newPlanAction: '以此价位创建计划',
      dismiss: '关闭',
      decisionOnBar: '对应决策与交易',
      tradeBuy: '买入',
      tradeSell: '卖出',
      readDiary: '阅读日记',
    },
    en: {
      regionLabel: 'Interactive market chart',
      intervalGroup: 'Chart interval',
      intervals: {
        '1d': '1D',
        '1wk': '1W',
        '1mo': '1M',
      },
      styleLabel: 'Chart style',
      styles: {
        candlestick: 'Candlesticks',
        bar: 'OHLC Bars',
        line: 'Line',
        area: 'Area',
        'heikin-ashi': 'Heikin Ashi',
      },
      indicatorsLabel: 'Indicators',
      indicatorNames: {
        sma: 'SMA 20/50',
        ema: 'EMA 20',
        boll: 'BOLL 20',
        volume: 'Volume',
        rsi: 'RSI 14',
        macd: 'MACD',
        atr: 'ATR 14',
      },
      overlaysLabel: 'Decision overlays',
      overlayNames: {
        trades: 'Executed trades',
        diaries: 'Decision diaries',
        averageCost: 'Avg cost',
        tradePlans: 'Trade plans',
        priceAlerts: 'Price alerts',
      },
      drawingToolsLabel: 'Drawing tools',
      drawHorizontal: 'Horizontal',
      drawTrendline: 'Trendline',
      drawRuler: 'Ruler',
      clearDrawings: 'Clear drawings',
      cancelTool: 'Cancel',
      drawPromptHorizontal: 'Click the chart or press Enter to place a horizontal level.',
      drawPromptStart: 'Pick the starting point on the chart, or step with arrows and press Enter.',
      drawPromptEnd: 'Pick the ending point to finish (Esc to cancel).',
      drawingsListLabel: 'Chart drawings',
      removeDrawing: 'Remove',
      barsUnit: 'bars',
      daysUnit: 'd',
      replayToggle: 'Bar replay',
      replayRegionLabel: 'Bar replay controls',
      replayStepBack: 'Step back',
      replayPlay: 'Play',
      replayPause: 'Pause',
      replayStepForward: 'Step forward',
      replaySpeed: 'Speed',
      replayScrubber: 'Replay progress',
      replayExit: 'Exit replay',
      staleNotice: 'Chart is showing the last successful OHLCV data.',
      unavailableNotice:
        'Interactive chart is temporarily unavailable; the closing price table below remains accessible.',
      retry: 'Retry',
      loading: 'Loading chart…',
      readoutDate: 'Date',
      readoutOpen: 'O',
      readoutHigh: 'H',
      readoutLow: 'L',
      readoutClose: 'C',
      readoutVolume: 'V',
      avgCostLine: 'Avg cost',
      entryLine: 'Entry',
      entryLowLine: 'Entry low',
      entryHighLine: 'Entry high',
      stopLine: 'Stop',
      targetLine: 'Target',
      alertAboveLine: 'Alert >=',
      alertBelowLine: 'Alert <=',
      clickedPriceLabel: 'Selected price',
      addAlertAction: 'Add price alert',
      newPlanAction: 'New trade plan',
      dismiss: 'Dismiss',
      decisionOnBar: 'Trades & diaries on this date',
      tradeBuy: 'BUY',
      tradeSell: 'SELL',
      readDiary: 'Read diary',
    },
  },
)

type AlignedDecisions = {
  trades: CompanyHubTrade[]
  diaries: CompanyHubDiary[]
}

function parseFinitePrice(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null
  const num = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(num) && num > 0 ? num : null
}

function formatRawPriceForUrl(price: number): string {
  return String(Math.round(price * 10_000) / 10_000)
}

function isDarkModeActive(): boolean {
  if (typeof document === 'undefined') return false
  const explicit = document.documentElement.dataset.theme
  if (explicit === 'dark') return true
  if (explicit === 'light') return false
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches === true
}

export default function MarketChart({
  symbol,
  range,
  overlays = null,
}: {
  symbol: string
  range: MarketRange
  overlays?: CompanyHubResponse | null
}) {
  const { locale } = useUi()
  const c = chartCopy[locale]
  const session = useSessionState()
  const stageRef = useRef<HTMLDivElement>(null)
  const chartContainerRef = useRef<HTMLDivElement>(null)

  const chartApiRef = useRef<IChartApi | null>(null)
  const mainSeriesRef = useRef<ISeriesApi<SeriesType, Time> | null>(null)
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram', Time> | null>(null)
  const sma20SeriesRef = useRef<ISeriesApi<'Line', Time> | null>(null)
  const sma50SeriesRef = useRef<ISeriesApi<'Line', Time> | null>(null)
  const ema20SeriesRef = useRef<ISeriesApi<'Line', Time> | null>(null)
  const bollUpperRef = useRef<ISeriesApi<'Line', Time> | null>(null)
  const bollMiddleRef = useRef<ISeriesApi<'Line', Time> | null>(null)
  const bollLowerRef = useRef<ISeriesApi<'Line', Time> | null>(null)
  const rsiSeriesRef = useRef<ISeriesApi<'Line', Time> | null>(null)
  const macdHistRef = useRef<ISeriesApi<'Histogram', Time> | null>(null)
  const macdLineRef = useRef<ISeriesApi<'Line', Time> | null>(null)
  const macdSignalRef = useRef<ISeriesApi<'Line', Time> | null>(null)
  const atrSeriesRef = useRef<ISeriesApi<'Line', Time> | null>(null)
  const markersPluginRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null)
  const drawingsPrimitiveRef = useRef<ChartDrawingsPrimitive | null>(null)

  const [interval, setInterval] = useState<MarketInterval>('1d')
  const [chartStyle, setChartStyle] = useState<ChartStyle>('candlestick')
  const [indicators, setIndicators] = useState<IndicatorState>(DEFAULT_INDICATORS)
  const [overlayLayers, setOverlayLayers] = useState<OverlayLayerState>(DEFAULT_OVERLAYS)

  const [bars, setBars] = useState<MarketOhlcvBar[]>([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [reloadToken, setReloadToken] = useState(0)
  const [stale, setStale] = useState(false)
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const [clickedPrice, setClickedPrice] = useState<number | null>(null)
  const [selectedBarTime, setSelectedBarTime] = useState<number | null>(null)
  const [themeState, setThemeState] = useState<MarketChartTheme>(() => resolveChartTheme())

  const [accountId, setAccountId] = useState<string | null>(null)
  const [activeTool, setActiveTool] = useState<DrawingTool>('none')
  const [draftAnchor, setDraftAnchor] = useState<DrawingAnchor | null>(null)
  const [hoverAnchor, setHoverAnchor] = useState<DrawingAnchor | null>(null)
  const [drawings, setDrawings] = useState<ChartDrawing[]>([])
  const [replay, setReplay] = useState<BarReplayState>(createInitialReplayState)

  const activeIndexRef = useRef<number | null>(null)
  activeIndexRef.current = activeIndex
  const activeToolRef = useRef<DrawingTool>('none')
  activeToolRef.current = activeTool
  const draftAnchorRef = useRef<DrawingAnchor | null>(null)
  draftAnchorRef.current = draftAnchor
  const drawingsRef = useRef<ChartDrawing[]>([])
  drawingsRef.current = drawings
  const overlaysRef = useRef<CompanyHubResponse | null>(null)
  overlaysRef.current = overlays

  useEffect(() => {
    setThemeState(resolveChartTheme())
    if (typeof document === 'undefined') return
    const updateTheme = () => setThemeState(resolveChartTheme())
    const observer = new MutationObserver(updateTheme)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'data-market-color'],
    })
    const media = typeof window !== 'undefined' ? window.matchMedia?.('(prefers-color-scheme: dark)') : null
    media?.addEventListener('change', updateTheme)
    return () => {
      observer.disconnect()
      media?.removeEventListener('change', updateTheme)
    }
  }, [])

  // The shell already holds the viewer. Only a standalone render (a focused
  // test or an embed outside the shell) falls back to its own account read, so
  // guest visits never touch private endpoints or device-local drawing storage.
  const viewerContext = useOptionalViewer()
  const contextViewer = viewerContext?.viewer ?? null
  useEffect(() => {
    if (session.authenticated !== true) {
      setAccountId(null)
      setDrawings([])
      setActiveTool('none')
      setDraftAnchor(null)
      setHoverAnchor(null)
      setReplay(exitBarReplay())
      return
    }
    if (viewerContext) {
      setAccountId(contextViewer?.id ?? null)
      return
    }
    const controller = new AbortController()
    api
      .GET('/api/auth/me', { signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted) return
        setAccountId(result.response.ok && result.data ? result.data.data.id : null)
      })
      .catch(() => {
        if (!controller.signal.aborted) setAccountId(null)
      })
    return () => controller.abort()
  }, [session.authenticated, session.identity, viewerContext, contextViewer?.id])

  useEffect(() => {
    setActiveTool('none')
    setDraftAnchor(null)
    setHoverAnchor(null)
    if (session.authenticated !== true || !accountId) {
      setDrawings([])
      return
    }
    setDrawings(readChartDrawings(accountId, symbol))
  }, [accountId, symbol, session.authenticated])

  useEffect(() => {
    setReplay(exitBarReplay())
  }, [symbol, range, interval, reloadToken])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setFailed(false)
    setStale(false)
    // Never leave the previous selection's bars on screen: until the new
    // request resolves they would show another symbol/interval's prices and
    // the drawing tools would persist levels against the wrong bars.
    setBars([])
    setActiveIndex(null)
    setClickedPrice(null)
    setSelectedBarTime(null)

    api
      .GET('/api/market/ohlcv', {
        params: { query: { symbol, range, interval } },
        signal: controller.signal,
      })
      .then(result => {
        if (controller.signal.aborted) return
        const parsed = marketOhlcvSchema.safeParse(result.data)
        if (!result.response.ok || !parsed.success) {
          setFailed(true)
          setBars([])
          return
        }
        setBars(parsed.data)
        setStale(result.response.headers.get('x-market-data-source') === 'stale')
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setFailed(true)
          setBars([])
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    return () => controller.abort()
  }, [symbol, range, interval, reloadToken])

  useEffect(() => {
    if (!replay.active || !replay.playing || bars.length === 0) return
    const timer = window.setInterval(() => {
      setReplay(current => stepReplayForward(current, bars.length))
    }, replay.speedMs)
    return () => window.clearInterval(timer)
  }, [replay.active, replay.playing, replay.speedMs, bars.length])

  const visibleBars = useMemo(() => sliceReplayBars(bars, replay), [bars, replay])
  const hasBars = visibleBars.length > 0

  const visibleBarsRef = useRef<readonly MarketOhlcvBar[]>(visibleBars)
  visibleBarsRef.current = visibleBars

  const displayBars = useMemo(
    () => (chartStyle === 'heikin-ashi' ? computeHeikinAshi(visibleBars) : visibleBars),
    [visibleBars, chartStyle],
  )

  const computedIndicators = useMemo(() => {
    const sma20 = indicators.sma ? computeSma(visibleBars, 20) : []
    const sma50 = indicators.sma ? computeSma(visibleBars, 50) : []
    const ema20 = indicators.ema ? computeEma(visibleBars, 20) : []
    const boll = indicators.boll ? computeBollingerBands(visibleBars, 20, 2) : []
    const rsi = indicators.rsi ? computeRsi(visibleBars, 14) : []
    const macd = indicators.macd ? computeMacd(visibleBars, 12, 26, 9) : []
    const atr = indicators.atr ? computeAtr(visibleBars, 14) : []
    return { sma20, sma50, ema20, boll, rsi, macd, atr }
  }, [visibleBars, indicators])

  const barIndexByTime = useMemo(() => {
    const map = new Map<number, number>()
    visibleBars.forEach((bar, index) => map.set(bar.timestamp, index))
    return map
  }, [visibleBars])

  const barIndexByTimeRef = useRef<Map<number, number>>(barIndexByTime)
  barIndexByTimeRef.current = barIndexByTime

  const barTimestamps = useMemo(() => visibleBars.map(bar => bar.timestamp), [visibleBars])
  const barDays = useMemo(() => visibleBars.map(bar => barDayUtc(bar.timestamp)), [visibleBars])

  const alignedDecisions = useMemo(() => {
    const map = new Map<number, AlignedDecisions>()
    if (!overlays || visibleBars.length === 0) return map
    const replayCapDay = replay.active ? (barDays[barDays.length - 1] ?? null) : null
    const ensure = (timestamp: number): AlignedDecisions => {
      let bucket = map.get(timestamp)
      if (!bucket) {
        bucket = { trades: [], diaries: [] }
        map.set(timestamp, bucket)
      }
      return bucket
    }
    if (overlayLayers.trades) {
      for (const trade of overlays.trades ?? []) {
        const ts = alignRecordTimestamp(visibleBars, barDays, trade.tradeDate, interval, replayCapDay)
        if (ts !== null) ensure(ts).trades.push(trade)
      }
    }
    if (overlayLayers.diaries) {
      for (const diary of overlays.relatedDiaries) {
        const ts = alignRecordTimestamp(visibleBars, barDays, diary.date, interval, replayCapDay)
        if (ts !== null) ensure(ts).diaries.push(diary)
      }
    }
    return map
  }, [overlays, visibleBars, barDays, interval, overlayLayers.trades, overlayLayers.diaries, replay.active])

  const replayCutoff = replay.active ? (visibleBars[visibleBars.length - 1]?.timestamp ?? null) : null
  const visibleDrawings = useMemo(() => filterDrawingsForReplay(drawings, replayCutoff), [drawings, replayCutoff])

  const persistDrawings = useCallback(
    (next: ChartDrawing[]) => {
      drawingsRef.current = next
      setDrawings(next)
      if (session.authenticated === true && accountId) {
        writeChartDrawings(accountId, symbol, next)
      }
    },
    [accountId, session.authenticated, symbol],
  )

  const placeAnchor = useCallback(
    (anchor: DrawingAnchor) => {
      const tool = activeToolRef.current
      if (tool === 'none') return
      if (tool === 'horizontal') {
        const next: ChartDrawing[] = [
          ...drawingsRef.current,
          { id: createDrawingId(), kind: 'horizontal', price: anchor.price, createdAt: Date.now() },
        ]
        persistDrawings(next)
        setActiveTool('none')
        setDraftAnchor(null)
        setHoverAnchor(null)
        return
      }
      const start = draftAnchorRef.current
      if (!start) {
        setDraftAnchor(anchor)
        setHoverAnchor(anchor)
        return
      }
      const item: ChartDrawing =
        tool === 'trendline'
          ? { id: createDrawingId(), kind: 'trendline', start, end: anchor, createdAt: Date.now() }
          : { id: createDrawingId(), kind: 'ruler', start, end: anchor, createdAt: Date.now() }
      persistDrawings([...drawingsRef.current, item])
      setActiveTool('none')
      setDraftAnchor(null)
      setHoverAnchor(null)
    },
    [persistDrawings],
  )

  const placeAnchorRef = useRef(placeAnchor)
  placeAnchorRef.current = placeAnchor

  const formatRulerLabel = useCallback(
    (metrics: RulerMetrics) => {
      const deltaText = formatSignedAmount(locale, metrics.priceDelta)
      const pctText = metrics.percentChange !== null ? formatSignedPercent(locale, metrics.percentChange) : '—'
      const spanText =
        metrics.barCount !== null
          ? `${formatCount(locale, metrics.barCount)} ${c.barsUnit}`
          : `${formatCount(locale, metrics.calendarDays)} ${c.daysUnit}`
      return `${deltaText} (${pctText}) · ${spanText}`
    },
    [locale, c.barsUnit, c.daysUnit],
  )

  // Effect 1: Construct chart, series, overlays, markers plugin, and canvas drawing primitive.
  useClientLayoutEffect(() => {
    const container = chartContainerRef.current
    if (!container || !hasBars) {
      chartApiRef.current = null
      mainSeriesRef.current = null
      return
    }

    const subpaneCount = Number(indicators.rsi) + Number(indicators.macd) + Number(indicators.atr)
    const compact = container.clientWidth > 0 && container.clientWidth < 600
    const baseHeight = compact ? 300 : 380
    const totalHeight = baseHeight + subpaneCount * 110
    const initialWidth = Math.max(container.clientWidth || 640, 280)

    const chart = createChart(container, {
      width: initialWidth,
      height: totalHeight,
      layout: {
        background: { type: ColorType.Solid, color: themeState.background },
        textColor: themeState.text,
      },
      grid: {
        vertLines: { color: themeState.grid },
        horzLines: { color: themeState.grid },
      },
      rightPriceScale: {
        borderColor: themeState.border,
      },
      timeScale: {
        borderColor: themeState.border,
        timeVisible: false,
      },
      crosshair: {
        mode: CrosshairMode.Normal,
      },
    })

    let mainSeries: ISeriesApi<SeriesType, Time>
    if (chartStyle === 'line') {
      mainSeries = chart.addSeries(LineSeries, { color: themeState.series1, lineWidth: 2 }, 0)
    } else if (chartStyle === 'area') {
      mainSeries = chart.addSeries(
        AreaSeries,
        {
          lineColor: themeState.series1,
          topColor: themeState.areaTop,
          bottomColor: themeState.areaBottom,
          lineWidth: 2,
        },
        0,
      )
    } else if (chartStyle === 'bar') {
      mainSeries = chart.addSeries(BarSeries, { upColor: themeState.up, downColor: themeState.down }, 0)
    } else {
      mainSeries = chart.addSeries(
        CandlestickSeries,
        {
          upColor: themeState.up,
          downColor: themeState.down,
          borderUpColor: themeState.up,
          borderDownColor: themeState.down,
          wickUpColor: themeState.up,
          wickDownColor: themeState.down,
        },
        0,
      )
    }

    mainSeries.priceScale().applyOptions({
      scaleMargins: {
        top: 0.08,
        bottom: indicators.volume ? 0.24 : 0.08,
      },
    })

    const drawingPrimitive = new ChartDrawingsPrimitive()
    mainSeries.attachPrimitive(drawingPrimitive)
    drawingsPrimitiveRef.current = drawingPrimitive

    markersPluginRef.current = overlays ? createSeriesMarkers(mainSeries, []) : null

    if (indicators.volume) {
      const volumeSeries = chart.addSeries(
        HistogramSeries,
        {
          priceScaleId: 'volume',
          priceFormat: { type: 'volume' },
          lastValueVisible: false,
          priceLineVisible: false,
        },
        0,
      )
      volumeSeries.priceScale().applyOptions({
        scaleMargins: { top: 0.78, bottom: 0 },
      })
      volumeSeriesRef.current = volumeSeries
    } else {
      volumeSeriesRef.current = null
    }

    if (indicators.sma) {
      sma20SeriesRef.current = chart.addSeries(
        LineSeries,
        { color: themeState.series1, lineWidth: 1, priceLineVisible: false },
        0,
      )
      sma50SeriesRef.current = chart.addSeries(
        LineSeries,
        { color: themeState.series3, lineWidth: 1, priceLineVisible: false },
        0,
      )
    } else {
      sma20SeriesRef.current = null
      sma50SeriesRef.current = null
    }

    ema20SeriesRef.current = indicators.ema
      ? chart.addSeries(LineSeries, { color: themeState.series2, lineWidth: 1, priceLineVisible: false }, 0)
      : null

    if (indicators.boll) {
      bollUpperRef.current = chart.addSeries(
        LineSeries,
        { color: themeState.series3, lineWidth: 1, lineStyle: LineStyle.Dashed, priceLineVisible: false },
        0,
      )
      bollMiddleRef.current = chart.addSeries(
        LineSeries,
        { color: themeState.series1, lineWidth: 1, lineStyle: LineStyle.Dotted, priceLineVisible: false },
        0,
      )
      bollLowerRef.current = chart.addSeries(
        LineSeries,
        { color: themeState.series3, lineWidth: 1, lineStyle: LineStyle.Dashed, priceLineVisible: false },
        0,
      )
    } else {
      bollUpperRef.current = null
      bollMiddleRef.current = null
      bollLowerRef.current = null
    }

    let nextPane = 1
    if (indicators.rsi) {
      const paneIdx = nextPane++
      const rsiSeries = chart.addSeries(
        LineSeries,
        { color: themeState.series2, lineWidth: 2, priceLineVisible: false },
        paneIdx,
      )
      rsiSeries.createPriceLine({
        price: 70,
        color: themeState.border,
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: false,
      })
      rsiSeries.createPriceLine({
        price: 30,
        color: themeState.border,
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: false,
      })
      rsiSeriesRef.current = rsiSeries
    } else {
      rsiSeriesRef.current = null
    }

    if (indicators.macd) {
      const paneIdx = nextPane++
      macdHistRef.current = chart.addSeries(
        HistogramSeries,
        { priceLineVisible: false, lastValueVisible: false },
        paneIdx,
      )
      macdLineRef.current = chart.addSeries(
        LineSeries,
        { color: themeState.series1, lineWidth: 1, priceLineVisible: false },
        paneIdx,
      )
      macdSignalRef.current = chart.addSeries(
        LineSeries,
        { color: themeState.series3, lineWidth: 1, priceLineVisible: false },
        paneIdx,
      )
    } else {
      macdHistRef.current = null
      macdLineRef.current = null
      macdSignalRef.current = null
    }

    atrSeriesRef.current = indicators.atr
      ? chart.addSeries(LineSeries, { color: themeState.series3, lineWidth: 2, priceLineVisible: false }, nextPane)
      : null

    if (subpaneCount > 0) {
      const panes = chart.panes()
      if (panes[0]) panes[0].setStretchFactor(3)
      for (let index = 1; index < panes.length; index += 1) {
        panes[index]?.setStretchFactor(1)
      }
    }

    if (overlays) {
      if (overlayLayers.averageCost) {
        const avgCost = parseFinitePrice(overlays.position.averageCost)
        if (avgCost !== null) {
          mainSeries.createPriceLine({
            price: avgCost,
            color: themeState.series1,
            lineWidth: 2,
            lineStyle: LineStyle.Solid,
            axisLabelVisible: true,
            title: c.avgCostLine,
          })
        }
      }

      if (overlayLayers.tradePlans) {
        for (const plan of overlays.tradePlans ?? []) {
          const entry = parseFinitePrice(plan.entryPrice)
          const low = parseFinitePrice(plan.entryZoneLow)
          const high = parseFinitePrice(plan.entryZoneHigh)
          const stop = parseFinitePrice(plan.stopLoss)
          const target = parseFinitePrice(plan.targetPrice)
          if (entry !== null) {
            mainSeries.createPriceLine({
              price: entry,
              color: themeState.series2,
              lineWidth: 1,
              lineStyle: LineStyle.Dashed,
              axisLabelVisible: true,
              title: c.entryLine,
            })
          }
          if (low !== null) {
            mainSeries.createPriceLine({
              price: low,
              color: themeState.series2,
              lineWidth: 1,
              lineStyle: LineStyle.Dotted,
              axisLabelVisible: true,
              title: c.entryLowLine,
            })
          }
          if (high !== null) {
            mainSeries.createPriceLine({
              price: high,
              color: themeState.series2,
              lineWidth: 1,
              lineStyle: LineStyle.Dotted,
              axisLabelVisible: true,
              title: c.entryHighLine,
            })
          }
          if (stop !== null) {
            mainSeries.createPriceLine({
              price: stop,
              color: themeState.down,
              lineWidth: 1,
              lineStyle: LineStyle.Dashed,
              axisLabelVisible: true,
              title: c.stopLine,
            })
          }
          if (target !== null) {
            mainSeries.createPriceLine({
              price: target,
              color: themeState.up,
              lineWidth: 1,
              lineStyle: LineStyle.Dashed,
              axisLabelVisible: true,
              title: c.targetLine,
            })
          }
        }
      }

      if (overlayLayers.priceAlerts) {
        for (const alert of overlays.priceAlerts ?? []) {
          if (alert.isTriggered) continue
          if (alert.type !== 'PRICE_ABOVE' && alert.type !== 'PRICE_BELOW') continue
          const threshold = parseFinitePrice(alert.threshold)
          if (threshold === null) continue
          mainSeries.createPriceLine({
            price: threshold,
            color: themeState.warning,
            lineWidth: 1,
            lineStyle: LineStyle.SparseDotted,
            axisLabelVisible: true,
            title: alert.type === 'PRICE_ABOVE' ? c.alertAboveLine : c.alertBelowLine,
          })
        }
      }
    }

    chart.subscribeCrosshairMove(param => {
      const currentBars = visibleBarsRef.current
      if (typeof param.time === 'number') {
        const index = barIndexByTimeRef.current.get(param.time)
        if (index !== undefined) setActiveIndex(current => (current === index ? current : index))
        if (activeToolRef.current !== 'none') {
          const fallbackBar = currentBars[index ?? currentBars.length - 1]
          // A point inside an RSI/MACD/ATR pane is measured on that pane's own
          // scale; only the main pane maps through the price series.
          const onPricePane = (param.paneIndex ?? 0) === 0
          const rawPrice =
            onPricePane && param.point && typeof mainSeries.coordinateToPrice === 'function'
              ? mainSeries.coordinateToPrice(param.point.y)
              : null
          const price =
            rawPrice !== null && Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice : (fallbackBar?.close ?? null)
          if (price !== null && Number.isFinite(price) && price > 0) {
            setHoverAnchor({ time: param.time, price })
          }
        }
      } else if (!param.point) {
        setActiveIndex(current => (current === null ? current : null))
        setHoverAnchor(current => (current === null ? current : null))
      }
    })

    chart.subscribeClick(param => {
      const currentBars = visibleBarsRef.current
      if (currentBars.length === 0) return
      const currentFallbackIdx = Math.min(activeIndexRef.current ?? currentBars.length - 1, currentBars.length - 1)
      const clickedBarTime =
        typeof param.time === 'number' ? param.time : (currentBars[currentFallbackIdx]?.timestamp ?? null)
      // Subpane coordinates are not prices: fall back to the bar close so an
      // alert or trade-plan prefill never carries an unrelated scale value.
      const onPricePane = (param.paneIndex ?? 0) === 0
      const rawPrice =
        onPricePane && param.point && typeof mainSeries.coordinateToPrice === 'function'
          ? mainSeries.coordinateToPrice(param.point.y)
          : null
      const fallbackIdx = clickedBarTime !== null ? barIndexByTimeRef.current.get(clickedBarTime) : undefined
      const fallbackPrice =
        fallbackIdx !== undefined
          ? currentBars[fallbackIdx]!.close
          : (currentBars[currentBars.length - 1]?.close ?? null)
      const price = rawPrice !== null && Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice : fallbackPrice

      if (activeToolRef.current !== 'none') {
        if (clickedBarTime !== null && price !== null && Number.isFinite(price) && price > 0) {
          placeAnchorRef.current({ time: clickedBarTime, price })
        }
        return
      }

      if (!overlaysRef.current) return
      if (clickedBarTime !== null) {
        setSelectedBarTime(clickedBarTime)
        if (fallbackIdx !== undefined) setActiveIndex(fallbackIdx)
      }
      if (price !== null && Number.isFinite(price) && price > 0) setClickedPrice(price)
    })

    const resizeObserver = new ResizeObserver(entries => {
      const nextWidth = Math.floor(entries[0]?.contentRect.width ?? container.clientWidth)
      if (nextWidth > 0) chart.resize(nextWidth, totalHeight)
    })
    resizeObserver.observe(container)

    chartApiRef.current = chart
    mainSeriesRef.current = mainSeries

    return () => {
      resizeObserver.disconnect()
      markersPluginRef.current = null
      drawingsPrimitiveRef.current = null
      volumeSeriesRef.current = null
      sma20SeriesRef.current = null
      sma50SeriesRef.current = null
      ema20SeriesRef.current = null
      bollUpperRef.current = null
      bollMiddleRef.current = null
      bollLowerRef.current = null
      rsiSeriesRef.current = null
      macdHistRef.current = null
      macdLineRef.current = null
      macdSignalRef.current = null
      atrSeriesRef.current = null
      chartApiRef.current = null
      mainSeriesRef.current = null
      chart.remove()
    }
  }, [hasBars, chartStyle, indicators, overlays, overlayLayers, themeState, c])

  // Effect 2: Sync bar series, indicator series, and decision markers in-place
  // so bar-replay steps never tear down the chart instance or flash the canvas.
  useClientLayoutEffect(() => {
    const chart = chartApiRef.current
    const mainSeries = mainSeriesRef.current
    if (!chart || !mainSeries || visibleBars.length === 0) return

    if (chartStyle === 'line' || chartStyle === 'area') {
      mainSeries.setData(visibleBars.map(bar => ({ time: bar.timestamp as UTCTimestamp, value: bar.close })))
    } else {
      const source = chartStyle === 'heikin-ashi' ? displayBars : visibleBars
      mainSeries.setData(
        source.map(bar => ({
          time: bar.timestamp as UTCTimestamp,
          open: bar.open,
          high: bar.high,
          low: bar.low,
          close: bar.close,
        })),
      )
    }

    if (volumeSeriesRef.current) {
      volumeSeriesRef.current.setData(
        visibleBars
          .filter(bar => bar.volume !== null)
          .map(bar => ({
            time: bar.timestamp as UTCTimestamp,
            value: bar.volume as number,
            color: bar.close >= bar.open ? themeState.volumeUp : themeState.volumeDown,
          })),
      )
    }

    sma20SeriesRef.current?.setData(
      computedIndicators.sma20.map(point => ({ time: point.timestamp as UTCTimestamp, value: point.value })),
    )
    sma50SeriesRef.current?.setData(
      computedIndicators.sma50.map(point => ({ time: point.timestamp as UTCTimestamp, value: point.value })),
    )
    ema20SeriesRef.current?.setData(
      computedIndicators.ema20.map(point => ({ time: point.timestamp as UTCTimestamp, value: point.value })),
    )

    if (bollUpperRef.current && bollMiddleRef.current && bollLowerRef.current) {
      bollUpperRef.current.setData(
        computedIndicators.boll.map(point => ({ time: point.timestamp as UTCTimestamp, value: point.upper })),
      )
      bollMiddleRef.current.setData(
        computedIndicators.boll.map(point => ({ time: point.timestamp as UTCTimestamp, value: point.middle })),
      )
      bollLowerRef.current.setData(
        computedIndicators.boll.map(point => ({ time: point.timestamp as UTCTimestamp, value: point.lower })),
      )
    }

    rsiSeriesRef.current?.setData(
      computedIndicators.rsi.map(point => ({ time: point.timestamp as UTCTimestamp, value: point.value })),
    )

    if (macdHistRef.current && macdLineRef.current && macdSignalRef.current) {
      macdHistRef.current.setData(
        computedIndicators.macd.map(point => ({
          time: point.timestamp as UTCTimestamp,
          value: point.histogram,
          color: point.histogram >= 0 ? themeState.volumeUp : themeState.volumeDown,
        })),
      )
      macdLineRef.current.setData(
        computedIndicators.macd.map(point => ({ time: point.timestamp as UTCTimestamp, value: point.macd })),
      )
      macdSignalRef.current.setData(
        computedIndicators.macd.map(point => ({ time: point.timestamp as UTCTimestamp, value: point.signal })),
      )
    }

    atrSeriesRef.current?.setData(
      computedIndicators.atr.map(point => ({ time: point.timestamp as UTCTimestamp, value: point.value })),
    )

    if (markersPluginRef.current) {
      const markers: Array<SeriesMarker<Time>> = []
      if (overlays) {
        for (const [timestamp, decisions] of alignedDecisions) {
          for (const trade of decisions.trades) {
            markers.push({
              time: timestamp as UTCTimestamp,
              position: trade.type === 'BUY' ? 'belowBar' : 'aboveBar',
              shape: trade.type === 'BUY' ? 'arrowUp' : 'arrowDown',
              color: trade.type === 'BUY' ? themeState.up : themeState.down,
              text: trade.type === 'BUY' ? c.tradeBuy : c.tradeSell,
            })
          }
          for (const diary of decisions.diaries) {
            markers.push({
              time: timestamp as UTCTimestamp,
              position: 'aboveBar',
              shape: 'circle',
              color: themeState.action,
              text: 'D',
              id: `diary:${diary.id}`,
            })
          }
        }
        markers.sort((a, b) => (a.time as number) - (b.time as number))
      }
      markersPluginRef.current.setMarkers(markers)
    }

    chart.timeScale().fitContent()
  }, [
    hasBars,
    chartStyle,
    indicators,
    overlays,
    overlayLayers,
    themeState,
    c,
    visibleBars,
    displayBars,
    computedIndicators,
    alignedDecisions,
    replay.active,
    bars,
  ])

  // Effect 3: Sync drawing primitive state & theme without touching chart data.
  useClientLayoutEffect(() => {
    drawingsPrimitiveRef.current?.setState({
      drawings: visibleDrawings,
      draftAnchor,
      hoverAnchor,
      activeTool,
      theme: themeState,
      barTimestamps,
      barIndexByTime,
      formatPrice: price => formatAmount(locale, price),
      formatRulerLabel,
    })
  }, [
    hasBars,
    chartStyle,
    indicators,
    overlays,
    overlayLayers,
    visibleDrawings,
    draftAnchor,
    hoverAnchor,
    activeTool,
    themeState,
    barTimestamps,
    barIndexByTime,
    locale,
    formatRulerLabel,
  ])

  useEffect(() => {
    const chart = chartApiRef.current
    const series = mainSeriesRef.current
    if (!chart || !series || visibleBars.length === 0) return
    const idx = activeIndex !== null && activeIndex >= 0 && activeIndex < visibleBars.length ? activeIndex : null
    if (idx === null) {
      chart.clearCrosshairPosition()
      return
    }
    const bar = visibleBars[idx]
    if (!bar) return
    chart.setCrosshairPosition(bar.close, bar.timestamp as UTCTimestamp, series)
  }, [activeIndex, visibleBars])

  const clampedActiveIndex =
    activeIndex !== null && activeIndex >= 0 && activeIndex < visibleBars.length ? activeIndex : null

  function selectDrawingTool(tool: DrawingTool) {
    setDraftAnchor(null)
    setHoverAnchor(null)
    setActiveTool(current => (current === tool ? 'none' : tool))
  }

  function handleRemoveDrawing(id: string) {
    persistDrawings(drawingsRef.current.filter(item => item.id !== id))
  }

  function handleClearDrawings() {
    setActiveTool('none')
    setDraftAnchor(null)
    setHoverAnchor(null)
    persistDrawings([])
  }

  function handleToggleReplay() {
    setActiveTool('none')
    setDraftAnchor(null)
    setHoverAnchor(null)
    setActiveIndex(null)
    setClickedPrice(null)
    setSelectedBarTime(null)
    setReplay(current => (current.active ? exitBarReplay() : startBarReplay(bars.length)))
  }

  function handleStageKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (visibleBars.length === 0) return
    const updateKeyboardFocus = (nextIdx: number) => {
      setActiveIndex(nextIdx)
      if (activeTool !== 'none') {
        const targetBar = visibleBars[nextIdx]
        if (targetBar) setHoverAnchor({ time: targetBar.timestamp, price: targetBar.close })
      }
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      const nextIdx = clampedActiveIndex === null ? visibleBars.length - 1 : Math.max(0, clampedActiveIndex - 1)
      updateKeyboardFocus(nextIdx)
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      const nextIdx = clampedActiveIndex === null ? 0 : Math.min(visibleBars.length - 1, clampedActiveIndex + 1)
      updateKeyboardFocus(nextIdx)
    } else if (event.key === 'Home') {
      event.preventDefault()
      updateKeyboardFocus(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      updateKeyboardFocus(visibleBars.length - 1)
    } else if (event.key === 'Escape') {
      if (activeTool !== 'none' || draftAnchor !== null) {
        setActiveTool('none')
        setDraftAnchor(null)
        setHoverAnchor(null)
        return
      }
      setActiveIndex(null)
      setClickedPrice(null)
      setSelectedBarTime(null)
    } else if (event.key === 'Enter' || event.key === ' ') {
      const idx = clampedActiveIndex ?? visibleBars.length - 1
      const bar = visibleBars[idx]
      if (!bar) return
      if (activeTool !== 'none') {
        event.preventDefault()
        placeAnchor({ time: bar.timestamp, price: bar.close })
        return
      }
      if (overlays) {
        event.preventDefault()
        setSelectedBarTime(bar.timestamp)
        setClickedPrice(bar.close)
      }
    }
  }

  if (!loading && bars.length === 0 && !failed) return null

  const displayedBarIndex = clampedActiveIndex ?? visibleBars.length - 1
  const displayedBar = displayBars[displayedBarIndex] ?? visibleBars[displayedBarIndex] ?? null
  const displayedDecisionTime = selectedBarTime ?? displayedBar?.timestamp ?? null
  const currentDecisions = displayedDecisionTime !== null ? alignedDecisions.get(displayedDecisionTime) : undefined
  // Alert direction compares against the live series, not the replay cursor.
  const referenceClose = bars[bars.length - 1]?.close ?? null
  const clickedAlertType =
    clickedPrice !== null && referenceClose !== null && clickedPrice >= referenceClose ? 'PRICE_ABOVE' : 'PRICE_BELOW'
  const clickedPriceRaw = clickedPrice !== null ? formatRawPriceForUrl(clickedPrice) : ''

  const displayedRsi =
    displayedBar && indicators.rsi
      ? computedIndicators.rsi.find(point => point.timestamp === displayedBar.timestamp)
      : undefined
  const displayedMacd =
    displayedBar && indicators.macd
      ? computedIndicators.macd.find(point => point.timestamp === displayedBar.timestamp)
      : undefined

  const replayCurrentBar = visibleBars[visibleBars.length - 1] ?? null
  const drawingPrompt =
    activeTool === 'horizontal'
      ? c.drawPromptHorizontal
      : activeTool === 'trendline' || activeTool === 'ruler'
        ? draftAnchor
          ? c.drawPromptEnd
          : c.drawPromptStart
        : null

  return (
    <section
      className="market-chart-panel"
      aria-label={c.regionLabel}
      data-testid="market-chart-panel"
      data-theme-mode={isDarkModeActive() ? 'dark' : 'light'}
    >
      <div className="market-chart-controls">
        <div className="market-chart-group">
          <div className="market-chart-intervals" role="group" aria-label={c.intervalGroup}>
            {INTERVALS.map(value => (
              <button key={value} type="button" aria-pressed={interval === value} onClick={() => setInterval(value)}>
                {c.intervals[value]}
              </button>
            ))}
          </div>
          <label className="market-chart-style">
            <span>{c.styleLabel}</span>
            <select
              value={chartStyle}
              aria-label={c.styleLabel}
              onChange={event => setChartStyle(event.target.value as ChartStyle)}
            >
              {(['candlestick', 'bar', 'line', 'area', 'heikin-ashi'] as const).map(value => (
                <option key={value} value={value}>
                  {c.styles[value]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="market-chart-pills" role="group" aria-label={c.indicatorsLabel}>
          {(['sma', 'ema', 'boll', 'volume', 'rsi', 'macd', 'atr'] as const).map(key => (
            <button
              key={key}
              type="button"
              className="market-chart-pill"
              aria-pressed={indicators[key]}
              onClick={() => setIndicators(current => ({ ...current, [key]: !current[key] }))}
            >
              {c.indicatorNames[key]}
            </button>
          ))}
        </div>
      </div>

      {overlays && (
        <div
          className="market-chart-overlays"
          role="group"
          aria-label={c.overlaysLabel}
          data-testid="market-chart-overlays"
        >
          <span className="market-chart-overlays-label">{c.overlaysLabel}</span>
          {(['trades', 'diaries', 'averageCost', 'tradePlans', 'priceAlerts'] as const).map(key => (
            <button
              key={key}
              type="button"
              className="market-chart-pill"
              aria-pressed={overlayLayers[key]}
              onClick={() => setOverlayLayers(current => ({ ...current, [key]: !current[key] }))}
            >
              {c.overlayNames[key]}
            </button>
          ))}
        </div>
      )}

      {bars.length > 0 && (
        <div className="market-chart-tools" data-testid="market-chart-tools">
          <div
            className="market-chart-group"
            role="group"
            aria-label={c.drawingToolsLabel}
            data-testid="market-chart-drawing-tools"
          >
            <button
              type="button"
              className="market-chart-pill"
              data-testid="draw-tool-horizontal"
              aria-pressed={activeTool === 'horizontal'}
              onClick={() => selectDrawingTool('horizontal')}
            >
              {c.drawHorizontal}
            </button>
            <button
              type="button"
              className="market-chart-pill"
              data-testid="draw-tool-trendline"
              aria-pressed={activeTool === 'trendline'}
              onClick={() => selectDrawingTool('trendline')}
            >
              {c.drawTrendline}
            </button>
            <button
              type="button"
              className="market-chart-pill"
              data-testid="draw-tool-ruler"
              aria-pressed={activeTool === 'ruler'}
              onClick={() => selectDrawingTool('ruler')}
            >
              {c.drawRuler}
            </button>
            {drawings.length > 0 && (
              <button
                type="button"
                className="quiet-button button-compact"
                data-testid="draw-clear-all"
                onClick={handleClearDrawings}
              >
                {c.clearDrawings}
              </button>
            )}
          </div>
          <div className="market-chart-group">
            <button
              type="button"
              className="market-chart-pill"
              data-testid="market-chart-replay-toggle"
              aria-pressed={replay.active}
              disabled={interval !== '1d' || bars.length < MIN_REPLAY_BARS}
              onClick={handleToggleReplay}
            >
              {c.replayToggle}
            </button>
          </div>
        </div>
      )}

      {drawingPrompt && (
        <div className="market-chart-drawing-status" role="status" data-testid="market-chart-drawing-status">
          <span>{drawingPrompt}</span>
          <button
            type="button"
            className="quiet-button button-compact"
            onClick={() => {
              setActiveTool('none')
              setDraftAnchor(null)
              setHoverAnchor(null)
            }}
          >
            {c.cancelTool}
          </button>
        </div>
      )}

      {replay.active && (
        <div
          className="market-chart-replay-bar"
          role="region"
          aria-label={c.replayRegionLabel}
          data-testid="market-chart-replay-bar"
        >
          <div className="market-chart-group">
            <button
              type="button"
              className="secondary button-compact"
              data-testid="replay-step-back"
              disabled={replay.cursor <= 0}
              onClick={() => {
                setActiveIndex(null)
                setClickedPrice(null)
                setSelectedBarTime(null)
                setReplay(current => stepReplayBackward(current))
              }}
            >
              {c.replayStepBack}
            </button>
            <button
              type="button"
              className="secondary button-compact"
              data-testid="replay-play-toggle"
              onClick={() => setReplay(current => toggleReplayPlaying(current, bars.length))}
            >
              {replay.playing ? c.replayPause : c.replayPlay}
            </button>
            <button
              type="button"
              className="secondary button-compact"
              data-testid="replay-step-forward"
              disabled={replay.cursor >= bars.length - 1}
              onClick={() => {
                setActiveIndex(null)
                setClickedPrice(null)
                setSelectedBarTime(null)
                setReplay(current => stepReplayForward(current, bars.length))
              }}
            >
              {c.replayStepForward}
            </button>
          </div>
          <input
            type="range"
            className="market-chart-replay-scrubber"
            aria-label={c.replayScrubber}
            data-testid="replay-scrubber"
            min={0}
            max={Math.max(0, bars.length - 1)}
            value={replay.cursor}
            onChange={event => {
              setActiveIndex(null)
              setClickedPrice(null)
              setSelectedBarTime(null)
              setReplay(current => seekReplay(current, Number(event.target.value), bars.length))
            }}
          />
          <div className="market-chart-group">
            <label className="market-chart-style">
              <span>{c.replaySpeed}</span>
              <select
                aria-label={c.replaySpeed}
                data-testid="replay-speed"
                value={String(replay.speedMs)}
                onChange={event =>
                  setReplay(current => setReplaySpeed(current, Number(event.target.value) as ReplaySpeedMs))
                }
              >
                {REPLAY_SPEEDS.map(option => (
                  <option key={option.speedMs} value={String(option.speedMs)}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <span className="market-chart-replay-status" data-testid="replay-status">
              {replayCurrentBar ? formatDay(new Date(replayCurrentBar.timestamp * 1000).toISOString()) : '—'} ·{' '}
              {formatCount(locale, replay.cursor + 1)} / {formatCount(locale, bars.length)}
            </span>
            <button
              type="button"
              className="quiet-button button-compact"
              data-testid="replay-exit"
              onClick={handleToggleReplay}
            >
              {c.replayExit}
            </button>
          </div>
        </div>
      )}

      {stale && (
        <p className="market-chart-notice" role="status">
          {c.staleNotice}
        </p>
      )}

      {failed && (
        <div className="market-chart-notice market-chart-failure" role="status" data-testid="market-chart-unavailable">
          <span>{c.unavailableNotice}</span>
          <button type="button" className="secondary button-compact" onClick={() => setReloadToken(value => value + 1)}>
            {c.retry}
          </button>
        </div>
      )}

      {loading && bars.length === 0 ? (
        <p className="market-chart-notice" role="status">
          {c.loading}
        </p>
      ) : (
        displayedBar && (
          <div className="market-chart-readout" data-testid="market-chart-readout">
            <span className="market-chart-readout-item">
              <span>{c.readoutDate}</span>
              <span>{formatDay(new Date(displayedBar.timestamp * 1000).toISOString())}</span>
            </span>
            <span className="market-chart-readout-item">
              <span>{c.readoutOpen}</span>
              <span>{formatAmount(locale, displayedBar.open)}</span>
            </span>
            <span className="market-chart-readout-item">
              <span>{c.readoutHigh}</span>
              <span>{formatAmount(locale, displayedBar.high)}</span>
            </span>
            <span className="market-chart-readout-item">
              <span>{c.readoutLow}</span>
              <span>{formatAmount(locale, displayedBar.low)}</span>
            </span>
            <span className="market-chart-readout-item">
              <span>{c.readoutClose}</span>
              <span>{formatAmount(locale, displayedBar.close)}</span>
            </span>
            <span className="market-chart-readout-item">
              <span>{c.readoutVolume}</span>
              <span>{displayedBar.volume !== null ? formatCount(locale, displayedBar.volume) : '—'}</span>
            </span>
            {displayedRsi && (
              <span className="market-chart-readout-item">
                <span>RSI</span>
                <span>{formatAmount(locale, displayedRsi.value)}</span>
              </span>
            )}
            {displayedMacd && (
              <span className="market-chart-readout-item">
                <span>MACD</span>
                <span>{formatAmount(locale, displayedMacd.macd)}</span>
              </span>
            )}
          </div>
        )
      )}

      {hasBars && (
        <div
          ref={stageRef}
          className="market-chart-stage"
          data-testid="market-chart-stage"
          tabIndex={0}
          aria-label={c.regionLabel}
          onKeyDown={handleStageKeyDown}
        >
          <div ref={chartContainerRef} className="market-chart-canvas" />
        </div>
      )}

      {visibleDrawings.length > 0 && (
        <div
          className="market-chart-drawings-strip"
          role="region"
          aria-label={c.drawingsListLabel}
          data-testid="market-chart-drawings-list"
        >
          <strong>{c.drawingsListLabel}</strong>
          <ul>
            {visibleDrawings.map(drawing => {
              if (drawing.kind === 'horizontal') {
                return (
                  <li key={drawing.id} data-testid="market-chart-drawing-item">
                    <span>
                      <span>{c.drawHorizontal}</span>{' '}
                      <span className="market-chart-drawing-figure">{formatAmount(locale, drawing.price)}</span>
                    </span>
                    <button
                      type="button"
                      className="quiet-button button-compact market-chart-drawings-remove"
                      aria-label={`${c.removeDrawing} ${c.drawHorizontal} ${formatAmount(locale, drawing.price)}`}
                      onClick={() => handleRemoveDrawing(drawing.id)}
                    >
                      {c.removeDrawing}
                    </button>
                  </li>
                )
              }
              if (drawing.kind === 'trendline') {
                const startDay = formatDay(new Date(drawing.start.time * 1000).toISOString())
                const endDay = formatDay(new Date(drawing.end.time * 1000).toISOString())
                return (
                  <li key={drawing.id} data-testid="market-chart-drawing-item">
                    <span>
                      <span>{c.drawTrendline}</span>{' '}
                      <span className="market-chart-drawing-figure">
                        {startDay} {formatAmount(locale, drawing.start.price)} → {endDay}{' '}
                        {formatAmount(locale, drawing.end.price)}
                      </span>
                    </span>
                    <button
                      type="button"
                      className="quiet-button button-compact market-chart-drawings-remove"
                      aria-label={`${c.removeDrawing} ${c.drawTrendline} ${startDay}`}
                      onClick={() => handleRemoveDrawing(drawing.id)}
                    >
                      {c.removeDrawing}
                    </button>
                  </li>
                )
              }
              const metrics = computeRulerMetrics(drawing.start, drawing.end, barIndexByTime)
              return (
                <li key={drawing.id} data-testid="market-chart-drawing-item">
                  <span>
                    <span>{c.drawRuler}</span>{' '}
                    <span className={`market-chart-drawing-figure ${marketClass(metrics.priceDelta)}`}>
                      {formatRulerLabel(metrics)}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="quiet-button button-compact market-chart-drawings-remove"
                    aria-label={`${c.removeDrawing} ${c.drawRuler}`}
                    onClick={() => handleRemoveDrawing(drawing.id)}
                  >
                    {c.removeDrawing}
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {overlays && clickedPrice !== null && (
        <div className="market-chart-action-bar" data-testid="market-chart-price-action" role="status">
          <span>
            {c.clickedPriceLabel}:{' '}
            <span className="market-chart-action-price">{formatAmount(locale, clickedPrice)}</span>
          </span>
          <div className="market-chart-group">
            <Link
              className="button secondary button-compact"
              to={`/stocks/alerts?symbol=${encodeURIComponent(symbol)}&type=${clickedAlertType}&threshold=${encodeURIComponent(clickedPriceRaw)}`}
            >
              {c.addAlertAction}
            </Link>
            <Link
              className="button secondary button-compact"
              to={`/trade-plans/new?symbol=${encodeURIComponent(symbol)}&entryPrice=${encodeURIComponent(clickedPriceRaw)}`}
            >
              {c.newPlanAction}
            </Link>
            <button type="button" className="quiet-button button-compact" onClick={() => setClickedPrice(null)}>
              {c.dismiss}
            </button>
          </div>
        </div>
      )}

      {overlays && currentDecisions && (currentDecisions.trades.length > 0 || currentDecisions.diaries.length > 0) && (
        <div className="market-chart-decision-strip" data-testid="market-chart-decision-strip">
          <strong>
            {c.decisionOnBar} (
            {displayedDecisionTime ? formatDay(new Date(displayedDecisionTime * 1000).toISOString()) : '—'})
          </strong>
          <ul>
            {currentDecisions.trades.map(trade => (
              <li key={`trade-${trade.id}`}>
                <span>{trade.type === 'BUY' ? c.tradeBuy : c.tradeSell}</span>{' '}
                <span className="market-chart-decision-figure">
                  {formatQuantity(locale, trade.quantity)} × {formatAmount(locale, trade.price)}
                </span>
                {trade.diaryId && (
                  <>
                    {' · '}
                    <Link to={`/diaries/${trade.diaryId}`}>{c.readDiary}</Link>
                  </>
                )}
              </li>
            ))}
            {currentDecisions.diaries.map(diary => (
              <li key={`diary-${diary.id}`}>
                <Link to={`/diaries/${diary.id}`}>{diary.title}</Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
