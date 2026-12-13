import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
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
import type { BollingerBandsPoint, IndicatorPoint, MacdPoint } from '@diary/domain/indicators'
import type { CompanyHubResponse } from '@diary/contracts/company-hub'
import type { MarketOhlcvBar } from '@diary/contracts/market'
import type { ChartDrawing, DrawingAnchor, DrawingTool, RulerMetrics } from '../../chart-drawings'
import { ChartDrawingsPrimitive } from '../../chart-primitives'
import type { MarketChartTheme } from '../../chart-theme'
import type { Locale } from '../../locale-copy'
import { formatAmount } from '../../market-display'
import type { ChartCopy } from './copy'
import type { AlignedDecisions, ChartStyle, IndicatorState, OverlayLayerState } from './types'

const useClientLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

export type ComputedIndicators = {
  sma20: IndicatorPoint[]
  sma50: IndicatorPoint[]
  ema20: IndicatorPoint[]
  boll: BollingerBandsPoint[]
  rsi: IndicatorPoint[]
  macd: MacdPoint[]
  atr: IndicatorPoint[]
}

/** A bar shape acceptable to the main series; Heikin Ashi drops some fields. */
export type DisplayBar = {
  timestamp: number
  open: number
  high: number
  low: number
  close: number
}

export type ChartInteractionCallbacks = {
  /** Apply a crosshair/selection index, preserving identity when unchanged. */
  setActiveIndex: (next: number | null) => void
  /** Apply a hover anchor, preserving identity when unchanged. */
  setHoverAnchor: (next: DrawingAnchor | null) => void
  /** A price-pane click selected a bar; `price` is null when the click was unusable. */
  selectBar: (time: number, index: number | undefined, price: number | null) => void
  placeAnchor: (anchor: DrawingAnchor) => void
}

export type UseLightweightChartOptions = {
  containerRef: RefObject<HTMLDivElement | null>
  chartStyle: ChartStyle
  indicators: IndicatorState
  overlayLayers: OverlayLayerState
  overlays: CompanyHubResponse | null
  themeState: MarketChartTheme
  copy: ChartCopy
  locale: Locale
  hasBars: boolean
  visibleBars: readonly MarketOhlcvBar[]
  displayBars: readonly DisplayBar[]
  computedIndicators: ComputedIndicators
  alignedDecisions: Map<number, AlignedDecisions>
  activeIndex: number | null
  activeTool: DrawingTool
  draftAnchor: DrawingAnchor | null
  hoverAnchor: DrawingAnchor | null
  visibleDrawings: readonly ChartDrawing[]
  barTimestamps: readonly number[]
  barIndexByTime: ReadonlyMap<number, number>
  formatRulerLabel: (metrics: RulerMetrics) => string
  callbacks: ChartInteractionCallbacks
}

function parseFinitePrice(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null
  const num = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(num) && num > 0 ? num : null
}

/**
 * Own the imperative `lightweight-charts` instance: construction, in-place
 * series/marker sync, drawing primitive state, and crosshair/click bridging.
 *
 * Kept separate from the React surface so bar-replay steps can update series
 * without tearing the canvas down, and so the component's render tree stays
 * free of chart-library concerns.
 */
export function useLightweightChart({
  containerRef,
  chartStyle,
  indicators,
  overlayLayers,
  overlays,
  themeState,
  copy,
  locale,
  hasBars,
  visibleBars,
  displayBars,
  computedIndicators,
  alignedDecisions,
  activeIndex,
  activeTool,
  draftAnchor,
  hoverAnchor,
  visibleDrawings,
  barTimestamps,
  barIndexByTime,
  formatRulerLabel,
  callbacks,
}: UseLightweightChartOptions): void {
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

  const activeIndexRef = useRef<number | null>(activeIndex)
  activeIndexRef.current = activeIndex
  const activeToolRef = useRef<DrawingTool>(activeTool)
  activeToolRef.current = activeTool
  const draftAnchorRef = useRef<DrawingAnchor | null>(draftAnchor)
  draftAnchorRef.current = draftAnchor
  const overlaysRef = useRef<CompanyHubResponse | null>(overlays)
  overlaysRef.current = overlays
  const visibleBarsRef = useRef<readonly MarketOhlcvBar[]>(visibleBars)
  visibleBarsRef.current = visibleBars
  const barIndexByTimeRef = useRef<ReadonlyMap<number, number>>(barIndexByTime)
  barIndexByTimeRef.current = barIndexByTime
  const callbacksRef = useRef(callbacks)
  callbacksRef.current = callbacks

  // Effect 1: Construct chart, series, overlays, markers plugin, and canvas drawing primitive.
  useClientLayoutEffect(() => {
    const container = containerRef.current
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
            title: copy.avgCostLine,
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
              title: copy.entryLine,
            })
          }
          if (low !== null) {
            mainSeries.createPriceLine({
              price: low,
              color: themeState.series2,
              lineWidth: 1,
              lineStyle: LineStyle.Dotted,
              axisLabelVisible: true,
              title: copy.entryLowLine,
            })
          }
          if (high !== null) {
            mainSeries.createPriceLine({
              price: high,
              color: themeState.series2,
              lineWidth: 1,
              lineStyle: LineStyle.Dotted,
              axisLabelVisible: true,
              title: copy.entryHighLine,
            })
          }
          if (stop !== null) {
            mainSeries.createPriceLine({
              price: stop,
              color: themeState.down,
              lineWidth: 1,
              lineStyle: LineStyle.Dashed,
              axisLabelVisible: true,
              title: copy.stopLine,
            })
          }
          if (target !== null) {
            mainSeries.createPriceLine({
              price: target,
              color: themeState.up,
              lineWidth: 1,
              lineStyle: LineStyle.Dashed,
              axisLabelVisible: true,
              title: copy.targetLine,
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
            title: alert.type === 'PRICE_ABOVE' ? copy.alertAboveLine : copy.alertBelowLine,
          })
        }
      }
    }

    chart.subscribeCrosshairMove(param => {
      const currentBars = visibleBarsRef.current
      if (typeof param.time === 'number') {
        const index = barIndexByTimeRef.current.get(param.time)
        if (index !== undefined) callbacksRef.current.setActiveIndex(index)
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
            callbacksRef.current.setHoverAnchor({ time: param.time, price })
          }
        }
      } else if (!param.point) {
        callbacksRef.current.setActiveIndex(null)
        callbacksRef.current.setHoverAnchor(null)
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
          callbacksRef.current.placeAnchor({ time: clickedBarTime, price })
        }
        return
      }

      if (!overlaysRef.current) return
      if (clickedBarTime !== null) {
        const validPrice = price !== null && Number.isFinite(price) && price > 0 ? price : null
        callbacksRef.current.selectBar(clickedBarTime, fallbackIdx, validPrice)
      }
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
  }, [containerRef, hasBars, chartStyle, indicators, overlays, overlayLayers, themeState, copy])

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
              text: trade.type === 'BUY' ? copy.tradeBuy : copy.tradeSell,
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
    copy,
    visibleBars,
    displayBars,
    computedIndicators,
    alignedDecisions,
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

  // Effect 4: Mirror keyboard/programmatic selection onto the crosshair.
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
}
