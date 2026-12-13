import type { AiReportSummary } from '@diary/contracts/ai-reports'
import { FailureNotice, type Failure } from '../../api-error'
import type { AiCopy } from '../../ai-copy'
import { periodLabel } from './period-math'
import { statusLabel } from './report-format'

type HistoryListProps = {
  copy: AiCopy
  t: (key: 'loading') => string
  list: { items: AiReportSummary[]; nextCursor: string | null } | null
  listFailure: Failure | null
  selectedId: string | null
  onSelect: (id: string) => void
  onLoadMore: () => void
}

/** The report history rail: selections, terminal badges and cursor pagination. */
export function HistoryList({ copy: c, t, list, listFailure, selectedId, onSelect, onLoadMore }: HistoryListProps) {
  return (
    <nav className="ai-history" aria-labelledby="ai-history-title">
      <h2 id="ai-history-title">{c.historyTitle}</h2>
      <FailureNotice failure={listFailure} />
      {list === null && !listFailure ? (
        <p role="status">{t('loading')}</p>
      ) : (
        list !== null && (
          <>
            <ul className="ai-history-list" data-testid="ai-history">
              {list.items.map(item => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="ai-history-item"
                    data-testid="ai-history-item"
                    aria-current={item.id === selectedId || undefined}
                    onClick={() => onSelect(item.id)}
                  >
                    <span className="ai-history-period">
                      <time dateTime={item.period.periodStart}>{periodLabel(item.period)}</time>
                    </span>
                    <span className="ai-history-meta">
                      {item.period.periodType === 'weekly' ? c.weekly : c.monthly} ·{' '}
                      {c.revisionShort.replace('{n}', String(item.revision))}
                    </span>
                    <span
                      className={`badge${item.status === 'succeeded' ? '' : item.status === 'failed' || item.status === 'cancelled' ? ' badge-warn' : ' badge-info'}`}
                    >
                      {statusLabel(c, item.status)}
                    </span>
                    {item.sourceState !== 'current' && (
                      <span className="badge badge-warn">
                        {item.sourceState === 'changed' ? c.sourceChanged : c.sourceInvalidated}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
            {list.nextCursor && (
              <button type="button" className="secondary" onClick={onLoadMore}>
                {c.loadMore}
              </button>
            )}
          </>
        )
      )}
    </nav>
  )
}
