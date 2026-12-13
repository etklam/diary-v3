import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

// Ticket 101: every judged figure goes through apps/web/app/market-display.ts.
// This is the regression guard for that, because the property that broke was not
// any single page's output — it was that each page grew its own formatter. A unit
// test of the formatters cannot catch a new page reaching for Intl directly.

const appRoot = join(import.meta.dirname, '../../apps/web/app')
const boundary = 'market-display.ts'

/**
 * Surfaces allowed to format numbers themselves, each for a reason that is not
 * "a figure in the interface". Adding to this list is a design decision: it means
 * asserting the value is not a money, quantity or percentage figure a reader judges.
 */
const allowed = new Map([
  // Chart axis labels are deliberately compact ("1.2M") so an axis stays legible.
  ['performance-chart.tsx', 'compact chart axis labels'],
  // Bytes are not money; KB/MB is their own unit with its own convention.
  ['routes/sec-filing-detail.tsx', 'file sizes in KB/MB'],
  // SVG geometry, not a displayed figure.
  ['features/market-rotation/sparkline.ts', 'SVG path coordinates'],
  // Years to financial independence is neither money nor a percentage.
  ['routes/fire.tsx', 'years to freedom at one decimal'],
  // Result counts inside translated sentences.
  ['guru-intelligence-copy.ts', 'counts inside translated copy'],
])

/**
 * A whole-file exemption also hides `Intl.NumberFormat` and `toLocaleString`,
 * so a file whose only legitimate call is payload serialization lists the exact
 * formatter it may keep. Position sizing sends `maxPositionSize` to the API as a
 * two-decimal string; its displayed figures now flow through market-display.ts.
 */
const narrowed = new Map<string, { reason: string; permitted: readonly RegExp[] }>([
  [
    'routes/position-sizing.tsx',
    {
      reason: 'toFixed(2) serializes the maxPositionSize form value sent to the API',
      permitted: [/\.toFixed\(/u],
    },
  ],
])

const FORMATTERS = [
  [/Intl\.NumberFormat/u, 'Intl.NumberFormat'],
  [/\.toFixed\(/u, 'toFixed'],
  [/\.toLocaleString\(/u, 'toLocaleString'],
] as const

function offenses(name: string, source: string): string[] {
  const exemption = narrowed.get(name)
  return FORMATTERS.filter(([pattern]) => {
    const permitted = exemption?.permitted.some(rule => rule.source === pattern.source) ?? false
    return !permitted && pattern.test(source)
  }).map(([, label]) => `${name}: ${label}`)
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap(entry => {
    const path = join(dir, entry)
    if (statSync(path).isDirectory()) return sourceFiles(path)
    return /\.tsx?$/u.test(entry) ? [path] : []
  })
}

describe('figure formatting boundary', () => {
  it('keeps every judged figure inside the display module', () => {
    const offenders: string[] = []
    for (const path of sourceFiles(appRoot)) {
      const name = relative(appRoot, path)
      if (name === boundary || allowed.has(name)) continue
      const source = readFileSync(path, 'utf8')
      offenders.push(...offenses(name, source))
    }
    expect(offenders).toEqual([])
  })

  it('keeps the position-sizing exemption to payload serialization only', () => {
    expect(offenses('routes/position-sizing.tsx', 'const payload = total.toFixed(2)')).toEqual([])
    expect(offenses('routes/position-sizing.tsx', 'new Intl.NumberFormat(locale).format(value)')).toEqual([
      'routes/position-sizing.tsx: Intl.NumberFormat',
    ])
    expect(offenses('routes/position-sizing.tsx', "value.toLocaleString('en')")).toEqual([
      'routes/position-sizing.tsx: toLocaleString',
    ])
  })

  it('names a reason for every surface exempted from the boundary', () => {
    for (const [name, reason] of allowed) {
      expect(reason.length, name).toBeGreaterThan(0)
      // An exemption that no longer formats anything should be deleted, not kept.
      const source = readFileSync(join(appRoot, name), 'utf8')
      expect(
        FORMATTERS.some(([pattern]) => pattern.test(source)),
        name,
      ).toBe(true)
    }
    for (const [name, exemption] of narrowed) {
      expect(exemption.reason.length, name).toBeGreaterThan(0)
      const source = readFileSync(join(appRoot, name), 'utf8')
      for (const rule of exemption.permitted) expect(rule.test(source), `${name}: ${rule.source}`).toBe(true)
    }
  })
})
