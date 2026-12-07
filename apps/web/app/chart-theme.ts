export type MarketChartTheme = {
  background: string
  text: string
  muted: string
  grid: string
  border: string
  up: string
  down: string
  volumeUp: string
  volumeDown: string
  series1: string
  series2: string
  series3: string
  areaTop: string
  areaBottom: string
  action: string
  warning: string
}

const DEFAULT_FALLBACKS: Record<string, string> = {
  surface: '#ffffff',
  text: '#2b2723',
  muted: '#6d655e',
  rule: '#e2ddd5',
  up: '#1f7a4c',
  down: '#c23b2b',
  series1: '#2c6ca8',
  series2: '#91469c',
  series3: '#a36d1f',
  action: '#2d3a4b',
  warning: '#8a5a14',
}

type RgbTuple = [number, number, number, number]

function clampChannel(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)))
}

function clampAlpha(value: number): number {
  return Math.max(0, Math.min(1, value))
}

function formatRgbTuple([r, g, b, a]: RgbTuple, alphaOverride?: number): string {
  const effectiveAlpha = alphaOverride !== undefined ? clampAlpha(alphaOverride) : a
  if (effectiveAlpha >= 0.999) return `rgb(${r}, ${g}, ${b})`
  const roundedAlpha = Math.round(effectiveAlpha * 1000) / 1000
  return `rgba(${r}, ${g}, ${b}, ${roundedAlpha})`
}

function parseHexColor(color: string): RgbTuple | null {
  const hex = color.slice(1)
  if (!/^[\da-f]+$/iu.test(hex)) return null
  if (hex.length === 3 || hex.length === 4) {
    const r = Number.parseInt(hex[0]! + hex[0]!, 16)
    const g = Number.parseInt(hex[1]! + hex[1]!, 16)
    const b = Number.parseInt(hex[2]! + hex[2]!, 16)
    const a = hex.length === 4 ? Number.parseInt(hex[3]! + hex[3]!, 16) / 255 : 1
    return [r, g, b, a]
  }
  if (hex.length === 6 || hex.length === 8) {
    const r = Number.parseInt(hex.slice(0, 2), 16)
    const g = Number.parseInt(hex.slice(2, 4), 16)
    const b = Number.parseInt(hex.slice(4, 6), 16)
    const a = hex.length === 8 ? Number.parseInt(hex.slice(6, 8), 16) / 255 : 1
    return [r, g, b, a]
  }
  return null
}

function parseRgbFunction(color: string): RgbTuple | null {
  const match = /^rgba?\(\s*([^)]+)\s*\)$/iu.exec(color)
  if (!match) return null
  const body = match[1]!.replace(/\s*\/\s*/g, ',')
  const parts = body.split(/[\s,]+/u).filter(Boolean)
  if (parts.length !== 3 && parts.length !== 4) return null
  const numbers = parts.map(part =>
    part.endsWith('%') ? (Number.parseFloat(part) / 100) * 255 : Number.parseFloat(part),
  )
  if (numbers.some(value => !Number.isFinite(value))) return null
  let alpha = 1
  if (parts.length === 4) {
    const rawAlpha = parts[3]!
    alpha = rawAlpha.endsWith('%') ? Number.parseFloat(rawAlpha) / 100 : Number.parseFloat(rawAlpha)
    if (!Number.isFinite(alpha)) return null
  }
  return [clampChannel(numbers[0]!), clampChannel(numbers[1]!), clampChannel(numbers[2]!), clampAlpha(alpha)]
}

let cachedContext: CanvasRenderingContext2D | null | undefined

function getCanvasContext(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null
  if (cachedContext !== undefined) return cachedContext
  try {
    const canvas = document.createElement('canvas')
    canvas.width = 1
    canvas.height = 1
    cachedContext = canvas.getContext('2d', { willReadFrequently: true })
  } catch {
    cachedContext = null
  }
  return cachedContext
}

