import { describe, expect, it } from 'vitest'
import { getMarketDataCacheTtlSeconds } from '../../apps/api/src/market-data/ttl'

const expires = (now: string) => {
  const at = new Date(now)
  return new Date(at.getTime() + getMarketDataCacheTtlSeconds('quote', at) * 1000)
}

describe('quote cache TTL session boundary', () => {
  it('expires a weekend entry before the Monday open', () => {
    // Sunday 16:00 America/New_York (EST).
    const expiry = expires('2026-12-06T21:00:00.000Z')
    // Monday 09:30 ET.
    expect(expiry.getTime()).toBeLessThanOrEqual(new Date('2026-12-07T14:30:00.000Z').getTime())
  })

  it('expires a pre-open entry at the open, not an hour into the session', () => {
    // Monday 09:00 ET.
    expect(expires('2026-12-07T14:00:00.000Z').toISOString()).toBe('2026-12-07T14:30:00.000Z')
  })

  it('keeps the five-minute TTL during regular hours', () => {
    expect(getMarketDataCacheTtlSeconds('quote', new Date('2026-12-07T14:35:00.000Z'))).toBe(300)
  })

  it('does not let a Friday-after-close entry survive to Monday', () => {
    // Friday 16:05 ET.
    const expiry = expires('2026-12-04T21:05:00.000Z')
    expect(expiry.getTime()).toBeLessThan(new Date('2026-12-07T14:30:00.000Z').getTime())
  })
})
