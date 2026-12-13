import type { ReactNode } from 'react'
import { CopyMarkdownButton } from '../../copy-markdown-button'
import type { AiReportDetail } from '@diary/contracts/ai-reports'
import { FailureNotice } from '../../api-error'
import { aiFailureText, type AiCopy } from '../../ai-copy'
import { formatAiReportAsMarkdown } from '../../markdown-export'
import type { Locale } from '../../locale-copy'
import { periodLabel } from './period-math'
import {
  CoverageList,
  evidenceBadgeClass,
  evidenceLabels,
  MetricRefChip,
  MetricRow,
  SourceChip,
  statusLabel,
} from './report-format'
import type { AiAnalysisItemView, EvidenceLevel, RetainedSubmission } from './types'

type DetailViewProps = {
  copy: AiCopy
  locale: Locale
  detail: AiReportDetail
  activeJob: boolean
  pending: string | null
  consentCurrent: boolean
  retained: RetainedSubmission | null
  dateFmt: Intl.DateTimeFormat
  onRegenerate: () => void
  onCancel: () => void
  onDelete: () => void
}

/** The selected report: authoring actions, server metadata, metrics and analysis. */
export function DetailView({
  copy: c,
  locale,
  detail,
  activeJob,
  pending,
  consentCurrent,
  retained,
  dateFmt,
  onRegenerate,
  onCancel,
  onDelete,
}: DetailViewProps) {
  const fmt = (value: string | null) => (value ? <time dateTime={value}>{dateFmt.format(new Date(value))}</time> : '—')
  const sourceChip = (alias: string): ReactNode => (
    <SourceChip key={alias} alias={alias} source={detail.sources.find(entry => entry.alias === alias)} copy={c} />
  )
  const metricRef = (ref: string): ReactNode => <MetricRefChip key={ref} metricRef={ref} locale={locale} />
  const labels = evidenceLabels(c)

  return (
    <article className="ai-report" data-testid="ai-report">
      <div className="ai-report-actions">
        {(detail.analysis || detail.metrics.length > 0) && (
          <CopyMarkdownButton
            testId="ai-report-copy-markdown"
            markdown={formatAiReportAsMarkdown(detail, {
              title: `${periodLabel(detail.period)} · ${detail.period.periodType === 'weekly' ? c.weekly : c.monthly}`,
              period: c.period,
              generatedAt: c.metaGeneratedAt,
              model: c.metaModel,
              metrics: c.metricsTitle,
              summary: c.sectionSummary,
              decisionReview: c.sectionDecision,
              positionReview: c.sectionPosition,
              marketReflection: c.sectionMarket,
              disciplineChecks: c.sectionDiscipline,
              nextPeriodFocus: c.sectionNext,
              limitations: c.sectionLimitations,
              followUp: c.followUp,
            })}
          />
        )}
        {detail.status === 'succeeded' && (
          <button
            type="button"
            className="secondary button-compact"
            data-testid="ai-regenerate"
            disabled={pending !== null || !consentCurrent || (retained !== null && retained.id !== detail.id)}
            onClick={onRegenerate}
          >
            {c.regenerate}
          </button>
        )}
        {activeJob && (
          <button
            type="button"
            className="secondary button-compact"
            data-testid="ai-cancel-inline"
            disabled={pending !== null}
            onClick={onCancel}
          >
            {c.cancelJob}
          </button>
        )}
        <button
          type="button"
          className="secondary button-compact ai-delete"
          data-testid="ai-delete"
          disabled={pending !== null}
          onClick={onDelete}
        >
          {c.deleteReport}
        </button>
      </div>
      <header className="ai-report-header">
        <h2>
          {periodLabel(detail.period)} · {detail.period.periodType === 'weekly' ? c.weekly : c.monthly}{' '}
          <span className={`badge${detail.status === 'succeeded' ? '' : ' badge-warn'}`}>
            {statusLabel(c, detail.status)}
          </span>
          {detail.period.isPartialPeriod ? (
            <>
              {' '}
              <span className="badge badge-warn">{c.partialBadge}</span>
            </>
          ) : null}
        </h2>
        <dl className="ai-meta">
          <div>
            <dt>{c.metaGeneratedAt}</dt>
            <dd>{fmt(detail.generatedAt)}</dd>
          </div>
          <div>
            <dt>{c.metaSnapshot}</dt>
            <dd>{fmt(detail.snapshotCapturedAt)}</dd>
          </div>
          <div>
            <dt>{c.metaTimezone}</dt>
            <dd>{detail.timezone}</dd>
          </div>
          <div>
            <dt>{c.metaLocale}</dt>
            <dd>{detail.locale}</dd>
          </div>
          <div>
            <dt>{c.metaModel}</dt>
            <dd>{detail.model ?? '—'}</dd>
          </div>
          <div>
            <dt>{c.metaPromptVersion}</dt>
            <dd>{detail.promptVersion ?? '—'}</dd>
          </div>
          <div>
            <dt>{c.metaSchemaVersion}</dt>
            <dd>{detail.schemaVersion}</dd>
          </div>
          <div>
            <dt>{c.metaRevision}</dt>
            <dd>{c.revisionShort.replace('{n}', String(detail.revision))}</dd>
          </div>
        </dl>
        <p
          className={`ai-source-note${detail.sourceState === 'invalidated' ? ' ai-source-note-invalid' : ''}`}
          role="note"
        >
          {detail.sourceState === 'changed'
            ? c.sourceChanged
            : detail.sourceState === 'invalidated'
              ? c.sourceInvalidated
              : c.sourceCurrent}
        </p>
        {detail.errorCode && (
          <FailureNotice
            failure={{
              message: aiFailureText(detail.errorCode, locale) ?? detail.errorCode,
              code: detail.errorCode,
              fields: [],
            }}
          />
        )}
      </header>
      <section className="ai-server-data" aria-labelledby="ai-metrics-title">
        <h3 id="ai-metrics-title">{c.metricsTitle}</h3>
        <CoverageList coverage={detail.coverage} locale={locale} copy={c} />
        {detail.metrics.length > 0 && (
          <dl className="ai-metrics">
            {detail.metrics.map(metric => (
              <MetricRow key={metric.id} scope="report" metric={metric} locale={locale} copy={c} />
            ))}
          </dl>
        )}
      </section>
      {detail.analysis ? (
        <>
          <AnalysisSection
            id="ai-section-summary"
            title={c.sectionSummary}
            items={detail.analysis.summary}
            empty={c.analysisEmpty}
            sourceChip={sourceChip}
            metricRef={metricRef}
            labels={labels}
          />
          <AnalysisSection
            id="ai-section-decision"
            title={c.sectionDecision}
            items={detail.analysis.decisionReview}
            empty={c.analysisEmpty}
            sourceChip={sourceChip}
            metricRef={metricRef}
            labels={labels}
          />
          <AnalysisSection
            id="ai-section-position"
            title={c.sectionPosition}
            items={detail.analysis.positionReview}
            empty={c.analysisEmpty}
            sourceChip={sourceChip}
            metricRef={metricRef}
            labels={labels}
          />
          <section className="ai-analysis-section" aria-labelledby="ai-market-title">
            <h3 id="ai-market-title">{c.sectionMarket}</h3>
            <p className="muted ai-note">{c.sectionMarketNote}</p>
            <AnalysisItems
              items={detail.analysis.marketReflection}
              empty={c.analysisEmpty}
              sourceChip={sourceChip}
              metricRef={metricRef}
              labels={labels}
            />
          </section>
          <section className="ai-analysis-section" aria-labelledby="ai-discipline-title">
            <h3 id="ai-discipline-title">{c.sectionDiscipline}</h3>
            {detail.analysis.disciplineChecks.length === 0 ? (
              <p className="muted">{c.analysisEmpty}</p>
            ) : (
              <ul className="ai-discipline-list">
                {detail.analysis.disciplineChecks.map((check, index) => (
                  <li key={`${check.ruleSourceId}-${index}`}>
                    <div className="ai-discipline-head">
                      {sourceChip(check.ruleSourceId)}
                      <span
                        className={`badge${check.assessment === 'possible_deviation' ? ' badge-warn' : check.assessment === 'insufficient_evidence' ? ' badge-info' : ''}`}
                      >
                        {check.assessment === 'supported_by_records'
                          ? c.assessmentSupported
                          : check.assessment === 'possible_deviation'
                            ? c.assessmentDeviation
                            : c.assessmentInsufficient}
                      </span>
                    </div>
                    <p className="ai-analysis-text">{check.observation.text}</p>
                    <ItemRefs item={check.observation} sourceChip={sourceChip} metricRef={metricRef} labels={labels} />
                    {check.followUpQuestion && (
                      <p className="ai-followup">
                        <strong>{c.followUp}:</strong> {check.followUpQuestion}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="ai-analysis-section" aria-labelledby="ai-next-title">
            <h3 id="ai-next-title">{c.sectionNext}</h3>
            {detail.analysis.nextPeriodFocus.length === 0 ? (
              <p className="muted">{c.analysisEmpty}</p>
            ) : (
              <ol className="ai-focus-list">
                {detail.analysis.nextPeriodFocus.map((item, index) => (
                  <li key={index}>
                    <p className="ai-analysis-text">{item.text}</p>
                    <ItemRefs item={item} sourceChip={sourceChip} metricRef={metricRef} labels={labels} />
                  </li>
                ))}
              </ol>
            )}
          </section>
          <section className="ai-analysis-section" aria-labelledby="ai-limitations-title">
            <h3 id="ai-limitations-title">{c.sectionLimitations}</h3>
            {detail.analysis.limitations.length === 0 ? (
              <p className="muted">{c.analysisEmpty}</p>
            ) : (
              <ul className="ai-notes">
                {detail.analysis.limitations.map((line, index) => (
                  <li key={index}>{line}</li>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : detail.status === 'succeeded' ? (
        <p className="ai-note" role="note">
          {c.sourceInvalidated}
        </p>
      ) : null}
    </article>
  )
}

type ItemLabels = { recorded: string; interpretation: string; insufficient: string }

function ItemRefs({
  item,
  sourceChip,
  metricRef,
  labels,
}: {
  item: { evidenceLevel: EvidenceLevel; sourceIds: readonly string[]; metricRefs: readonly string[] }
  sourceChip: (alias: string) => ReactNode
  metricRef: (ref: string) => ReactNode
  labels: ItemLabels
}) {
  return (
    <p className="ai-item-refs">
      <span className={evidenceBadgeClass(item.evidenceLevel)}>{labels[item.evidenceLevel]}</span>
      {item.sourceIds.map(sourceChip)}
      {item.metricRefs.map(metricRef)}
    </p>
  )
}

function AnalysisItems({
  items,
  empty,
  sourceChip,
  metricRef,
  labels,
}: {
  items: readonly AiAnalysisItemView[]
  empty: string
  sourceChip: (alias: string) => ReactNode
  metricRef: (ref: string) => ReactNode
  labels: ItemLabels
}) {
  if (items.length === 0) return <p className="muted">{empty}</p>
  return (
    <ul className="ai-analysis-list">
      {items.map((item, index) => (
        <li key={index}>
          <p className="ai-analysis-text">{item.text}</p>
          <ItemRefs item={item} sourceChip={sourceChip} metricRef={metricRef} labels={labels} />
        </li>
      ))}
    </ul>
  )
}

function AnalysisSection({
  id,
  title,
  items,
  empty,
  sourceChip,
  metricRef,
  labels,
}: {
  id: string
  title: string
  items: readonly AiAnalysisItemView[]
  empty: string
  sourceChip: (alias: string) => ReactNode
  metricRef: (ref: string) => ReactNode
  labels: ItemLabels
}) {
  return (
    <section className="ai-analysis-section" aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      <AnalysisItems items={items} empty={empty} sourceChip={sourceChip} metricRef={metricRef} labels={labels} />
    </section>
  )
}
