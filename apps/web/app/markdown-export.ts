import type { AiAnalysisItem, AiReportDetail } from '@diary/contracts/ai-reports'
import type { LedgerTransactionResponse } from '@diary/contracts/ledger'

export type DiaryMarkdownInput = {
  title: string
  date: string
  content: string | null
  tags: readonly string[]
  stockSymbols?: readonly string[]
  thesis: string | null
  risk: string | null
  execution: string | null
  transactions?: readonly LedgerTransactionResponse[]
  /** Renders a transaction instant for the column labelled as device time. */
  tradeDateFormatter?: (instant: string) => string
}

export type DiaryMarkdownLabels = {
  date: string
  tags: string
  symbols: string
  original: string
  thesis: string
  risk: string
  execution: string
  transactions: string
  type: string
  quantity: string
  price: string
  tradeDate: string
}

/** Fallback for callers without an explicit zone: the device's own date and time. */
function formatDeviceInstant(instant: string): string {
  const date = new Date(instant)
  if (Number.isNaN(date.getTime())) return instant
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

export function formatDiaryAsMarkdown(diary: DiaryMarkdownInput, labels: DiaryMarkdownLabels): string {
  const formatTradeDate = diary.tradeDateFormatter ?? formatDeviceInstant
  const lines: string[] = [`# ${diary.title}`, '', `- ${labels.date}: ${diary.date}`]
  if (diary.tags.length > 0) lines.push(`- ${labels.tags}: ${diary.tags.join(', ')}`)
  if (diary.stockSymbols && diary.stockSymbols.length > 0) {
    lines.push(`- ${labels.symbols}: ${diary.stockSymbols.join(', ')}`)
  }

  const body = diary.content?.trim() ?? ''
  if (body) lines.push('', body)

  const originalEntries: Array<[string, string | null]> = [
    [labels.thesis, diary.thesis],
    [labels.risk, diary.risk],
    [labels.execution, diary.execution],
  ]
  const hasOriginal = originalEntries.some(([, value]) => Boolean(value?.trim()))
  if (hasOriginal) {
    lines.push('', `## ${labels.original}`)
    for (const [heading, value] of originalEntries) {
      if (value?.trim()) lines.push('', `### ${heading}`, '', value.trim())
    }
  }

  if (diary.transactions && diary.transactions.length > 0) {
    lines.push(
      '',
      `## ${labels.transactions}`,
      '',
      `| ${labels.symbols} | ${labels.type} | ${labels.quantity} | ${labels.price} | ${labels.tradeDate} |`,
      '| --- | --- | --- | --- | --- |',
    )
    for (const tx of diary.transactions) {
      lines.push(`| ${tx.symbol} | ${tx.type} | ${tx.quantity} | ${tx.price} | ${formatTradeDate(tx.tradeDate)} |`)
    }
  }

  return lines.join('\n')
}

export type AiReportMarkdownLabels = {
  title: string
  period: string
  generatedAt: string
  model: string
  metrics: string
  summary: string
  decisionReview: string
  positionReview: string
  marketReflection: string
  disciplineChecks: string
  nextPeriodFocus: string
  limitations: string
  followUp: string
}

function appendAnalysisItems(lines: string[], heading: string, items: readonly AiAnalysisItem[]) {
  if (items.length === 0) return
  lines.push('', `## ${heading}`)
  for (const item of items) {
    const refs = [...item.sourceIds, ...item.metricRefs].join(', ')
    lines.push(`- ${item.text}${refs ? ` [${refs}]` : ''}`)
  }
}

export function formatAiReportAsMarkdown(detail: AiReportDetail, labels: AiReportMarkdownLabels): string {
  const periodRange = `${detail.period.periodStart} -> ${detail.period.periodEndExclusive}`
  const lines: string[] = [
    `# ${labels.title}`,
    '',
    `- ${labels.period}: ${periodRange} (${detail.period.periodType})`,
    ...(detail.generatedAt ? [`- ${labels.generatedAt}: ${detail.generatedAt}`] : []),
    ...(detail.model ? [`- ${labels.model}: ${detail.model}`] : []),
  ]

  if (detail.metrics.length > 0) {
    lines.push('', `## ${labels.metrics}`)
    for (const metric of detail.metrics) {
      const valueText = metric.value === null ? '—' : `${metric.value}${metric.unit ? ` ${metric.unit}` : ''}`
      lines.push(`- ${metric.label}: ${valueText}`)
    }
  }

  if (detail.analysis) {
    appendAnalysisItems(lines, labels.summary, detail.analysis.summary)
    appendAnalysisItems(lines, labels.decisionReview, detail.analysis.decisionReview)
    appendAnalysisItems(lines, labels.positionReview, detail.analysis.positionReview)
    appendAnalysisItems(lines, labels.marketReflection, detail.analysis.marketReflection)
    if (detail.analysis.disciplineChecks.length > 0) {
      lines.push('', `## ${labels.disciplineChecks}`)
      for (const check of detail.analysis.disciplineChecks) {
        lines.push(`- [${check.ruleSourceId} · ${check.assessment}] ${check.observation.text}`)
        if (check.followUpQuestion) lines.push(`  - ${labels.followUp}: ${check.followUpQuestion}`)
      }
    }
    appendAnalysisItems(lines, labels.nextPeriodFocus, detail.analysis.nextPeriodFocus)
    if (detail.analysis.limitations.length > 0) {
      lines.push('', `## ${labels.limitations}`)
      for (const item of detail.analysis.limitations) lines.push(`- ${item}`)
    }
  }

  return lines.join('\n')
}
