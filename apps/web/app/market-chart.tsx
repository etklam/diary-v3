import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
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
import { resolveChartTheme, type MarketChartTheme } from './chart-theme'
import { defineCopy } from './locale-copy'
import { formatAmount, formatCount, formatDay, formatQuantity } from './market-display'
import { api, useUi } from './ui'
import './market-chart.css'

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
    staleNotice: '圖表暫時顯示上次成功取得的 K 線資料。',
    unavailableNotice: '互動式圖表暫時無法載入；下方歷史收盤價表格仍可正常使用。',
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
      staleNotice: '图表暂时显示上次成功获取的 K 线数据。',
      unavailableNotice: '交互式图表暂时无法加载；下方历史收盘价表格仍可正常使用。',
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
      staleNotice: 'Chart is showing the last successful OHLCV data.',
      unavailableNotice:
        'Interactive chart is temporarily unavailable; the closing price table below remains accessible.',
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

function barDayUtc(timestamp: number): string {
  return new Date(timestamp * 1000).toISOString().slice(0, 10)
}

function recordDayUtc(dateText: string): string | null {
  if (/^\d{4}-\d{2}-\d{2}/u.test(dateText)) return dateText.slice(0, 10)
  const ms = Date.parse(dateText)
  if (!Number.isFinite(ms)) return null
  return new Date(ms).toISOString().slice(0, 10)
}

function dayEpochDays(day: string): number {
  return Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000)
}

