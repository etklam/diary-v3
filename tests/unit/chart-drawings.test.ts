import { afterEach, describe, expect, it, vi } from 'vitest'

function createMemoryStorage(): Storage {
  const data = Object.create(null) as Record<string, string>
  return Object.defineProperties(data, {
    length: { get: () => Object.keys(data).length },
    clear: {
      value: () => {
        for (const key of Object.keys(data)) delete data[key]
      },
    },
    getItem: { value: (key: string) => (key in data ? data[key]! : null) },
    key: { value: (index: number) => Object.keys(data)[index] ?? null },
    removeItem: {
      value: (key: string) => {
        delete data[key]
      },
    },
    setItem: {
      value: (key: string, value: string) => {
        data[key] = String(value)
      },
    },
  }) as unknown as Storage
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('chart-drawings geometry & replay filtering', () => {
  it('computes price delta, percent change, bar span, and calendar days accurately', async () => {
    vi.resetModules()
    const { computeRulerMetrics, filterDrawingsForReplay } = await import('../../apps/web/app/chart-drawings')
    const barIndexByTime = new Map<number, number>([
      [1_700_000_000, 10],
      [1_700_259_200, 13],
    ])
    const metrics = computeRulerMetrics(
      { time: 1_700_000_000, price: 100 },
      { time: 1_700_259_200, price: 112.5 },
      barIndexByTime,
    )
    expect(metrics).toEqual({
      priceDelta: 12.5,
      percentChange: 12.5,
      barCount: 3,
      calendarDays: 3,
    })

    const horizontal = { id: 'h1', kind: 'horizontal' as const, price: 105, createdAt: 1 }
    const pastTrend = {
      id: 't1',
      kind: 'trendline' as const,
      start: { time: 1_700_000_000, price: 100 },
      end: { time: 1_700_086_400, price: 108 },
      createdAt: 2,
    }
    const futureRuler = {
      id: 'r1',
      kind: 'ruler' as const,
      start: { time: 1_700_000_000, price: 100 },
      end: { time: 1_700_259_200, price: 112.5 },
      createdAt: 3,
    }

    expect(filterDrawingsForReplay([horizontal, pastTrend, futureRuler], 1_700_086_400)).toEqual([
      horizontal,
      pastTrend,
    ])
    expect(filterDrawingsForReplay([horizontal, pastTrend, futureRuler], null)).toHaveLength(3)
  })

  it('drops invalid parsed drawing entries and enforces the per-symbol cap', async () => {
    vi.resetModules()
    const { MAX_DRAWINGS_PER_SYMBOL, parseChartDrawings } = await import('../../apps/web/app/chart-drawings')
    const validAndInvalid: unknown[] = [
      null,
      { id: '', kind: 'horizontal', price: 100, createdAt: 1 },
      { id: 'bad-price', kind: 'horizontal', price: -5, createdAt: 1 },
      {
        id: 'bad-anchor',
        kind: 'trendline',
        start: { time: 1.5, price: 10 },
        end: { time: 2, price: 12 },
        createdAt: 1,
      },
    ]
    for (let i = 0; i < MAX_DRAWINGS_PER_SYMBOL + 5; i += 1) {
      validAndInvalid.push({ id: `h-${i}`, kind: 'horizontal', price: 100 + i, createdAt: i })
    }

    const parsed = parseChartDrawings(validAndInvalid)
    expect(parsed).toHaveLength(MAX_DRAWINGS_PER_SYMBOL)
    expect(parsed[0]?.id).toBe('h-5')
    expect(parsed[parsed.length - 1]?.id).toBe(`h-${MAX_DRAWINGS_PER_SYMBOL + 4}`)
  })
})

describe('chart-drawings storage isolation & sign-out cleanup', () => {
  it('isolates drawings by account and symbol, blocks guest writes, and clears all keys on explicit sign-out', async () => {
    vi.resetModules()
    const mem = createMemoryStorage()
    vi.stubGlobal('localStorage', mem)
    vi.stubGlobal('window', {
      location: { origin: 'http://localhost', pathname: '/stocks/AAPL' },
      addEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })

    const session = await import('../../apps/web/app/session')
    const drawings = await import('../../apps/web/app/chart-drawings')

    session.markSignedIn(true)
    const itemA = { id: 'a-1', kind: 'horizontal' as const, price: 215, createdAt: 1 }
    const itemB = { id: 'b-1', kind: 'horizontal' as const, price: 420, createdAt: 2 }

    // Guest or empty symbol writes are ignored.
    expect(drawings.writeChartDrawings(null, 'AAPL', [itemA])).toBe(false)
    expect(mem.length).toBe(0)

    expect(drawings.writeChartDrawings('acct-1', 'aapl', [itemA])).toBe(true)
    expect(drawings.writeChartDrawings('acct-2', 'AAPL', [itemB])).toBe(true)
    expect(drawings.readChartDrawings('acct-1', 'AAPL')).toEqual([itemA])
    expect(drawings.readChartDrawings('acct-1', 'MSFT')).toEqual([])
    expect(drawings.readChartDrawings('acct-2', 'AAPL')).toEqual([itemB])

    // Cross-tab logout or explicit sign-out clears all chart drawing keys and blocks late writes.
    session.clearPrivateSession(false, true)
    expect(Object.keys(mem).filter(key => key.startsWith(drawings.CHART_DRAWINGS_STORAGE_PREFIX))).toEqual([])
    expect(drawings.readChartDrawings('acct-1', 'AAPL')).toEqual([])

    session.clearPrivateSession(true, false)
    expect(drawings.writeChartDrawings('acct-1', 'AAPL', [itemA])).toBe(false)
    expect(Object.keys(mem).filter(key => key.startsWith(drawings.CHART_DRAWINGS_STORAGE_PREFIX))).toEqual([])
    expect(drawings.readChartDrawings('acct-1', 'AAPL')).toEqual([])
  })
})
