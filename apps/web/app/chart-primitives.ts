import type {
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesPrimitive,
  ISeriesPrimitiveAxisView,
  SeriesAttachedParameter,
  Time,
  UTCTimestamp,
} from 'lightweight-charts'
import {
  computeRulerMetrics,
  type ChartDrawing,
  type DrawingAnchor,
  type DrawingTool,
  type HorizontalDrawing,
  type RulerMetrics,
} from './chart-drawings'
import type { MarketChartTheme } from './chart-theme'

type CanvasRenderTarget = Parameters<IPrimitivePaneRenderer['draw']>[0]

export type ChartDrawingsPrimitiveState = {
  drawings: readonly ChartDrawing[]
  draftAnchor: DrawingAnchor | null
  hoverAnchor: DrawingAnchor | null
  activeTool: DrawingTool
  theme: MarketChartTheme
  barTimestamps: readonly number[]
  barIndexByTime: ReadonlyMap<number, number>
  formatPrice: (price: number) => string
  formatRulerLabel: (metrics: RulerMetrics) => string
}

function findSnappedTimestamp(barTimestamps: readonly number[], targetTime: number): number | null {
  if (barTimestamps.length === 0) return null
  const first = barTimestamps[0]!
  const last = barTimestamps[barTimestamps.length - 1]!
  if (targetTime < first || targetTime > last) return null
  let lo = 0
  let hi = barTimestamps.length - 1
  let best = first
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const value = barTimestamps[mid]!
    if (value === targetTime) return value
    if (value < targetTime) {
      best = value
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return best
}

function drawAnchorDot(ctx: CanvasRenderingContext2D, x: number, y: number, color: string) {
  ctx.beginPath()
  ctx.arc(x, y, 3.5, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
}

class HorizontalLevelAxisView implements ISeriesPrimitiveAxisView {
  private readonly getParam: () => SeriesAttachedParameter<Time> | null
  private readonly getTheme: () => MarketChartTheme
  private readonly getFormatPrice: () => (price: number) => string
  private readonly drawing: HorizontalDrawing

  constructor(
    drawing: HorizontalDrawing,
    getParam: () => SeriesAttachedParameter<Time> | null,
    getTheme: () => MarketChartTheme,
    getFormatPrice: () => (price: number) => string,
  ) {
    this.drawing = drawing
    this.getParam = getParam
    this.getTheme = getTheme
    this.getFormatPrice = getFormatPrice
  }

  coordinate(): number {
    const coord = this.getParam()?.series.priceToCoordinate(this.drawing.price)
    return coord ?? -1000
  }

  text(): string {
    return this.getFormatPrice()(this.drawing.price)
  }

  textColor(): string {
    return this.getTheme().background
  }

  backColor(): string {
    return this.getTheme().action
  }

  visible(): boolean {
    const coord = this.getParam()?.series.priceToCoordinate(this.drawing.price)
    return coord !== null && coord !== undefined && Number.isFinite(coord)
  }
}

export class ChartDrawingsPrimitive implements ISeriesPrimitive<Time> {
  private attachedParam: SeriesAttachedParameter<Time> | null = null
  private state: ChartDrawingsPrimitiveState | null = null
  private axisViewsCache: ISeriesPrimitiveAxisView[] = []
  private readonly paneView: IPrimitivePaneView
  private readonly paneViewsCache: readonly IPrimitivePaneView[]

  constructor() {
    const renderer: IPrimitivePaneRenderer = {
      draw: (target: CanvasRenderTarget) => this.drawPane(target),
    }
    this.paneView = {
      zOrder: () => 'top',
      renderer: () => renderer,
    }
    this.paneViewsCache = [this.paneView]
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.attachedParam = param
    this.rebuildAxisViews()
  }

  detached(): void {
    this.attachedParam = null
  }

  setState(next: ChartDrawingsPrimitiveState): void {
    const prevDrawings = this.state?.drawings
    this.state = next
    if (prevDrawings !== next.drawings) {
      this.rebuildAxisViews()
    }
    this.attachedParam?.requestUpdate()
  }

  updateAllViews(): void {
    this.rebuildAxisViews()
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this.paneViewsCache
  }

  priceAxisViews(): readonly ISeriesPrimitiveAxisView[] {
    return this.axisViewsCache
  }

  private rebuildAxisViews(): void {
    if (!this.state) {
      this.axisViewsCache = []
      return
    }
    this.axisViewsCache = this.state.drawings
      .filter((item): item is HorizontalDrawing => item.kind === 'horizontal')
      .map(
        item =>
          new HorizontalLevelAxisView(
            item,
            () => this.attachedParam,
            () => this.state!.theme,
            () => this.state!.formatPrice,
          ),
      )
  }

  private resolveTimeCoordinate(time: number): number | null {
    const attached = this.attachedParam
    const state = this.state
    if (!attached || !state) return null
    const timeScale = attached.chart.timeScale()
    const direct = timeScale.timeToCoordinate(time as UTCTimestamp)
    if (direct !== null && Number.isFinite(direct)) return direct
    const snapped = findSnappedTimestamp(state.barTimestamps, time)
    if (snapped === null) return null
    const snappedCoord = timeScale.timeToCoordinate(snapped as UTCTimestamp)
    return snappedCoord !== null && Number.isFinite(snappedCoord) ? snappedCoord : null
  }

  private resolvePoint(anchor: DrawingAnchor): { x: number; y: number } | null {
    const attached = this.attachedParam
    if (!attached) return null
    const x = this.resolveTimeCoordinate(anchor.time)
    const y = attached.series.priceToCoordinate(anchor.price)
    if (x === null || y === null || !Number.isFinite(x) || !Number.isFinite(y)) return null
    return { x, y }
  }

  private drawHorizontal(ctx: CanvasRenderingContext2D, width: number, price: number, color: string, dashed: boolean) {
    const y = this.attachedParam?.series.priceToCoordinate(price)
    if (y === null || y === undefined || !Number.isFinite(y)) return
    ctx.save()
    ctx.beginPath()
    ctx.strokeStyle = color
    ctx.lineWidth = 1.5
    if (dashed) ctx.setLineDash([5, 4])
    ctx.moveTo(0, y)
    ctx.lineTo(width, y)
    ctx.stroke()
    ctx.restore()
  }

  private drawTrendline(
    ctx: CanvasRenderingContext2D,
    start: DrawingAnchor,
    end: DrawingAnchor,
    color: string,
    dashed: boolean,
  ) {
    const p1 = this.resolvePoint(start)
    const p2 = this.resolvePoint(end)
    if (!p1 || !p2) return
    ctx.save()
    ctx.beginPath()
    ctx.strokeStyle = color
    ctx.lineWidth = 1.75
    if (dashed) ctx.setLineDash([5, 4])
    ctx.moveTo(p1.x, p1.y)
    ctx.lineTo(p2.x, p2.y)
    ctx.stroke()
    ctx.setLineDash([])
    drawAnchorDot(ctx, p1.x, p1.y, color)
    drawAnchorDot(ctx, p2.x, p2.y, color)
    ctx.restore()
  }

  private drawRuler(
    ctx: CanvasRenderingContext2D,
    mediaWidth: number,
    mediaHeight: number,
    start: DrawingAnchor,
    end: DrawingAnchor,
    dashed: boolean,
  ) {
    const state = this.state
    if (!state) return
    const p1 = this.resolvePoint(start)
    const p2 = this.resolvePoint(end)
    if (!p1 || !p2) return

    const metrics = computeRulerMetrics(start, end, state.barIndexByTime)
    const isUp = metrics.priceDelta >= 0
    const stroke = isUp ? state.theme.up : state.theme.down
    const fill = isUp ? state.theme.volumeUp : state.theme.volumeDown

    const left = Math.min(p1.x, p2.x)
    const top = Math.min(p1.y, p2.y)
    const rectWidth = Math.max(1, Math.abs(p2.x - p1.x))
    const rectHeight = Math.max(1, Math.abs(p2.y - p1.y))

    ctx.save()
    ctx.fillStyle = fill
    ctx.fillRect(left, top, rectWidth, rectHeight)

    ctx.strokeStyle = stroke
    ctx.lineWidth = 1
    if (dashed) ctx.setLineDash([4, 4])
    ctx.strokeRect(left, top, rectWidth, rectHeight)

    ctx.beginPath()
    ctx.setLineDash([4, 3])
    ctx.moveTo(p1.x, p1.y)
    ctx.lineTo(p2.x, p2.y)
    ctx.stroke()

    ctx.setLineDash([])
    drawAnchorDot(ctx, p1.x, p1.y, stroke)
    drawAnchorDot(ctx, p2.x, p2.y, stroke)

    const label = state.formatRulerLabel(metrics)
    ctx.font = '11px monospace'
    const textWidth = ctx.measureText(label).width
    const padX = 6
    const pillHeight = 20
    const pillWidth = textWidth + padX * 2
    const minX = 8
    const maxX = Math.max(minX, mediaWidth - pillWidth - 8)
    const minY = 8
    const maxY = Math.max(minY, mediaHeight - pillHeight - 8)
    const rawX = (p1.x + p2.x) / 2 - pillWidth / 2
    const rawY = isUp ? top - pillHeight - 6 : top + rectHeight + 6
    const boxX = Math.max(minX, Math.min(maxX, rawX))
    const boxY = Math.max(minY, Math.min(maxY, rawY))

    ctx.fillStyle = state.theme.background
    ctx.strokeStyle = stroke
    ctx.lineWidth = 1
    ctx.fillRect(boxX, boxY, pillWidth, pillHeight)
    ctx.strokeRect(boxX, boxY, pillWidth, pillHeight)

    ctx.fillStyle = state.theme.text
    ctx.textBaseline = 'middle'
    ctx.fillText(label, boxX + padX, boxY + pillHeight / 2)
    ctx.restore()
  }

  private drawPane(target: CanvasRenderTarget): void {
    const state = this.state
    if (!state || !this.attachedParam) return

    target.useMediaCoordinateSpace(({ context, mediaSize }) => {
      for (const drawing of state.drawings) {
        if (drawing.kind === 'horizontal') {
          this.drawHorizontal(context, mediaSize.width, drawing.price, state.theme.action, false)
        } else if (drawing.kind === 'trendline') {
          this.drawTrendline(context, drawing.start, drawing.end, state.theme.series1, false)
        } else {
          this.drawRuler(context, mediaSize.width, mediaSize.height, drawing.start, drawing.end, false)
        }
      }

      if (state.activeTool === 'horizontal' && state.hoverAnchor) {
        this.drawHorizontal(context, mediaSize.width, state.hoverAnchor.price, state.theme.action, true)
      } else if (state.activeTool === 'trendline' && state.draftAnchor && state.hoverAnchor) {
        this.drawTrendline(context, state.draftAnchor, state.hoverAnchor, state.theme.series1, true)
      } else if (state.activeTool === 'ruler' && state.draftAnchor && state.hoverAnchor) {
        this.drawRuler(context, mediaSize.width, mediaSize.height, state.draftAnchor, state.hoverAnchor, true)
      }
    })
  }
}
