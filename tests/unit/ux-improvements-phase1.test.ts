import { describe, expect, it } from 'vitest'
import { computeTradePlanMetrics } from '../../packages/domain/src/trade-plan-metrics'
import { inferTradeCsvColumns, mapTradeCsvRows, parseCsvRecords } from '../../packages/domain/src/trade-csv'
import { diaryListQuerySchema } from '../../packages/contracts/src/diary-list'
import { alertSnoozeRequestSchema } from '../../packages/contracts/src/alerts'
import { tradeImportRequestSchema } from '../../packages/contracts/src/export-import'

describe('computeTradePlanMetrics', () => {
  it('computes stop-loss %, target %, and R:R from entryPrice', () => {
    const metrics = computeTradePlanMetrics({
      entryPrice: '100',
      stopLoss: '95',
      targetPrice: '115',
    })
    expect(metrics.referenceEntry).toBe(100)
    expect(metrics.stopLossPct).toBeCloseTo(-5)
    expect(metrics.targetPct).toBeCloseTo(15)
    expect(metrics.riskRewardRatio).toBeCloseTo(3)
  })

  it('uses entry zone midpoint when entryPrice is missing', () => {
    const metrics = computeTradePlanMetrics({
      entryZoneLow: '190',
      entryZoneHigh: '210',
      stopLoss: '180',
      targetPrice: '240',
    })
    expect(metrics.referenceEntry).toBe(200)
    expect(metrics.stopLossPct).toBeCloseTo(-10)
    expect(metrics.targetPct).toBeCloseTo(20)
    expect(metrics.riskRewardRatio).toBeCloseTo(2)
  })

  it('returns null R:R when stop and target are on the same side of entry', () => {
    const metrics = computeTradePlanMetrics({
      entryPrice: '100',
      stopLoss: '105',
      targetPrice: '115',
    })
    expect(metrics.riskRewardRatio).toBeNull()
  })

  it('handles missing entry gracefully', () => {
    expect(computeTradePlanMetrics({ stopLoss: '90', targetPrice: '120' })).toEqual({
      referenceEntry: null,
      stopLossPct: null,
      targetPct: null,
      riskRewardRatio: null,
    })
  })
})

describe('trade-csv helpers', () => {
  it('parses RFC-4180 CSV with BOM, quotes, and CRLF', () => {
    const records = parseCsvRecords(
      '\uFEFFSymbol,Type,Quantity,Price,Date,Notes\r\nAAPL,BUY,"1,200",185.50,2026-10-01,"Breakout, ""high"" volume"\r\n',
    )
    expect(records).toEqual([
      ['Symbol', 'Type', 'Quantity', 'Price', 'Date', 'Notes'],
      ['AAPL', 'BUY', '1,200', '185.50', '2026-10-01', 'Breakout, "high" volume'],
    ])
  })

  it('infers English and Chinese columns and maps valid rows while reporting errors', () => {
    const records = parseCsvRecords(
      '股票代號,買賣,股數,成交價,交易日期,策略,備註\n' +
        'aapl,買入,"100",182.40,2026-10-05,Breakout,Starter\n' +
        'msft,賣出,50,$410.00,2026/10/06,,Trim\n' +
        'nvda,HOLD,10,120,2026-10-07,,Bad side\n' +
        'tsla,BUY,0,200,2026-10-08,,Zero qty\n',
    )
    const mapping = inferTradeCsvColumns(records[0]!)
    expect(mapping).toEqual({
      symbol: 0,
      type: 1,
      quantity: 2,
      price: 3,
      date: 4,
      strategy: 5,
      emotion: null,
      notes: 6,
    })
    const result = mapTradeCsvRows(records, mapping)
    expect(result.rows).toEqual([
      {
        symbol: 'AAPL',
        type: 'BUY',
        quantity: '100',
        price: '182.4',
        date: '2026-10-05',
        tradeDate: '2026-10-05T00:00:00.000Z',
        dateOnly: true,
        strategy: 'Breakout',
        notes: 'Starter',
      },
      {
        symbol: 'MSFT',
        type: 'SELL',
        quantity: '50',
        price: '410',
        date: '2026-10-06',
        tradeDate: '2026-10-06T00:00:00.000Z',
        dateOnly: true,
        notes: 'Trim',
      },
    ])
    expect(result.errors).toHaveLength(2)
    expect(result.errors.map(e => e.rowNumber)).toEqual([4, 5])
  })
})

describe('Phase 1 contracts', () => {
  it('accepts trimmed tag filter in diaryListQuerySchema', () => {
    const parsed = diaryListQuerySchema.parse({ tag: '  earnings  ' })
    expect(parsed.tag).toBe('earnings')
  })

  it('validates alertSnoozeRequestSchema UTC instant', () => {
    expect(alertSnoozeRequestSchema.parse({ triggerAt: '2026-12-01T09:00:00Z' }).triggerAt).toBe('2026-12-01T09:00:00Z')
    expect(() => alertSnoozeRequestSchema.parse({ triggerAt: '2026-12-01' })).toThrow()
  })

  it('validates tradeImportRequestSchema', () => {
    const parsed = tradeImportRequestSchema.parse({
      trades: [
        {
          symbol: 'aapl',
          type: 'BUY',
          quantity: '10.0000',
          price: '182.40',
          date: '2026-10-05',
          tradeDate: '2026-10-05T14:30:00Z',
        },
      ],
    })
    expect(parsed.trades[0]?.symbol).toBe('AAPL')
    expect(parsed.trades[0]?.quantity).toBe('10')
  })
})