function resolveWithCanvas(cssColor: string): RgbTuple | null {
  const ctx = getCanvasContext()
  if (!ctx) return null
  ctx.fillStyle = '#010203'
  ctx.fillStyle = cssColor
  const first = ctx.fillStyle
  ctx.fillStyle = '#040506'
  ctx.fillStyle = cssColor
  const second = ctx.fillStyle
  if (first !== second) return null
  ctx.clearRect(0, 0, 1, 1)
  ctx.fillRect(0, 0, 1, 1)
  const data = ctx.getImageData(0, 0, 1, 1).data
  return [data[0] ?? 0, data[1] ?? 0, data[2] ?? 0, (data[3] ?? 255) / 255]
}

/**
 * Normalizes any CSS color (including `oklch(...)` tokens) to `rgb()`/`rgba()`
 * so canvas-based chart libraries never fall back to black on unsupported color spaces.
 */
export function normalizeCanvasColor(cssColor: string, fallback: string, alphaOverride?: number): string {
  const trimmed = cssColor.trim()
  if (trimmed) {
    if (trimmed.startsWith('#')) {
      const parsed = parseHexColor(trimmed)
      if (parsed) return formatRgbTuple(parsed, alphaOverride)
    } else if (/^rgba?\(/iu.test(trimmed)) {
      const parsed = parseRgbFunction(trimmed)
      if (parsed) return formatRgbTuple(parsed, alphaOverride)
    }
    const rendered = resolveWithCanvas(trimmed)
    if (rendered) return formatRgbTuple(rendered, alphaOverride)
  }
  if (fallback.startsWith('#')) {
    const parsedFallback = parseHexColor(fallback)
    if (parsedFallback) return formatRgbTuple(parsedFallback, alphaOverride)
  }
  if (/^rgba?\(/iu.test(fallback)) {
    const parsedFallback = parseRgbFunction(fallback)
    if (parsedFallback) return formatRgbTuple(parsedFallback, alphaOverride)
  }
  return fallback
}

export function resolveChartTheme(element?: Element | null): MarketChartTheme {
  const style =
    typeof window !== 'undefined' && typeof document !== 'undefined'
      ? window.getComputedStyle(element ?? document.documentElement)
      : null
  const readVar = (name: string) => style?.getPropertyValue(name).trim() ?? ''

  const background = normalizeCanvasColor(readVar('--surface'), DEFAULT_FALLBACKS.surface!)
  const text = normalizeCanvasColor(readVar('--text'), DEFAULT_FALLBACKS.text!)
  const muted = normalizeCanvasColor(readVar('--muted'), DEFAULT_FALLBACKS.muted!)
  const rule = normalizeCanvasColor(readVar('--rule'), DEFAULT_FALLBACKS.rule!)
  const up = normalizeCanvasColor(readVar('--market-up'), DEFAULT_FALLBACKS.up!)
  const down = normalizeCanvasColor(readVar('--market-down'), DEFAULT_FALLBACKS.down!)
  const series1 = normalizeCanvasColor(readVar('--series-1'), DEFAULT_FALLBACKS.series1!)
  const series2 = normalizeCanvasColor(readVar('--series-2'), DEFAULT_FALLBACKS.series2!)
  const series3 = normalizeCanvasColor(readVar('--series-3'), DEFAULT_FALLBACKS.series3!)
  const action = normalizeCanvasColor(readVar('--action'), DEFAULT_FALLBACKS.action!)
  const warning = normalizeCanvasColor(readVar('--tint-warn-text'), DEFAULT_FALLBACKS.warning!)

  return {
    background,
    text,
    muted,
    grid: normalizeCanvasColor(readVar('--rule'), DEFAULT_FALLBACKS.rule!, 0.6),
    border: rule,
    up,
    down,
    volumeUp: normalizeCanvasColor(readVar('--market-up'), DEFAULT_FALLBACKS.up!, 0.35),
    volumeDown: normalizeCanvasColor(readVar('--market-down'), DEFAULT_FALLBACKS.down!, 0.35),
    series1,
    series2,
    series3,
    areaTop: normalizeCanvasColor(readVar('--series-1'), DEFAULT_FALLBACKS.series1!, 0.24),
    areaBottom: normalizeCanvasColor(readVar('--series-1'), DEFAULT_FALLBACKS.series1!, 0.02),
    action,
    warning,
  }
}
