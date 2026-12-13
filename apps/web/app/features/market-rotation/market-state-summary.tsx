import type { MarketRotationMonitorResponse } from '@diary/contracts/rotation-monitor'
import type { MarketStateSnapshot } from '@diary/contracts/market-state'
import { FailureNotice, type Failure } from '../../api-error'
import { marketClass } from '../../market-display'
import type { Locale } from '../../locale-copy'
import { breadthConditionLabels, breadthConfirmationLabels, stateLabel, type RotationCopy } from './copy'
import { coverage, date, number, percent, signed } from './format'

type MarketStateSummaryProps = {
  copy: RotationCopy
  locale: Locale
  t: (key: 'loading' | 'retry') => string
  data: MarketRotationMonitorResponse
  state: MarketStateSnapshot | null
  stateLoading: boolean
  stateError: Failure | null
  summaryText: string
  onRetry: () => void
}

/** Snapshot metadata, breadth/state summary and the leading/weakening groups. */
export function MarketStateSummary({
  copy: c,
  locale,
  t,
  data,
  state,
  stateLoading,
  stateError,
  summaryText,
  onRetry,
}: MarketStateSummaryProps) {
  const ratio = (metric: { count: number; total: number; ratio: number | null }) =>
    `${metric.count}/${metric.total} · ${percent(locale, metric.ratio)}`
  return (
    <>
      <section className="rotation-meta" aria-label={c.asOf}>
        <p>
          <span>{c.asOf}</span> <time dateTime={data.asOfDate}>{date(locale, data.asOfDate)}</time>
        </p>
        <p>
          <span>{c.marketStateAsOf}</span>{' '}
          <time dateTime={data.marketStateAsOfDate ?? undefined}>{date(locale, data.marketStateAsOfDate)}</time>
        </p>
        <p>
          <span>{c.summaryAsOf}</span>{' '}
          <time dateTime={data.summaryAsOfDate ?? undefined}>{date(locale, data.summaryAsOfDate)}</time>
        </p>
        <p>
          <span>{c.comparison}</span>{' '}
          {data.comparisonDate ? (
            <time dateTime={data.comparisonDate}>{date(locale, data.comparisonDate)}</time>
          ) : (
            c.noComparison
          )}
        </p>
        <p className={data.dataQuality.isQualified ? 'rotation-quality rotation-quality-good' : 'rotation-quality'}>
          {data.dataQuality.isQualified ? c.qualified : c.partial}
        </p>
      </section>
      <section className="rotation-summary" aria-labelledby="rotation-summary-title">
        <div className="rotation-section-heading">
          <div>
            <h2 id="rotation-summary-title">{c.currentSummary}</h2>
            <p className="rotation-summary-meta">
              {c.breadthCondition}: {breadthConditionLabels[locale][data.breadthCondition]} · {c.breadthConfirmation}:{' '}
              {breadthConfirmationLabels[locale][data.breadthConfirmation]}
            </p>
            <p className="rotation-summary-text">{summaryText}</p>
          </div>
        </div>
        <div className="rotation-state-note" aria-label={c.stateObservation}>
          {stateError ? (
            <>
              <FailureNotice failure={stateError} />
              <button onClick={() => onRetry}>{t('retry')}</button>
            </>
          ) : stateLoading ? (
            <span role="status">{t('loading')}</span>
          ) : (
            <>
              <span>
                {state?.isStale || state?.marketState === 'unknown' || data.marketState === 'unknown'
                  ? c.stateUnknown
                  : c.stateFresh}
              </span>
              {state && (
                <span>
                  {c.stateCoverageAsOf}: {date(locale, state.date)} · {c.coverage}:{' '}
                  {coverage(locale, state.coveragePct)}
                </span>
              )}
              {!state && <span>{c.coverage}: —</span>}
              {state?.isStale && <span>{c.stateStale}</span>}
            </>
          )}
        </div>
        {/* Four labelled figures are a ledger. Four bordered tiles side by side
            is the hero-metric template DESIGN.md names, and the same change
            [105] and [111] made elsewhere. */}
        <dl className="ledger rotation-cards">
          <div className="ledger-row rotation-row-text">
            <dt>{c.marketState}</dt>
            <dd>{stateLabel(data.marketState, locale)}</dd>
          </div>
          <div className="ledger-row">
            <dt>{c.above20d}</dt>
            <dd>{ratio(data.summary.above20d)}</dd>
          </div>
          <div className="ledger-row">
            <dt>{c.above50d}</dt>
            <dd>{ratio(data.summary.above50d)}</dd>
          </div>
          <div className="ledger-row">
            <dt>{c.averageRsi}</dt>
            <dd>{number(locale, data.summary.averageRsi)}</dd>
          </div>
        </dl>
      </section>
      <section className="rotation-leadership" aria-label={`${c.leaders} and ${c.weakening}`}>
        <article>
          <h2>{c.leaders}</h2>
          {data.topImproving.length ? (
            <ol>
              {data.topImproving.map(row => (
                <li key={row.symbol}>
                  <strong>{row.sectorName ?? row.name}</strong>
                  <span className={marketClass(row.rotationScoreDelta2W)}>
                    {row.symbol} · {signed(locale, row.rotationScoreDelta2W)} {c.change}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="muted">{c.noLeaders}</p>
          )}
        </article>
        <article>
          <h2>{c.weakening}</h2>
          {data.bottomWeakening.length ? (
            <ol>
              {data.bottomWeakening.map(row => (
                <li key={row.symbol}>
                  <strong>{row.sectorName ?? row.name}</strong>
                  <span className={marketClass(row.rotationScoreDelta2W)}>
                    {row.symbol} · {signed(locale, row.rotationScoreDelta2W)} {c.change}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="muted">{c.noWeakening}</p>
          )}
        </article>
      </section>
    </>
  )
}
