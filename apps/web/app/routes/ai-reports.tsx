import { useOutletContext } from 'react-router'
import type { ShellOutletContext } from '../root'
import { FailureNotice } from '../api-error'
import { aiCopy } from '../ai-copy'
import { useConfirm, useUi } from '../ui'
import './ai-reports.css'
import { ConsentPanel } from '../features/ai-reports/consent-panel'
import { DetailView } from '../features/ai-reports/detail-view'
import { GeneratePanel } from '../features/ai-reports/generate-panel'
import { HistoryList } from '../features/ai-reports/history-list'
import { useAiReportJob } from '../features/ai-reports/use-ai-report-job'

export default function AiReports() {
  const { locale, t } = useUi()
  const c = aiCopy[locale]
  const confirm = useConfirm()
  const { authenticated, viewer } = useOutletContext<ShellOutletContext>()
  const job = useAiReportJob({
    authenticated,
    viewerTimezone: viewer?.timezone,
    locale,
    t,
    confirm,
    copy: c,
  })
  const {
    pageFailure,
    notice,
    pending,
    capabilities,
    consent,
    periodType,
    preview,
    previewPending,
    previewFailure,
    retained,
    list,
    listFailure,
    selectedId,
    detail,
    detailPending,
    effectiveStart,
    starts,
    consentCurrent,
    consentAccepted,
    activeJob,
    activeJobId,
    accessDenied,
    gateLine,
    firstRun,
    showReport,
    retryPage,
    choosePeriodType,
    chooseStart,
    runPreview,
    acceptConsent,
    withdrawConsent,
    generate,
    regenerateSelected,
    cancelJob,
    deleteReport,
    loadMoreHistory,
    selectReport,
  } = job

  const dateFmt = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: showReport && detail ? detail.timezone : undefined,
  })

  // The outlet's session state gates everything: query nothing private until it confirms auth.
  if (authenticated !== true) {
    return (
      <section className="ai-page">
        <h1>{c.title}</h1>
        <div className="ai-gate" role="note">
          <p>{authenticated === false ? t('loginRequired') : t('loading')}</p>
        </div>
      </section>
    )
  }

  return (
    <section className="ai-page">
      <header className="ai-header">
        <h1>{c.title}</h1>
        <p className="lede">{c.lede}</p>
      </header>

      {/* Consent is named by its own card and again beside Generate, so a third
        statement at the top of the page says nothing the reader has not been told. */}
      {gateLine && capabilities?.reason !== 'AI_CONSENT_REQUIRED' && (
        <div className="ai-gate" role="note">
          <p>{gateLine}</p>
        </div>
      )}
      {!accessDenied && capabilities && capabilities.remainingQuota !== null && capabilities.monthlyQuota !== null && (
        <p className="ai-quota muted">
          {c.quotaLine
            .replace('{n}', String(capabilities.remainingQuota))
            .replace('{total}', String(capabilities.monthlyQuota))}
        </p>
      )}

      <FailureNotice failure={pageFailure} />
      {pageFailure && !retained && (
        <button type="button" className="secondary" onClick={retryPage}>
          {t('retry')}
        </button>
      )}
      {notice && (
        <p className="success" role="status">
          {notice}
        </p>
      )}
      {retained?.id && (
        <button
          type="button"
          className="secondary"
          data-testid="ai-retry-submission"
          disabled={pending !== null}
          onClick={() => void regenerateSelected()}
        >
          {c.retrySubmission}
        </button>
      )}

      {/* The state comes before the form it describes: a first-run reader should not
        have to scroll past the generate panel to be told to use it. */}
      {accessDenied && (
        <section className="empty-state ai-state" data-testid="ai-denied" aria-labelledby="ai-denied-title">
          <h2 id="ai-denied-title">{c.deniedTitle}</h2>
          <p>{c.deniedBody}</p>
          <p>{c.deniedNext}</p>
        </section>
      )}
      {firstRun && (
        <section className="empty-state ai-state" data-testid="ai-first-run" aria-labelledby="ai-first-run-title">
          <h2 id="ai-first-run-title">{c.firstRunTitle}</h2>
          <p>{c.firstRunBody}</p>
          <a className="button" href="#ai-generate">
            {c.firstRunAction}
          </a>
        </section>
      )}

      {!accessDenied && capabilities && (
        <GeneratePanel
          copy={c}
          locale={locale}
          capabilities={capabilities}
          pending={pending}
          retained={retained}
          consentCurrent={consentCurrent}
          gateLine={gateLine}
          activeJobId={activeJobId}
          periodType={periodType}
          starts={starts}
          effectiveStart={effectiveStart}
          preview={preview}
          previewPending={previewPending}
          previewFailure={previewFailure}
          onChoosePeriodType={choosePeriodType}
          onChooseStart={chooseStart}
          onRunPreview={() => void runPreview()}
          onGenerate={() => void generate()}
          consentPanel={
            <ConsentPanel
              copy={c}
              capabilities={capabilities}
              consent={consent}
              consentCurrent={consentCurrent}
              consentAccepted={consentAccepted}
              pending={pending}
              dateFmt={dateFmt}
              onAccept={() => void acceptConsent()}
              onWithdraw={() => void withdrawConsent()}
            />
          }
        />
      )}

      {activeJobId && (
        <div className="card ai-active" data-testid="ai-active" role="status">
          <p>
            <strong>{c.activeJobTitle}</strong>
          </p>
          <button
            type="button"
            className="secondary"
            data-testid="ai-cancel"
            disabled={pending !== null}
            onClick={() => void cancelJob()}
          >
            {c.cancelJob}
          </button>
        </div>
      )}

      {!accessDenied && !firstRun && (
        <div className="ai-workspace">
          <HistoryList
            copy={c}
            t={t}
            list={list}
            listFailure={listFailure}
            selectedId={selectedId}
            onSelect={selectReport}
            onLoadMore={() => void loadMoreHistory()}
          />
          <div className="ai-report-column">
            {/* This column is only reached by a granted account with a history, so the
            invitation to select or generate is now true wherever it renders. */}
            {!selectedId ? (
              <div className="empty-state">
                <p>{c.reportNone}</p>
              </div>
            ) : detailPending && !showReport ? (
              <p role="status">{c.reportLoading}</p>
            ) : (
              showReport &&
              detail && (
                <DetailView
                  copy={c}
                  locale={locale}
                  detail={detail}
                  activeJob={activeJob}
                  pending={pending}
                  consentCurrent={consentCurrent}
                  retained={retained}
                  dateFmt={dateFmt}
                  onRegenerate={() => void regenerateSelected()}
                  onCancel={() => void cancelJob()}
                  onDelete={() => void deleteReport()}
                />
              )
            )}
          </div>
        </div>
      )}
    </section>
  )
}