function alignRecordTimestamp(
  bars: readonly MarketOhlcvBar[],
  barDays: readonly string[],
  dateText: string,
  interval: MarketInterval,
): number | null {
  if (bars.length === 0) return null
  const targetDay = recordDayUtc(dateText)
  if (!targetDay) return null
  const exactIndex = barDays.indexOf(targetDay)
  if (exactIndex >= 0) return bars[exactIndex]!.timestamp

  const firstDay = barDays[0]!
  const lastDay = barDays[barDays.length - 1]!
  const targetDays = dayEpochDays(targetDay)
  const firstDays = dayEpochDays(firstDay)
  const lastDays = dayEpochDays(lastDay)
  const graceDays = interval === '1mo' ? 35 : interval === '1wk' ? 14 : 7
  if (targetDays < firstDays - graceDays || targetDays > lastDays + graceDays) return null

  let candidate: number | null = null
  for (let index = 0; index < barDays.length; index += 1) {
    if (barDays[index]! <= targetDay) candidate = bars[index]!.timestamp
    else break
  }
  return candidate ?? bars[0]!.timestamp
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
  const stageRef = useRef<HTMLDivElement>(null)
  const chartContainerRef = useRef<HTMLDivElement>(null)
  const chartApiRef = useRef<IChartApi | null>(null)
  const mainSeriesRef = useRef<ISeriesApi<SeriesType, Time> | null>(null)

  const [interval, setInterval] = useState<MarketInterval>('1d')
  const [chartStyle, setChartStyle] = useState<ChartStyle>('candlestick')
  const [indicators, setIndicators] = useState<IndicatorState>(DEFAULT_INDICATORS)
  const [overlayLayers, setOverlayLayers] = useState<OverlayLayerState>(DEFAULT_OVERLAYS)

  const [bars, setBars] = useState<MarketOhlcvBar[]>([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [stale, setStale] = useState(false)
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const [clickedPrice, setClickedPrice] = useState<number | null>(null)
  const [selectedBarTime, setSelectedBarTime] = useState<number | null>(null)
  const activeIndexRef = useRef<number | null>(null)
  activeIndexRef.current = activeIndex
  const [themeState, setThemeState] = useState<MarketChartTheme>(() => resolveChartTheme())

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

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setFailed(false)
    setStale(false)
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
  }, [symbol, range, interval])

  const displayBars = useMemo(() => (chartStyle === 'heikin-ashi' ? computeHeikinAshi(bars) : bars), [bars, chartStyle])

  const computedIndicators = useMemo(() => {
    const sma20 = indicators.sma ? computeSma(bars, 20) : []
    const sma50 = indicators.sma ? computeSma(bars, 50) : []
    const ema20 = indicators.ema ? computeEma(bars, 20) : []
    const boll = indicators.boll ? computeBollingerBands(bars, 20, 2) : []
    const rsi = indicators.rsi ? computeRsi(bars, 14) : []
    const macd = indicators.macd ? computeMacd(bars, 12, 26, 9) : []
    const atr = indicators.atr ? computeAtr(bars, 14) : []
    return { sma20, sma50, ema20, boll, rsi, macd, atr }
  }, [bars, indicators])

  const barIndexByTime = useMemo(() => {
    const map = new Map<number, number>()
    bars.forEach((bar, index) => map.set(bar.timestamp, index))
    return map
  }, [bars])

  const barDays = useMemo(() => bars.map(bar => barDayUtc(bar.timestamp)), [bars])

  const alignedDecisions = useMemo(() => {
    const map = new Map<number, AlignedDecisions>()
    if (!overlays || bars.length === 0) return map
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
        const ts = alignRecordTimestamp(bars, barDays, trade.tradeDate, interval)
        if (ts !== null) ensure(ts).trades.push(trade)
      }
    }
    if (overlayLayers.diaries) {
      for (const diary of overlays.relatedDiaries) {
        const ts = alignRecordTimestamp(bars, barDays, diary.date, interval)
        if (ts !== null) ensure(ts).diaries.push(diary)
      }
    }
    return map
  }, [overlays, bars, barDays, interval, overlayLayers.trades, overlayLayers.diaries])

  useEffect(() => {
    const container = chartContainerRef.current
    if (!container || bars.length === 0) {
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
      const series = chart.addSeries(LineSeries, { color: themeState.series1, lineWidth: 2 }, 0)
      series.setData(bars.map(bar => ({ time: bar.timestamp as UTCTimestamp, value: bar.close })))
      mainSeries = series
    } else if (chartStyle === 'area') {
      const series = chart.addSeries(
        AreaSeries,
        {
          lineColor: themeState.series1,
          topColor: themeState.areaTop,
          bottomColor: themeState.areaBottom,
          lineWidth: 2,
        },
        0,
      )
      series.setData(bars.map(bar => ({ time: bar.timestamp as UTCTimestamp, value: bar.close })))
      mainSeries = series
    } else if (chartStyle === 'bar') {
      const series = chart.addSeries(BarSeries, { upColor: themeState.up, downColor: themeState.down }, 0)
      series.setData(
        bars.map(bar => ({
          time: bar.timestamp as UTCTimestamp,
          open: bar.open,
          high: bar.high,
          low: bar.low,
          close: bar.close,
        })),
      )
      mainSeries = series
    } else {
      const source = chartStyle === 'heikin-ashi' ? displayBars : bars
      const series = chart.addSeries(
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
      series.setData(
        source.map(bar => ({
          time: bar.timestamp as UTCTimestamp,
          open: bar.open,
          high: bar.high,
          low: bar.low,
          close: bar.close,
        })),
      )
      mainSeries = series
    }

    mainSeries.priceScale().applyOptions({
      scaleMargins: {
        top: 0.08,
        bottom: indicators.volume ? 0.24 : 0.08,
      },
    })

    if (indicators.volume) {
      const volumeBars = bars
        .filter(bar => bar.volume !== null)
        .map(bar => ({
          time: bar.timestamp as UTCTimestamp,
          value: bar.volume as number,
          color: bar.close >= bar.open ? themeState.volumeUp : themeState.volumeDown,
        }))
      if (volumeBars.length > 0) {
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
        volumeSeries.setData(volumeBars)
      }
    }

    if (indicators.sma) {
      if (computedIndicators.sma20.length > 0) {
        const sma20Series = chart.addSeries(
          LineSeries,
          { color: themeState.series1, lineWidth: 1, priceLineVisible: false },
          0,
        )
        sma20Series.setData(
          computedIndicators.sma20.map(point => ({ time: point.timestamp as UTCTimestamp, value: point.value })),
        )
      }
      if (computedIndicators.sma50.length > 0) {
        const sma50Series = chart.addSeries(
          LineSeries,
          { color: themeState.series3, lineWidth: 1, priceLineVisible: false },
          0,
        )
        sma50Series.setData(
          computedIndicators.sma50.map(point => ({ time: point.timestamp as UTCTimestamp, value: point.value })),
        )
      }
    }

    if (indicators.ema && computedIndicators.ema20.length > 0) {
      const emaSeries = chart.addSeries(
        LineSeries,
        { color: themeState.series2, lineWidth: 1, priceLineVisible: false },
        0,
      )
      emaSeries.setData(
        computedIndicators.ema20.map(point => ({ time: point.timestamp as UTCTimestamp, value: point.value })),
      )
    }

    if (indicators.boll && computedIndicators.boll.length > 0) {
      const upper = chart.addSeries(
        LineSeries,
        { color: themeState.series3, lineWidth: 1, lineStyle: LineStyle.Dashed, priceLineVisible: false },
        0,
      )
      const middle = chart.addSeries(
        LineSeries,
        { color: themeState.series1, lineWidth: 1, lineStyle: LineStyle.Dotted, priceLineVisible: false },
        0,
      )
      const lower = chart.addSeries(
        LineSeries,
        { color: themeState.series3, lineWidth: 1, lineStyle: LineStyle.Dashed, priceLineVisible: false },
        0,
      )
      upper.setData(
        computedIndicators.boll.map(point => ({ time: point.timestamp as UTCTimestamp, value: point.upper })),
      )
      middle.setData(
        computedIndicators.boll.map(point => ({ time: point.timestamp as UTCTimestamp, value: point.middle })),
      )
      lower.setData(
        computedIndicators.boll.map(point => ({ time: point.timestamp as UTCTimestamp, value: point.lower })),
      )
    }

    let nextPane = 1
    if (indicators.rsi) {
      const paneIdx = nextPane++
      const rsiSeries = chart.addSeries(
        LineSeries,
        { color: themeState.series2, lineWidth: 2, priceLineVisible: false },
        paneIdx,
      )
      if (computedIndicators.rsi.length > 0) {
        rsiSeries.setData(
          computedIndicators.rsi.map(point => ({ time: point.timestamp as UTCTimestamp, value: point.value })),
        )
      }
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
    }

    if (indicators.macd) {
      const paneIdx = nextPane++
      const histSeries = chart.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false }, paneIdx)
      const macdSeries = chart.addSeries(
        LineSeries,
        { color: themeState.series1, lineWidth: 1, priceLineVisible: false },
        paneIdx,
      )
      const signalSeries = chart.addSeries(
        LineSeries,
        { color: themeState.series3, lineWidth: 1, priceLineVisible: false },
        paneIdx,
      )
      if (computedIndicators.macd.length > 0) {
        histSeries.setData(
          computedIndicators.macd.map(point => ({
            time: point.timestamp as UTCTimestamp,
            value: point.histogram,
            color: point.histogram >= 0 ? themeState.volumeUp : themeState.volumeDown,
          })),
        )
        macdSeries.setData(
          computedIndicators.macd.map(point => ({ time: point.timestamp as UTCTimestamp, value: point.macd })),
        )
        signalSeries.setData(
          computedIndicators.macd.map(point => ({ time: point.timestamp as UTCTimestamp, value: point.signal })),
        )
      }
    }

    if (indicators.atr) {
      const atrSeries = chart.addSeries(
        LineSeries,
        { color: themeState.series3, lineWidth: 2, priceLineVisible: false },
        nextPane,
      )
      if (computedIndicators.atr.length > 0) {
        atrSeries.setData(
          computedIndicators.atr.map(point => ({ time: point.timestamp as UTCTimestamp, value: point.value })),
        )
      }
    }

    if (subpaneCount > 0) {
      const panes = chart.panes()
      if (panes[0]) panes[0].setStretchFactor(3)
      for (let index = 1; index < panes.length; index += 1) {
        panes[index]?.setStretchFactor(1)
      }
    }

    if (overlays) {
      const markers: Array<SeriesMarker<Time>> = []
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
      if (markers.length > 0) createSeriesMarkers(mainSeries, markers)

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

    chart.timeScale().fitContent()

    chart.subscribeCrosshairMove(param => {
      if (typeof param.time === 'number') {
        const index = barIndexByTime.get(param.time)
        if (index !== undefined) setActiveIndex(current => (current === index ? current : index))
      } else if (!param.point) {
        setActiveIndex(current => (current === null ? current : null))
      }
    })

    if (overlays) {
      chart.subscribeClick(param => {
        const currentFallbackIdx = activeIndexRef.current ?? bars.length - 1
        const clickedBarTime =
          typeof param.time === 'number'
            ? param.time
            : bars.length > 0
              ? (bars[currentFallbackIdx]?.timestamp ?? null)
              : null
        if (clickedBarTime !== null) {
          setSelectedBarTime(clickedBarTime)
          const idx = barIndexByTime.get(clickedBarTime)
          if (idx !== undefined) setActiveIndex(idx)
        }
        const rawPrice =
          param.point && typeof mainSeries.coordinateToPrice === 'function'
            ? mainSeries.coordinateToPrice(param.point.y)
            : null
        const fallbackPrice =
          clickedBarTime !== null && barIndexByTime.has(clickedBarTime)
            ? bars[barIndexByTime.get(clickedBarTime)!]!.close
            : (bars[bars.length - 1]?.close ?? null)
        const price = rawPrice !== null && Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice : fallbackPrice
        if (price !== null && Number.isFinite(price) && price > 0) setClickedPrice(price)
      })
    }

    const resizeObserver = new ResizeObserver(entries => {
      const nextWidth = Math.floor(entries[0]?.contentRect.width ?? container.clientWidth)
      if (nextWidth > 0) chart.resize(nextWidth, totalHeight)
    })
    resizeObserver.observe(container)

    chartApiRef.current = chart
    mainSeriesRef.current = mainSeries

    return () => {
      resizeObserver.disconnect()
      chartApiRef.current = null
      mainSeriesRef.current = null
      chart.remove()
    }
  }, [
    bars,
    displayBars,
    chartStyle,
    indicators,
    computedIndicators,
    overlays,
    overlayLayers,
    alignedDecisions,
    themeState,
    barIndexByTime,
    c,
  ])

  useEffect(() => {
    const chart = chartApiRef.current
    const series = mainSeriesRef.current
    if (!chart || !series || bars.length === 0) return
    if (activeIndex === null) {
      chart.clearCrosshairPosition()
      return
    }
    const bar = bars[activeIndex]
    if (!bar) return
    chart.setCrosshairPosition(bar.close, bar.timestamp as UTCTimestamp, series)
  }, [activeIndex, bars])

  function handleStageKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (bars.length === 0) return
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      setActiveIndex(current => (current === null ? bars.length - 1 : Math.max(0, current - 1)))
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      setActiveIndex(current => (current === null ? 0 : Math.min(bars.length - 1, current + 1)))
    } else if (event.key === 'Home') {
      event.preventDefault()
      setActiveIndex(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      setActiveIndex(bars.length - 1)
    } else if (event.key === 'Escape') {
      setActiveIndex(null)
      setClickedPrice(null)
      setSelectedBarTime(null)
    } else if ((event.key === 'Enter' || event.key === ' ') && overlays) {
      const idx = activeIndex ?? bars.length - 1
      const bar = bars[idx]
      if (!bar) return
      event.preventDefault()
      setSelectedBarTime(bar.timestamp)
      setClickedPrice(bar.close)
    }
  }

  if (failed) {
    return (
      <p className="market-chart-notice" role="status" data-testid="market-chart-unavailable">
        {c.unavailableNotice}
      </p>
    )
  }

  if (!loading && bars.length === 0) return null

  const displayedBarIndex =
    activeIndex !== null && activeIndex >= 0 && activeIndex < bars.length ? activeIndex : bars.length - 1
  const displayedBar = displayBars[displayedBarIndex] ?? bars[displayedBarIndex] ?? null
  const displayedDecisionTime = selectedBarTime ?? displayedBar?.timestamp ?? null
  const currentDecisions = displayedDecisionTime !== null ? alignedDecisions.get(displayedDecisionTime) : undefined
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

      {stale && (
        <p className="market-chart-notice" role="status">
          {c.staleNotice}
        </p>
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
