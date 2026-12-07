import { describe, expect, it } from 'vitest'
import {
  MAX_RECENT_VISITS,
  parseRecentVisits,
  upsertRecentVisit,
  visitTargetFromRoute,
  type RecentVisit,
} from '../../apps/web/app/recent-visits'

const visit = (path: string, label: string, kind: RecentVisit['kind'] = 'stock'): RecentVisit => ({
  path,
  label,
  kind,
})

describe('parseRecentVisits', () => {
  it('returns an empty list for missing or malformed storage', () => {
    expect(parseRecentVisits(null)).toEqual([])
    expect(parseRecentVisits('')).toEqual([])
    expect(parseRecentVisits('not json')).toEqual([])
    expect(parseRecentVisits('{"path":"/stocks/AAPL"}')).toEqual([])
  })

  it('drops invalid entries, trims labels and deduplicates by path', () => {
    const raw = JSON.stringify([
      { path: '/stocks/AAPL', label: ' AAPL ', kind: 'stock' },
      { path: 'stocks/AA', label: 'AA', kind: 'stock' },
      { path: '/stocks/TSLA', label: '   ', kind: 'stock' },
      { path: '/stocks/NVDA', label: 'NVDA', kind: 'unknown' },
      { path: '/stocks/AAPL', label: 'Duplicate', kind: 'stock' },
      { path: '/diaries/7', label: 'A diary', kind: 'diary' },
      null,
      'string',
    ])
    expect(parseRecentVisits(raw)).toEqual([visit('/stocks/AAPL', 'AAPL'), visit('/diaries/7', 'A diary', 'diary')])
  })

  it(`caps the list at ${MAX_RECENT_VISITS} entries`, () => {
    const raw = JSON.stringify(
      Array.from({ length: MAX_RECENT_VISITS + 3 }, (_, index) => ({
        path: `/stocks/S${index}`,
        label: `S${index}`,
        kind: 'stock',
      })),
    )
    const parsed = parseRecentVisits(raw)
    expect(parsed).toHaveLength(MAX_RECENT_VISITS)
    expect(parsed.map(item => item.path)).toEqual([
      '/stocks/S0',
      '/stocks/S1',
      '/stocks/S2',
      '/stocks/S3',
      '/stocks/S4',
    ])
  })
})

describe('upsertRecentVisit', () => {
  it('puts a new visit first', () => {
    const list = [visit('/stocks/TSLA', 'TSLA'), visit('/stocks/NVDA', 'NVDA')]
    expect(upsertRecentVisit(list, visit('/stocks/AAPL', 'AAPL'))).toEqual([
      visit('/stocks/AAPL', 'AAPL'),
      visit('/stocks/TSLA', 'TSLA'),
      visit('/stocks/NVDA', 'NVDA'),
    ])
  })

  it('moves an existing path to the front with the newest label', () => {
    const list = [visit('/stocks/TSLA', 'TSLA'), visit('/stocks/AAPL', 'Old label'), visit('/stocks/NVDA', 'NVDA')]
    expect(upsertRecentVisit(list, visit('/stocks/AAPL', 'New label'))).toEqual([
      visit('/stocks/AAPL', 'New label'),
      visit('/stocks/TSLA', 'TSLA'),
      visit('/stocks/NVDA', 'NVDA'),
    ])
  })

  it(`keeps at most ${MAX_RECENT_VISITS} entries`, () => {
    const list = Array.from({ length: MAX_RECENT_VISITS }, (_, index) => visit(`/stocks/S${index}`, `S${index}`))
    const next = upsertRecentVisit(list, visit('/stocks/NEW', 'NEW'))
    expect(next).toHaveLength(MAX_RECENT_VISITS)
    expect(next[0]).toEqual(visit('/stocks/NEW', 'NEW'))
    expect(next.map(item => item.path)).not.toContain(`/stocks/S${MAX_RECENT_VISITS - 1}`)
  })

  it('ignores items with a non-absolute path or blank label', () => {
    const list = [visit('/stocks/TSLA', 'TSLA')]
    expect(upsertRecentVisit(list, visit('stocks/AAPL', 'AAPL'))).toEqual(list)
    expect(upsertRecentVisit(list, visit('/stocks/AAPL', '   '))).toEqual(list)
  })
})

describe('visitTargetFromRoute', () => {
  it('normalizes a company symbol to uppercase', () => {
    expect(visitTargetFromRoute('/stocks/aapl')).toEqual(visit('/stocks/AAPL', 'AAPL'))
    expect(visitTargetFromRoute('/stocks/brk.b')).toEqual(visit('/stocks/BRK.B', 'BRK.B'))
  })

  it('ignores reserved stock routes', () => {
    for (const path of ['/stocks/holdings', '/stocks/portfolio', '/stocks/watchlist', '/stocks/alerts'])
      expect(visitTargetFromRoute(path)).toBeNull()
  })

  it('records the thesis route with a heading or a fallback label', () => {
    expect(visitTargetFromRoute('/stocks/aapl/thesis', 'Apple thesis')).toEqual(
      visit('/stocks/AAPL/thesis', 'Apple thesis'),
    )
    expect(visitTargetFromRoute('/stocks/aapl/thesis')).toEqual(visit('/stocks/AAPL/thesis', 'AAPL · Thesis'))
  })

  it('records a diary only when a heading is available', () => {
    expect(visitTargetFromRoute('/diaries/123', 'My entry')).toEqual(visit('/diaries/123', 'My entry', 'diary'))
    expect(visitTargetFromRoute('/diaries/123')).toBeNull()
  })

  it('ignores reserved diary routes', () => {
    for (const path of ['/diaries/new', '/diaries/quick', '/diaries/export', '/diaries/settings'])
      expect(visitTargetFromRoute(path, 'Heading')).toBeNull()
  })

  it('records a trade plan only when a heading is available', () => {
    expect(visitTargetFromRoute('/trade-plans/99', 'Breakout plan')).toEqual(
      visit('/trade-plans/99', 'Breakout plan', 'plan'),
    )
    expect(visitTargetFromRoute('/trade-plans/99')).toBeNull()
    expect(visitTargetFromRoute('/trade-plans/new', 'New plan')).toBeNull()
  })

  it('ignores unrelated routes', () => {
    expect(visitTargetFromRoute('/stocks')).toBeNull()
    expect(visitTargetFromRoute('/stocks/AAPL/other', 'AAPL')).toBeNull()
    expect(visitTargetFromRoute('/diaries/123/review', 'Review')).toBeNull()
    expect(visitTargetFromRoute('/timeline')).toBeNull()
  })
})
