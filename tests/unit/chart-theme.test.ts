import { afterEach, describe, expect, it, vi } from 'vitest'
import { normalizeCanvasColor, resolveChartTheme } from '../../apps/web/app/chart-theme'

describe('normalizeCanvasColor', () => {
  it('expands 3- and 4-digit hex colors', () => {
    expect(normalizeCanvasColor('#abc', '#000')).toBe('rgb(170, 187, 204)')
    expect(normalizeCanvasColor('#abcD', '#000')).toBe('rgba(170, 187, 204, 0.867)')
  })

  it('parses 6- and 8-digit hex colors', () => {
    expect(normalizeCanvasColor('#aabbcc', '#000')).toBe('rgb(170, 187, 204)')
    expect(normalizeCanvasColor('#aabbcc80', '#000')).toBe('rgba(170, 187, 204, 0.502)')
  })

  it('parses rgb() and rgba() functions, including percent and slash syntax', () => {
    expect(normalizeCanvasColor('rgb(10, 20, 30)', '#000')).toBe('rgb(10, 20, 30)')
    expect(normalizeCanvasColor('rgba(10, 20, 30, 0.25)', '#000')).toBe('rgba(10, 20, 30, 0.25)')
    expect(normalizeCanvasColor('rgb(100% 0% 0%)', '#000')).toBe('rgb(255, 0, 0)')
    expect(normalizeCanvasColor('rgba(10 20 30 / 40%)', '#000')).toBe('rgba(10, 20, 30, 0.4)')
  })

  it('applies an alpha override and clamps it into range', () => {
    expect(normalizeCanvasColor('#ffffff', '#000', 0.5)).toBe('rgba(255, 255, 255, 0.5)')
    expect(normalizeCanvasColor('#ffffff', '#000', 0)).toBe('rgba(255, 255, 255, 0)')
    expect(normalizeCanvasColor('#ffffff', '#000', 1)).toBe('rgb(255, 255, 255)')
    expect(normalizeCanvasColor('rgba(1, 2, 3, 0.25)', '#000', 2)).toBe('rgb(1, 2, 3)')
  })

  it('falls back to the provided normalized color when CSS cannot be parsed', () => {
    expect(normalizeCanvasColor('not-a-color', '#123456')).toBe('rgb(18, 52, 86)')
    expect(normalizeCanvasColor('rgb(1, 2)', '#123456')).toBe('rgb(18, 52, 86)')
    expect(normalizeCanvasColor('', '#123456')).toBe('rgb(18, 52, 86)')
  })

  it('returns the raw fallback when neither color can be parsed', () => {
    expect(normalizeCanvasColor('not-a-color', 'currentColor')).toBe('currentColor')
  })

  it('handles a color resolved outside a browser without throwing', () => {
    // Node has no `document`, so the canvas resolver is unavailable; an
    // unsupported color space degrades to the fallback instead of crashing.
    expect(() => normalizeCanvasColor('oklch(0.7 0.1 200)', '#010203')).not.toThrow()
    expect(normalizeCanvasColor('oklch(0.7 0.1 200)', '#010203')).toBe('rgb(1, 2, 3)')
  })
})

describe('resolveChartTheme', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('uses the documented fallbacks when no browser styles are available', () => {
    const theme = resolveChartTheme()
    expect(theme.background).toBe('rgb(255, 255, 255)')
    expect(theme.text).toBe('rgb(43, 39, 35)')
    expect(theme.up).toBe('rgb(31, 122, 76)')
    expect(theme.down).toBe('rgb(194, 59, 43)')
    expect(theme.series1).toBe('rgb(44, 108, 168)')
    expect(theme.grid).toBe('rgba(226, 221, 213, 0.6)')
    expect(theme.volumeUp).toBe('rgba(31, 122, 76, 0.35)')
    expect(theme.areaTop).toBe('rgba(44, 108, 168, 0.24)')
    expect(theme.areaBottom).toBe('rgba(44, 108, 168, 0.02)')
  })
})
