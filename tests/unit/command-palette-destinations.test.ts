import { describe, expect, it } from 'vitest'
import { destinations, symbolCandidate, type Locale } from '../../apps/web/app/destinations'

describe('symbolCandidate', () => {
  it.each(['AAPL', 'BRK.B', '0700.HK', '2330.TW'])('keeps the canonical symbol %s', query => {
    expect(symbolCandidate(query)).toBe(query)
  })

  it.each([
    ['aapl', 'AAPL'],
    ['brk.b', 'BRK.B'],
    ['0700.hk', '0700.HK'],
    ['2330.tw', '2330.TW'],
    ['  aapl  ', 'AAPL'],
  ])('canonicalises %j to %s', (query, expected) => {
    expect(symbolCandidate(query)).toBe(expected)
  })

  it.each(['AAPL stock', 'buy tsla', '', '   ', 'AAPL!', '1234', 'TOOLONGTICKER'])('rejects %j', query => {
    expect(symbolCandidate(query)).toBeNull()
  })
})

describe('command palette destinations', () => {
  const expectedWriteLabel: Record<Locale, string> = {
    en: 'Write a full diary',
    'zh-TW': '寫完整日記',
    'zh-CN': '写完整日记',
  }

  it.each<Locale>(['en', 'zh-TW', 'zh-CN'])('%s exposes the full-diary writer with a usable label', locale => {
    const entries = destinations(locale)
    const writer = entries.find(entry => entry.path === '/diaries/new')

    expect(writer).toBeDefined()
    expect(writer?.label).toBe(expectedWriteLabel[locale])
    for (const entry of entries) {
      expect(entry.path.startsWith('/')).toBe(true)
      expect(entry.label.trim().length).toBeGreaterThan(0)
    }
  })
})
