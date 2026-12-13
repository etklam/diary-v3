import type { ReactNode } from 'react'
import type { AiCapabilities } from '@diary/contracts/ai-reports'
import { FailureNotice, type Failure } from '../../api-error'
import { aiFailureText, type AiCopy } from '../../ai-copy'
import type { Locale } from '../../locale-copy'
import { shiftDays } from './period-math'
import { CoverageList, MetricRow } from './report-format'
import type { AiReportPreview, PeriodType, RetainedSubmission } from './types'

type GeneratePanelProps = {
  copy: AiCopy
  locale: Locale
  capabilities: AiCapabilities
  pending: string | null
  retained: RetainedSubmission | null
  consentCurrent: boolean
  gateLine: string | null
  activeJobId: string | null
  periodType: PeriodType
  starts: string[]
  effectiveStart: string | null
  preview: AiReportPreview | null
  previewPending: boolean
  previewFailure: Failure | null
  consentPanel: ReactNode
  onChoosePeriodType: (type: PeriodType) => void
  onChooseStart: (start: string) => void
  onRunPreview: () => void
  onGenerate: () => void
}

/** Period scoping, preview, consent and the generate action. */
export function GeneratePanel({
  copy: c,
  locale,
  capabilities,
  pending,
  retained,
  consentCurrent,
  gateLine,
  activeJobId,
  periodType,
  starts,
  effectiveStart,
  preview,
  previewPending,
  previewFailure,
  consentPanel,
  onChoosePeriodType,
  onChooseStart,
  onRunPreview,
  onGenerate,
}: GeneratePanelProps) {
  return (
    <section className="card ai-generate" id="ai-generate" tabIndex={-1} aria-labelledby="ai-generate-title">
      <h2 id="ai-generate-title">{c.sectionGenerate}</h2>
      <fieldset className="ai-period" disabled={retained !== null || pending !== null}>
        <legend className="ai-sr">{c.period}</legend>
        <div className="ai-period-type" role="radiogroup" aria-label={c.period}>
          <label>
            <input
              type="radio"
              name="ai-period-type"
              checked={periodType === 'weekly'}
              onChange={() => onChoosePeriodType('weekly')}
            />{' '}
            {c.weekly}
          </label>
          <label>
            <input
              type="radio"
              name="ai-period-type"
              checked={periodType === 'monthly'}
              onChange={() => onChoosePeriodType('monthly')}
            />{' '}
            {c.monthly}
          </label>
        </div>
        <label className="ai-period-start">
          {c.period}
          <select
            data-testid="ai-period-select"
            value={effectiveStart ?? ''}
            onChange={event => onChooseStart(event.target.value)}
          >
            {starts.map(start => (
              <option key={start} value={start}>
                {periodType === 'weekly' ? `${start} – ${shiftDays(start, 6)}` : start.slice(0, 7)}
              </option>
            ))}
          </select>
        </label>
        <p className="muted ai-period-hint">{c.periodHint}</p>
      </fieldset>
      <div className="ai-preview-row">
        <button
          type="button"
          className="secondary"
          data-testid="ai-preview"
          disabled={!effectiveStart || previewPending || retained !== null || pending !== null}
          onClick={onRunPreview}
        >
          {previewPending ? c.previewPending : c.previewAction}
        </button>
        <p className="muted">{c.previewHint}</p>
      </div>
      <FailureNotice
        failure={previewFailure}
        messageOverride={
          previewFailure ? (aiFailureText(previewFailure.code, locale) ?? previewFailure.message) : undefined
        }
      />
      {preview && (
        <section className="ai-coverage" aria-label={c.coverageTitle}>
          <h3>
            {c.coverageTitle}
            {preview.period.isPartialPeriod ? (
              <>
                {' '}
                <span className="badge badge-warn">{c.partialBadge}</span>
              </>
            ) : null}
          </h3>
          {preview.period.isPartialPeriod && <p className="ai-note">{c.partialPeriod}</p>}
          <CoverageList coverage={preview.coverage} locale={locale} copy={c} />
          <h4>{c.metricsTitle}</h4>
          <dl className="ai-metrics">
            {preview.metrics.map(metric => (
              <MetricRow key={metric.id} scope="preview" metric={metric} locale={locale} copy={c} />
            ))}
          </dl>
        </section>
      )}
      {consentPanel}
      <div className="ai-generate-row">
        <button
          type="button"
          className="button"
          data-testid="ai-generate"
          disabled={
            pending !== null ||
            (retained !== null && retained.id !== null) ||
            (activeJobId !== null && retained?.id !== null) ||
            !consentCurrent ||
            (!capabilities.canGenerate && retained?.id !== null) ||
            ((!preview || preview.recipientRevision !== capabilities.recipientRevision) && retained?.id !== null)
          }
          title={
            !consentCurrent
              ? c.gateConsent
              : !preview && retained?.id !== null
                ? c.generateNeedPreview
                : !capabilities.canGenerate && retained?.id !== null
                  ? (gateLine ?? undefined)
                  : undefined
          }
          onClick={onGenerate}
        >
          {c.generate}
        </button>
        {!preview && retained?.id !== null && <p className="muted">{c.generateNeedPreview}</p>}
        {!consentCurrent && <p className="muted">{c.gateConsent}</p>}
        {/* A disabled Generate names its own precondition: quota exhaustion is a
            granted state, and must not read as a missing grant. */}
        {consentCurrent && !capabilities.canGenerate && gateLine && (
          <p className="muted" data-testid="ai-generate-blocked">
            {gateLine}
          </p>
        )}
      </div>
      <p className="muted ai-quota-note">{c.quotaChargeNote}</p>
      <p className="muted ai-language-note">{c.reportLanguageNote}</p>
    </section>
  )
}
