import type { AiReportDetail, AiReportMetric, AiReportStatus } from '@diary/contracts/ai-reports'
import { aiMetricText, type AiCopy } from '../../ai-copy'
import type { Locale } from '../../locale-copy'
import { sourceWebHref } from './period-math'
import type { AiReportPreview, AiReportSource, EvidenceLevel } from './types'

export function statusLabel(c: AiCopy, status: AiReportStatus) {
  return c[
    `status${status[0]!.toUpperCase()}${status.slice(1)}` as
      | 'statusQueued'
      | 'statusRunning'
      | 'statusSucceeded'
      | 'statusFailed'
      | 'statusCancelled'
  ]
}

export function evidenceLabels(c: AiCopy): { recorded: string; interpretation: string; insufficient: string } {
  return {
    recorded: c.evidenceRecorded,
    interpretation: c.evidenceInterpretation,
    insufficient: c.evidenceInsufficient,
  }
}

export function evidenceBadgeClass(level: EvidenceLevel) {
  return level === 'interpretation' ? 'badge badge-info' : level === 'insufficient' ? 'badge badge-warn' : 'badge'
}

export function sourceTypeLabel(c: AiCopy, source: AiReportSource) {
  return source.sourceType === 'diary'
    ? c.sourceDiary
    : source.sourceType === 'transaction'
      ? c.sourceTransaction
      : source.sourceType === 'discipline'
        ? c.sourceDiscipline
        : c.sourceHolding
}

export function SourceChip({
  alias,
  source,
  copy,
}: {
  alias: string
  source: AiReportSource | undefined
  copy: AiCopy
}) {
  const href = source ? sourceWebHref(source) : null
  const text = source ? `${alias} · ${sourceTypeLabel(copy, source)}` : alias
  return href ? (
    <a key={alias} className="ai-source-chip" href={href}>
      {text}
    </a>
  ) : (
    <span key={alias} className="ai-source-chip">
      {text}
    </span>
  )
}

export function MetricRefChip({ metricRef, locale }: { metricRef: string; locale: Locale }) {
  return (
    <a key={metricRef} className="ai-metric-ref" href={`#ai-metric-report-${metricRef}`}>
      {aiMetricText('labels', metricRef, locale)}
    </a>
  )
}

// Preview and report metrics render side by side; scoping keeps their DOM ids distinct
// so analysis refs always anchor into the report's own metric list.
export function MetricRow({
  scope,
  metric,
  locale,
  copy,
}: {
  scope: 'preview' | 'report'
  metric: AiReportMetric
  locale: Locale
  copy: AiCopy
}) {
  return (
    <div key={metric.id} id={`ai-metric-${scope}-${metric.id}`} className="ai-metric" title={metric.definition}>
      <dt>{aiMetricText('labels', metric.label, locale)}</dt>
      <dd>
        {metric.availability === 'unavailable' || metric.value === null ? (
          <span className="muted">{copy.metricUnavailable}</span>
        ) : (
          <span className="ai-metric-value">
            {metric.value}
            {metric.unit ? <small> {aiMetricText('units', metric.unit, locale)}</small> : null}
          </span>
        )}
      </dd>
    </div>
  )
}

export function CoverageList({
  coverage,
  locale,
  copy,
}: {
  coverage: AiReportPreview['coverage'] | AiReportDetail['coverage']
  locale: Locale
  copy: AiCopy
}) {
  return (
    <>
      <dl className="ai-coverage-list">
        <div>
          <dt>{copy.coverageDiaries}</dt>
          <dd className="num">{coverage.diaries.count}</dd>
        </div>
        <div>
          <dt>{copy.coverageTransactions}</dt>
          <dd className="num">{coverage.transactions.count}</dd>
        </div>
        <div>
          <dt>{copy.coverageHoldings}</dt>
          <dd className="num">{coverage.holdings.count}</dd>
        </div>
        <div>
          <dt>{copy.coverageDisciplines}</dt>
          <dd className="num">{coverage.disciplines.count}</dd>
        </div>
      </dl>
      {coverage.notes.length > 0 && (
        <ul className="ai-notes">
          {coverage.notes.map((note, index) => (
            <li key={index}>{aiMetricText('notes', note, locale)}</li>
          ))}
        </ul>
      )}
    </>
  )
}
