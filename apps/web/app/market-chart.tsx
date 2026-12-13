import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import type { MarketInterval, MarketRange } from '@diary/contracts/market'
import type { CompanyHubResponse } from '@diary/contracts/company-hub'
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
  createDrawingId,
  filterDrawingsForReplay,
  readChartDrawings,
  writeChartDrawings,
  type ChartDrawing,
  type DrawingAnchor,
  type DrawingTool,
  type RulerMetrics,
} from './chart-drawings'
import { alignRecordTimestamp, barDayUtc } from './chart-overlays'
import {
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
} from './chart-replay'
import { formatCount, formatSignedAmount, formatSignedPercent } from './market-display'
import { useSessionState } from './session'
import { useOptionalViewer } from './shell-context'
import { api, useUi } from './ui'
import './market-chart.css'
import { ChartDecisionStrip } from './features/market-chart/chart-decision-strip'
import { ChartDrawingsStrip } from './features/market-chart/chart-drawings-strip'
import { ChartPriceActionBar } from './features/market-chart/chart-price-action-bar'
import { ChartReadout } from './features/market-chart/chart-readout'
import { ChartReplayBar } from './features/market-chart/chart-replay-bar'
import { ChartToolbar } from './features/market-chart/chart-toolbar'
import { chartCopy } from './features/market-chart/copy'
import {
  DEFAULT_INDICATORS,
  DEFAULT_OVERLAYS,
  type AlignedDecisions,
  type ChartStyle,
  type IndicatorState,
  type OverlayLayerState,
} from './features/market-chart/types'
import { useChartTheme } from './features/market-chart/use-chart-theme'
import { useLightweightChart } from './features/market-chart/use-lightweight-chart'
import { useMarketOhlcv } from './features/market-chart/use-market-ohlcv'

export type { ChartStyle, IndicatorState, OverlayLayerState } from './features/market-chart/types'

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

  const [interval, setInterval] = useState<MarketInterval>('1d')
  const [chartStyle, setChartStyle] = useState<ChartStyle>('candlestick')
  const [indicators, setIndicators] = useState<IndicatorState>(DEFAULT_INDICATORS)
  const [overlayLayers, setOverlayLayers] = useState<OverlayLayerState>(DEFAULT_OVERLAYS)

  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const [clickedPrice, setClickedPrice] = useState<number | null>(null)
  const [selectedBarTime, setSelectedBarTime] = useState<number | null>(null)
  const themeState = useChartTheme()

  const [accountId, setAccountId] = useState<string | null>(null)
  const [activeTool, setActiveTool] = useState<DrawingTool>('none')
  const [draftAnchor, setDraftAnchor] = useState<DrawingAnchor | null>(null)
  const [hoverAnchor, setHoverAnchor] = useState<DrawingAnchor | null>(null)
  const [drawings, setDrawings] = useState<ChartDrawing[]>([])
  const [replay, setReplay] = useState<BarReplayState>(createInitialReplayState)

  const { bars, loading, failed, stale, reloadToken, retry } = useMarketOhlcv(symbol, range, interval)

  const drawingsRef = useRef<ChartDrawing[]>([])
  drawingsRef.current = drawings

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

  // A new selection must not keep another symbol/interval's crosshair readout.
  useEffect(() => {
    setActiveIndex(null)
    setClickedPrice(null)
    setSelectedBarTime(null)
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
      const tool = activeTool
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
      const start = draftAnchor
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
    [persistDrawings, activeTool, draftAnchor],
  )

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

  useLightweightChart({
    containerRef: chartContainerRef,
    chartStyle,
    indicators,
    overlayLayers,
    overlays,
    themeState,
    copy: c,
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
    callbacks: {
      setActiveIndex: next => setActiveIndex(current => (current === next ? current : next)),
      setHoverAnchor: next => setHoverAnchor(current => (current === next ? current : next)),
      selectBar: (time, index, price) => {
        setSelectedBarTime(time)
        if (index !== undefined) setActiveIndex(index)
        if (price !== null) setClickedPrice(price)
      },
      placeAnchor,
    },
  })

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

  function resetSelectionForReplay() {
    setActiveIndex(null)
    setClickedPrice(null)
    setSelectedBarTime(null)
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
      <ChartToolbar
        copy={c}
        interval={interval}
        onIntervalChange={setInterval}
        chartStyle={chartStyle}
        onChartStyleChange={setChartStyle}
        indicators={indicators}
        onToggleIndicator={key => setIndicators(current => ({ ...current, [key]: !current[key] }))}
        overlayLayers={overlayLayers}
        onToggleOverlay={key => setOverlayLayers(current => ({ ...current, [key]: !current[key] }))}
        showOverlays={overlays !== null}
        barsLength={bars.length}
        drawingCount={drawings.length}
        activeTool={activeTool}
        onSelectDrawingTool={selectDrawingTool}
        onClearDrawings={handleClearDrawings}
        replayActive={replay.active}
        onToggleReplay={handleToggleReplay}
        drawingPrompt={drawingPrompt}
        onCancelTool={() => {
          setActiveTool('none')
          setDraftAnchor(null)
          setHoverAnchor(null)
        }}
      />

      {replay.active && (
        <ChartReplayBar
          copy={c}
          locale={locale}
          replay={replay}
          barsLength={bars.length}
          currentBar={replayCurrentBar}
          onStepBack={() => {
            resetSelectionForReplay()
            setReplay(current => stepReplayBackward(current))
          }}
          onTogglePlay={() => setReplay(current => toggleReplayPlaying(current, bars.length))}
          onStepForward={() => {
            resetSelectionForReplay()
            setReplay(current => stepReplayForward(current, bars.length))
          }}
          onSeek={cursor => {
            resetSelectionForReplay()
            setReplay(current => seekReplay(current, cursor, bars.length))
          }}
          onSpeedChange={speed => setReplay(current => setReplaySpeed(current, speed))}
          onExit={handleToggleReplay}
        />
      )}

      {stale && (
        <p className="market-chart-notice" role="status">
          {c.staleNotice}
        </p>
      )}

      {failed && (
        <div className="market-chart-notice market-chart-failure" role="status" data-testid="market-chart-unavailable">
          <span>{c.unavailableNotice}</span>
          <button type="button" className="secondary button-compact" onClick={retry}>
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
          <ChartReadout
            copy={c}
            locale={locale}
            displayedBar={displayedBar}
            displayedRsi={displayedRsi}
            displayedMacd={displayedMacd}
          />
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
        <ChartDrawingsStrip
          copy={c}
          locale={locale}
          drawings={visibleDrawings}
          barIndexByTime={barIndexByTime}
          formatRulerLabel={formatRulerLabel}
          onRemove={handleRemoveDrawing}
        />
      )}

      {overlays && clickedPrice !== null && (
        <ChartPriceActionBar
          copy={c}
          locale={locale}
          symbol={symbol}
          clickedPrice={clickedPrice}
          clickedAlertType={clickedAlertType}
          clickedPriceRaw={clickedPriceRaw}
          onDismiss={() => setClickedPrice(null)}
        />
      )}

      {overlays && currentDecisions && (currentDecisions.trades.length > 0 || currentDecisions.diaries.length > 0) && (
        <ChartDecisionStrip
          copy={c}
          locale={locale}
          decisionTime={displayedDecisionTime}
          decisions={currentDecisions}
        />
      )}
    </section>
  )
}
