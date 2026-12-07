import { describe, expect, it } from 'vitest'
import type { MarketOhlcvBar } from '@diary/contracts/market'
import { alignRecordTimestamp, barDayUtc, recordDayUtc } from '../../apps/web/app/chart-overlays'

function bar(day: string, close = 100): MarketOhlcvBar {
  return {
    timestamp: Math.floor(Date.parse(`${day}T00:00:00Z`) / 1000),
    open: close,
    high: close,
    low: close,
    close,
    volume: null,
  }
}

const bars = [bar('2026-08-31'), bar('2026-09-01'), bar('2026-09-02')]
const barDays = bars.map(entry => barDayUtc(entry.timestamp))

describe('record day normalization', () => {
  it('keeps a calendar day and converts an instant to its UTC day', () => {
    expect(recordDayUtc('2026-09-01')).toBe('2026-09-01')
    expect(recordDayUtc('2026-09-01T21:30:00Z')).toBe('2026-09-01')
    expect(recordDayUtc('not-a-date')).toBeNull()
  })
})

describe('alignRecordTimestamp', () => {
  it('uses the exact bar for a matching day', () => {
    expect(alignRecordTimestamp(bars, barDays, '2026-09-01', '1d')).toBe(bars[1]!.timestamp)
  })

  it('pins a nearby non-trading day onto the preceding bar within the grace window', () => {
    // Saturday after the visible Friday close.
    expect(alignRecordTimestamp(bars, barDays, '2026-09-05', '1d')).toBe(bars[2]!.timestamp)
  })

  it('drops records after a replay cutoff instead of pinning them onto it', () => {
    const cutoff = barDays[1]!
    expect(alignRecordTimestamp(bars, barDays, '2026-09-04', '1d', cutoff)).toBeNull()
    expect(alignRecordTimestamp(bars, barDays, '2026-09-02', '1d', cutoff)).toBeNull()
  })

  it('still aligns records on or before the replay cutoff', () => {
    const cutoff = barDays[1]!
    expect(alignRecordTimestamp(bars, barDays, '2026-09-01', '1d', cutoff)).toBe(bars[1]!.timestamp)
    expect(alignRecordTimestamp(bars, barDays, '2026-08-30', '1d', cutoff)).toBe(bars[0]!.timestamp)
  })
})
