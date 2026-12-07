import { describe, expect, it } from 'vitest'
import type { AiAnalysisItem, AiReportDetail, AiReportMetric } from '@diary/contracts/ai-reports'
import type { LedgerTransactionResponse } from '@diary/contracts/ledger'
import {
  formatAiReportAsMarkdown,
  formatDiaryAsMarkdown,
  type AiReportMarkdownLabels,
  type DiaryMarkdownInput,
  type DiaryMarkdownLabels,
} from '../../apps/web/app/markdown-export'

const diaryLabels: DiaryMarkdownLabels = {
  date: 'Date',
  tags: 'Tags',
  symbols: 'Symbols',
  original: 'Original Judgment',
  thesis: 'Thesis',
  risk: 'Risk',
  execution: 'Execution',
  transactions: 'Transactions',
  type: 'Type',
  quantity: 'Quantity',
  price: 'Price',
  tradeDate: 'Trade date',
}

const transaction: LedgerTransactionResponse = {
  id: '11',
  symbol: 'NVDA',
  type: 'BUY',
  quantity: '2',
  price: '100.5',
  tradeDate: '2026-04-01T00:00:00Z',
}

const diary: DiaryMarkdownInput = {
  title: 'NVDA review',
  date: '2026-04-01',
  content: '## Thesis\n\nDemand stayed ahead of supply.',
  tags: ['macro', 'NVDA'],
  stockSymbols: ['NVDA', 'AMD'],
  thesis: 'Demand persists through the next quarter.',
  risk: 'Valuation leaves no room for a miss.',
  execution: 'Bought at 100.5 with a half position.',
  transactions: [transaction],
  // The production caller formats the instant in the device timezone; this
  // fixture pins the output so the date itself stays deterministic here.
  tradeDateFormatter: instant => instant.slice(0, 10),
}

describe('formatDiaryAsMarkdown', () => {
  it('writes the header, metadata, content, original judgment and transactions', () => {
    const markdown = formatDiaryAsMarkdown(diary, diaryLabels)
    expect(markdown.startsWith('# NVDA review')).toBe(true)
    expect(markdown).toContain('- Date: 2026-04-01')
    expect(markdown).toContain('- Tags: macro, NVDA')
    expect(markdown).toContain('- Symbols: NVDA, AMD')
    expect(markdown).toContain('## Thesis\n\nDemand stayed ahead of supply.')
    expect(markdown).toContain('## Original Judgment')
    expect(markdown).toContain('### Thesis\n\nDemand persists through the next quarter.')
    expect(markdown).toContain('### Risk\n\nValuation leaves no room for a miss.')
    expect(markdown).toContain('### Execution\n\nBought at 100.5 with a half position.')
    expect(markdown).toContain('## Transactions')
    expect(markdown).toContain('| Symbols | Type | Quantity | Price | Trade date |')
    expect(markdown).toContain('| --- | --- | --- | --- | --- |')
    expect(markdown).toContain('| NVDA | BUY | 2 | 100.5 | 2026-04-01 |')
  })

  it('formats transaction instants through the device-time formatter', () => {
    const markdown = formatDiaryAsMarkdown(
      { ...diary, tradeDateFormatter: instant => `${instant} @ device` },
      diaryLabels,
    )
    expect(markdown).toContain('| NVDA | BUY | 2 | 100.5 | 2026-04-01T00:00:00Z @ device |')
  })

  it('omits optional sections and blank original values', () => {
    const markdown = formatDiaryAsMarkdown(
      {
        title: 'Bare entry',
        date: '2026-04-02',
        content: null,
        tags: [],
        thesis: null,
        risk: '   ',
        execution: null,
      },
      diaryLabels,
    )
    expect(markdown).toBe('# Bare entry\n\n- Date: 2026-04-02')
  })
})

const reportLabels: AiReportMarkdownLabels = {
  title: 'AI Report',
  period: 'Period',
  generatedAt: 'Generated',
  model: 'Model',
  metrics: 'Metrics',
  summary: 'Summary',
  decisionReview: 'Decision review',
  positionReview: 'Position review',
  marketReflection: 'Market reflection',
  disciplineChecks: 'Discipline checks',
  nextPeriodFocus: 'Next period focus',
  limitations: 'Limitations',
  followUp: 'Follow-up',
}

