import { describe, expect, it } from 'vitest'
import { computePerformanceStats } from '../../packages/domain/src/performance-stats'

function buy(id: number) {
  return {
    id,
    symbol: 'AAPL',
    type: 'BUY' as const,
    quantity: '10',
    price: '100',
    tradeDate: new Date('2025-12-30T15:00:00.000Z'),
  }
}
function sell(id: number) {
  return {
    id,
    symbol: 'AAPL',
    type: 'SELL' as const,
    quantity: '10',
    price: '110',
    // 2026-01-01 05:00 in Asia/Taipei is still 2025-12-31 in UTC.
    tradeDate: new Date('2025-12-31T21:00:00.000Z'),
  }
}

describe('performance period timezone', () => {
  it('buckets and dates the same trade in the account civil month', () => {
    const utc = computePerformanceStats([buy(1), sell(2)], { period: 'month', timezone: 'UTC' })
    const taipei = computePerformanceStats([buy(1), sell(2)], { period: 'month', timezone: 'Asia/Taipei' })
    expect(utc.periodStats.map(row => row.period)).toContain('2025-12')
    expect(taipei.periodStats.map(row => row.period)).toContain('2026-01')
    expect(utc.equityCurve.at(-1)?.date).toBe('2025-12-31')
    expect(taipei.equityCurve.at(-1)?.date).toBe('2026-01-01')
  })
})
