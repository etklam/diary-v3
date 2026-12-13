import type { MarketRotationMonitorResponse, MarketRotationMonitorRow } from '@diary/contracts/rotation-monitor'
import {
  rotationFilterKeys,
  type RotationFilterKey,
  type RotationSortField,
  type RotationSortOrder,
} from '@diary/domain/market-rotation/view'
import { marketClass } from '../../market-display'
import type { Locale } from '../../locale-copy'
import { filterLabels, maStatusLabels, rowLabel, type RotationCopy } from './copy'
import { date, integer, number, signed } from './format'
import { trendPlot, trendText } from './sparkline'

type RotationTableProps = {
  copy: RotationCopy
  locale: Locale
  data: MarketRotationMonitorResponse
  filteredRows: MarketRotationMonitorRow[]
  filter: RotationFilterKey
  sortField: RotationSortField
  sortOrder: RotationSortOrder
  copyStatus: string | null
  copyText: string
  onFilterChange: (filter: RotationFilterKey) => void
  onChangeSort: (field: RotationSortField) => void
  onExportCsv: () => void
  onCopyTable: () => void
  onExportPng: () => void
}

/** The ranked rotation table with its filter, sort and export controls. */
export function RotationTable({
  copy: c,
  locale,
  data,
  filteredRows,
  filter,
  sortField,
  sortOrder,
  copyStatus,
  copyText,
  onFilterChange,
  onChangeSort,
  onExportCsv,
  onCopyTable,
  onExportPng,
}: RotationTableProps) {
  return (
    <section className="rotation-table-section" aria-labelledby="rotation-ranking-title">
      <div className="rotation-table-toolbar">
        <label>
          {c.filter}
          <select
            aria-label={c.filter}
            value={filter}
            onChange={event => onFilterChange(event.target.value as RotationFilterKey)}
          >
            {rotationFilterKeys.map(value => (
              <option key={value} value={value}>
                {c[filterLabels[value]]}
              </option>
            ))}
          </select>
        </label>
        <span className="rotation-result-count">
          {filteredRows.length} {c.results}
        </span>
        {filter !== 'all' && (
          <button type="button" className="rotation-inline-action" onClick={() => onFilterChange('all')}>
            {c.filterClear}
          </button>
        )}
        <div className="rotation-export-actions">
          <button type="button" onClick={onExportCsv}>
            {c.exportCsv}
          </button>
          <button type="button" onClick={onCopyTable}>
            {c.copyTable}
          </button>
          <button type="button" onClick={onExportPng}>
            {c.exportPng}
          </button>
        </div>
      </div>
      {copyStatus && (
        <p className="rotation-export-status" role="status">
          {copyStatus}
        </p>
      )}
      {copyStatus === c.copyFailed && (
        <textarea
          className="rotation-copy-fallback"
          readOnly
          value={copyText}
          aria-label={c.copyTable}
          rows={Math.min(8, Math.max(2, filteredRows.length))}
        />
      )}
      <div className="rotation-comparison-note">
        <span>
          {c.comparisonWindow}:{' '}
          {data.comparisonDate
            ? `${date(locale, data.comparisonDate)} ${c.comparisonTo} ${date(locale, data.asOfDate)}`
            : c.comparisonUnavailable}
        </span>
      </div>
      <div className="rotation-table-scroll">
        <table data-testid="rotation-table">
          <caption className="sr-only">{c.ranking}</caption>
          <thead>
            <tr>
              {(
                [
                  ['symbol', c.symbol],
                  ['sectorName', c.name],
                  ['lastPrice', c.price],
                  ['rsi14', c.rsi],
                  ['rsiDelta2W', c.rsiDelta],
                  ['rotationRank', c.rank],
                  ['rankDelta2W', c.rankDelta],
                  ['twoWeekPerformancePct', c.performance],
                  ['percentFromHigh', c.fromHigh],
                ] as Array<[RotationSortField, string]>
              ).map(([field, label]) => (
                <th
                  key={field}
                  scope="col"
                  aria-sort={sortField === field ? (sortOrder === 'asc' ? 'ascending' : 'descending') : 'none'}
                >
                  <button type="button" className="rotation-sort-button" onClick={() => onChangeSort(field)}>
                    {label}
                    {sortField === field && <span aria-hidden="true"> {sortOrder === 'asc' ? '↑' : '↓'}</span>}
                  </button>
                </th>
              ))}
              <th scope="col">{c.trend}</th>
              <th scope="col">{c.maStatus}</th>
              <th scope="col">{c.signal}</th>
            </tr>
          </thead>
          <tbody>
            {filteredRows.map(row => {
              const lines = trendPlot(row)
              return (
                <tr key={row.symbol} data-testid="rotation-row">
                  <th scope="row">
                    <strong>{row.symbol}</strong>
                  </th>
                  <td>{row.sectorName ?? row.name}</td>
                  <td>{number(locale, row.lastPrice)}</td>
                  <td>{number(locale, row.rsi14)}</td>
                  <td className={marketClass(row.rsiDelta2W)}>{signed(locale, row.rsiDelta2W, 1)}</td>
                  <td>{integer(locale, row.rotationRank)}</td>
                  <td className={marketClass(row.rankDelta2W)}>{signed(locale, row.rankDelta2W, 0)}</td>
                  <td className={marketClass(row.twoWeekPerformancePct)}>
                    {signed(locale, row.twoWeekPerformancePct, 2)}
                  </td>
                  <td>
                    <div className="rotation-trend-cell">
                      <span className="sr-only">{trendText(locale, row, c.insufficient)}</span>
                      {lines.length ? (
                        <svg viewBox="0 0 96 28" role="img" aria-label={c.trendAria.replace('{symbol}', row.symbol)}>
                          <title>{trendText(locale, row, c.insufficient)}</title>
                          {lines.map((points, index) => (
                            <polyline
                              key={index}
                              points={points}
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          ))}
                        </svg>
                      ) : (
                        <span className="muted">{c.insufficient}</span>
                      )}
                    </div>
                  </td>
                  <td>{maStatusLabels[locale][row.maStatus]}</td>
                  <td>
                    <span className={`rotation-signal rotation-signal-${row.signalStatus}`}>
                      {rowLabel(row, c, locale)}
                    </span>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {filteredRows.length === 0 && <p className="muted">{filter === 'all' ? c.empty : c.noRows}</p>}
    </section>
  )
}