const item = (overrides: Partial<AiAnalysisItem> = {}): AiAnalysisItem => ({
  text: 'Synthetic observation.',
  sourceIds: ['D1'],
  metricRefs: ['win_rate'],
  evidenceLevel: 'recorded',
  ...overrides,
})

const metric = (overrides: Partial<AiReportMetric> = {}): AiReportMetric => ({
  id: 'win_rate',
  label: 'Win rate',
  value: 42,
  unit: '%',
  availability: 'available',
  definition: 'Closed trades that finished above zero.',
  sourceIds: ['T1'],
  ...overrides,
})

function report(overrides: Partial<AiReportDetail> = {}): AiReportDetail {
  return {
    id: '7',
    period: {
      periodType: 'weekly',
      periodStart: '2026-03-30',
      periodEndExclusive: '2026-04-06',
      isPartialPeriod: false,
    },
    timezone: 'Asia/Taipei',
    locale: 'en',
    status: 'succeeded',
    sourceState: 'current',
    coverage: {
      diaries: { count: 1, available: true },
      transactions: { count: 1, available: true },
      holdings: { count: 0, available: true },
      disciplines: { count: 0, available: true },
      notes: [],
    },
    metrics: [metric(), metric({ id: 'average_return', label: 'Average return', value: null, unit: null })],
    revision: 1,
    createdAt: '2026-04-07T00:00:00Z',
    snapshotCapturedAt: '2026-04-07T00:00:00Z',
    startedAt: '2026-04-07T00:01:00Z',
    finishedAt: '2026-04-07T00:02:00Z',
    generatedAt: '2026-04-07T00:02:00Z',
    model: 'synthetic-model',
    providerConfigVersion: 1,
    promptVersion: 1,
    schemaVersion: 'ai-analysis-v1',
    errorCode: null,
    analysis: {
      summary: [item({ text: 'Summary text.' })],
      decisionReview: [
        item({ text: 'Decision text.', sourceIds: [], metricRefs: [], evidenceLevel: 'interpretation' }),
      ],
      positionReview: [],
      marketReflection: [item({ text: 'Market text.' })],
      disciplineChecks: [
        {
          ruleSourceId: 'R1',
          assessment: 'supported_by_records',
          observation: item({ text: 'Followed the plan.' }),
          followUpQuestion: 'What would change the plan?',
        },
      ],
      nextPeriodFocus: [item({ text: 'Watch supply.' })],
      limitations: ['Only synthetic records were reviewed.'],
    },
    sources: [],
    regeneratedFromReportId: null,
    ...overrides,
  }
}

describe('formatAiReportAsMarkdown', () => {
  it('writes the period header, metrics and every analysis section', () => {
    const markdown = formatAiReportAsMarkdown(report(), reportLabels)
    expect(markdown.startsWith('# AI Report')).toBe(true)
    expect(markdown).toContain('- Period: 2026-03-30 -> 2026-04-06 (weekly)')
    expect(markdown).toContain('- Generated: 2026-04-07T00:02:00Z')
    expect(markdown).toContain('- Model: synthetic-model')

    expect(markdown).toContain('## Metrics')
    expect(markdown).toContain('- Win rate: 42 %')
    // A missing metric is an unavailable value, never a zero.
    expect(markdown).toContain('- Average return: —')

    expect(markdown).toContain('## Summary\n- Summary text. [D1, win_rate]')
    expect(markdown).toContain('## Decision review\n- Decision text.')
    expect(markdown).toContain('## Market reflection\n- Market text. [D1, win_rate]')
    expect(markdown).toContain('## Discipline checks')
    expect(markdown).toContain('- [R1 · supported_by_records] Followed the plan.')
    expect(markdown).toContain('  - Follow-up: What would change the plan?')
    expect(markdown).toContain('## Next period focus\n- Watch supply. [D1, win_rate]')
    expect(markdown).toContain('## Limitations\n- Only synthetic records were reviewed.')
    // An empty section is omitted rather than left as a bare heading.
    expect(markdown).not.toContain('## Position review')
  })

  it('omits generated and model metadata when the report has none', () => {
    const markdown = formatAiReportAsMarkdown(report({ generatedAt: null, model: null }), reportLabels)
    expect(markdown).not.toContain('- Generated:')
    expect(markdown).not.toContain('- Model:')
  })
})
