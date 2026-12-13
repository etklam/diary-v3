import type { MarketStateHistoryItem } from '@diary/contracts/market-state'
import { FailureNotice, type Failure } from '../../api-error'
import type { Locale } from '../../locale-copy'
import { historyStateLabel, type RotationCopy } from './copy'
import { coverage, date, number } from './format'

type MarketStateHistoryProps = {
  copy: RotationCopy
  locale: Locale
  t: (key: 'loading' | 'retry') => string
  history: MarketStateHistoryItem[]
  historyLoading: boolean
  historyError: Failure | null
  historyDays: number
  onHistoryDaysChange: (days: number) => void
  onRetry: () => void
}

/** The market-state history table and its window selector. */
export function MarketStateHistory({
  copy: c,
  locale,
  t,
  history,
  historyLoading,
  historyError,
  historyDays,
  onHistoryDaysChange,
  onRetry,
}: MarketStateHistoryProps) {
  const historyAsOfDate = history[0]?.date ?? null
  const historyStatus = historyLoading
    ? t('loading')
    : historyAsOfDate
      ? date(locale, historyAsOfDate)
      : historyError
        ? c.unavailable
        : c.noHistory
  return (
    <section className="rotation-history" aria-labelledby="rotation-history-title">
      <div className="rotation-section-heading">
        <div>
          <h2 id="rotation-history-title">{c.history}</h2>
          <p className="muted" role={historyLoading ? 'status' : undefined}>
            {historyStatus}
          </p>
        </div>
        <label>
          {c.historyDays}
          <select value={historyDays} onChange={event => onHistoryDaysChange(Number(event.target.value))}>
            <option value={30}>{c.days30}</option>
            <option value={90}>{c.days90}</option>
            <option value={120}>{c.days120}</option>
          </select>
        </label>
      </div>
      {historyError ? (
        <>
          <FailureNotice failure={historyError} />
          <button onClick={() => onRetry}>{t('retry')}</button>
        </>
      ) : historyLoading ? null : history.length ? (
        <div className="rotation-history-scroll">
          <table data-testid="market-state-history">
            <caption className="sr-only">{c.history}</caption>
            <thead>
              <tr>
                <th scope="col">{c.asOf}</th>
                <th scope="col">{c.marketState}</th>
                <th scope="col">{c.up4}</th>
                <th scope="col">{c.down4}</th>
                <th scope="col">{c.ratio10d}</th>
                <th scope="col">{c.above40d}</th>
              </tr>
            </thead>
            <tbody>
              {history.map(row => (
                <tr key={row.date}>
                  <th scope="row">
                    <time dateTime={row.date}>{date(locale, row.date)}</time>
                  </th>
                  <td>{historyStateLabel(row, locale)}</td>
                  <td>{coverage(locale, row.up4Pct)}</td>
                  <td>{coverage(locale, row.down4Pct)}</td>
                  <td>{number(locale, row.ratio10d)}</td>
                  <td>{coverage(locale, row.above40dPct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  )
}
