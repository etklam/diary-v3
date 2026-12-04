import { describe, expect, it } from 'vitest'
import { mapTradeCsvRows } from '../../packages/domain/src/trade-csv'

const mapping = {
  symbol: 0,
  type: 1,
  quantity: 2,
  price: 3,
  date: 4,
  strategy: null,
  emotion: null,
  notes: null,
} as const

describe('trade CSV date-only import', () => {
  it('marks a calendar-day cell so the API can materialize it in the account timezone', () => {
    const { rows, errors } = mapTradeCsvRows(
      [
        ['Symbol', 'Type', 'Quantity', 'Price', 'Date'],
        ['AAPL', 'BUY', '10', '100', '2024-01-02'],
        ['MSFT', 'BUY', '5', '200', '2024/01/03'],
      ],
      mapping,
      { hasHeader: true },
    )
    expect(errors).toEqual([])
    expect(rows.map(row => ({ date: row.date, dateOnly: row.dateOnly }))).toEqual([
      { date: '2024-01-02', dateOnly: true },
      { date: '2024-01-03', dateOnly: true },
    ])
  })

  it('leaves an explicit instant as-is', () => {
    const { rows } = mapTradeCsvRows(
      [
        ['Symbol', 'Type', 'Quantity', 'Price', 'Date'],
        ['AAPL', 'BUY', '10', '100', '2024-01-02T15:30:00.000Z'],
      ],
      mapping,
      { hasHeader: true },
    )
    expect(rows[0]?.dateOnly).toBeUndefined()
    expect(rows[0]?.tradeDate).toBe('2024-01-02T15:30:00.000Z')
  })
})
