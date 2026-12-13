import { Link } from 'react-router'
import { formatAmount, formatDay, formatQuantity } from '../../market-display'
import type { Locale } from '../../locale-copy'
import type { ChartCopy } from './copy'
import type { AlignedDecisions } from './types'

type ChartDecisionStripProps = {
  copy: ChartCopy
  locale: Locale
  decisionTime: number | null
  decisions: AlignedDecisions
}

/** Trades and diaries aligned to the selected bar. */
export function ChartDecisionStrip({ copy, locale, decisionTime, decisions }: ChartDecisionStripProps) {
  return (
    <div className="market-chart-decision-strip" data-testid="market-chart-decision-strip">
      <strong>
        {copy.decisionOnBar} ({decisionTime !== null ? formatDay(new Date(decisionTime * 1000).toISOString()) : '—'})
      </strong>
      <ul>
        {decisions.trades.map(trade => (
          <li key={`trade-${trade.id}`}>
            <span>{trade.type === 'BUY' ? copy.tradeBuy : copy.tradeSell}</span>{' '}
            <span className="market-chart-decision-figure">
              {formatQuantity(locale, trade.quantity)} × {formatAmount(locale, trade.price)}
            </span>
            {trade.diaryId && (
              <>
                {' · '}
                <Link to={`/diaries/${trade.diaryId}`}>{copy.readDiary}</Link>
              </>
            )}
          </li>
        ))}
        {decisions.diaries.map(diary => (
          <li key={`diary-${diary.id}`}>
            <Link to={`/diaries/${diary.id}`}>{diary.title}</Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
