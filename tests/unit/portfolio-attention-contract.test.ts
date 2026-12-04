import { describe, expect, it } from 'vitest'
import { portfolioAttentionItemSchema } from '../../packages/contracts/src/portfolio-attention'

const asOf = '2026-01-02T00:00:00.000Z'

describe('portfolio attention response symbols', () => {
  it('accepts the wider vocabulary the ledger and diary already persist', () => {
    for (const symbol of ['BRK-B', 'ABC DEF', '0700.HK']) {
      const parsed = portfolioAttentionItemSchema.safeParse({
        id: `stock:${symbol}:missing_thesis`,
        reason: 'missing_thesis',
        targetKind: 'stock',
        targetId: symbol,
        symbol,
        priority: 10,
        action: 'Record a thesis.',
        evidence: {},
        asOf,
      })
      expect(parsed.success, symbol).toBe(true)
    }
  })

  it('still bounds the display value', () => {
    expect(
      portfolioAttentionItemSchema.safeParse({
        id: 'stock:LONG:missing_thesis',
        reason: 'missing_thesis',
        targetKind: 'stock',
        targetId: 'A'.repeat(33),
        symbol: 'A'.repeat(33),
        priority: 10,
        action: 'Record a thesis.',
        evidence: {},
        asOf,
      }).success,
    ).toBe(false)
  })
})
