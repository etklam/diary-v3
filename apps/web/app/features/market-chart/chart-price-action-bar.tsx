import { Link } from 'react-router'
import { formatAmount } from '../../market-display'
import type { Locale } from '../../locale-copy'
import type { ChartCopy } from './copy'

type ChartPriceActionBarProps = {
  copy: ChartCopy
  locale: Locale
  symbol: string
  clickedPrice: number
  clickedAlertType: 'PRICE_ABOVE' | 'PRICE_BELOW'
  clickedPriceRaw: string
  onDismiss: () => void
}

/** Offers alert/trade-plan creation for the price the reader clicked. */
export function ChartPriceActionBar({
  copy,
  locale,
  symbol,
  clickedPrice,
  clickedAlertType,
  clickedPriceRaw,
  onDismiss,
}: ChartPriceActionBarProps) {
  return (
    <div className="market-chart-action-bar" data-testid="market-chart-price-action" role="status">
      <span>
        {copy.clickedPriceLabel}:{' '}
        <span className="market-chart-action-price">{formatAmount(locale, clickedPrice)}</span>
      </span>
      <div className="market-chart-group">
        <Link
          className="button secondary button-compact"
          to={`/stocks/alerts?symbol=${encodeURIComponent(symbol)}&type=${clickedAlertType}&threshold=${encodeURIComponent(clickedPriceRaw)}`}
        >
          {copy.addAlertAction}
        </Link>
        <Link
          className="button secondary button-compact"
          to={`/trade-plans/new?symbol=${encodeURIComponent(symbol)}&entryPrice=${encodeURIComponent(clickedPriceRaw)}`}
        >
          {copy.newPlanAction}
        </Link>
        <button type="button" className="quiet-button button-compact" onClick={onDismiss}>
          {copy.dismiss}
        </button>
      </div>
    </div>
  )
}
