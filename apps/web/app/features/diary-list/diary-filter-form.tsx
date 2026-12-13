import type { FormEvent } from 'react'
import { Disclosure, DisclosureSummary } from '../../ui'
import { invalidField, type Failure } from '../../api-error'
import type { DiaryListCopy } from '../../diary-list-copy'

type DiaryFilterFormProps = {
  c: DiaryListCopy
  params: URLSearchParams
  queryString: string
  recentTags: string[]
  error: Failure | null
  onApply: (event: FormEvent<HTMLFormElement>) => void
  onRemoveFilter: (key: 'search' | 'symbol' | 'tag' | 'dateFrom' | 'dateTo' | 'reviewStatus' | 'sortBy') => void
  onApplyPreset: (preset: '7d' | '30d' | 'quarter' | 'year') => void
  onReset: () => void
}

function readableFilterValue(c: DiaryListCopy, key: string, value: string) {
  return key === 'reviewStatus'
    ? ({ none: c.none, pending: c.pending, reviewed: c.reviewed }[value] ?? value)
    : key === 'sortBy'
      ? ({ 'date-asc': c.oldest, 'title-asc': c.titleAsc, 'title-desc': c.titleDesc }[value] ?? value)
      : value
}

/** Active-filter chips and the query form, including the advanced disclosures. */
export function DiaryFilterForm({
  c,
  params,
  queryString,
  recentTags,
  error,
  onApply,
  onRemoveFilter,
  onApplyPreset,
  onReset,
}: DiaryFilterFormProps) {
  const chipEntries = [
    ['search', params.get('search'), c.search],
    ['symbol', params.get('symbol'), c.symbol],
    ['tag', params.get('tag'), c.tag],
    ['reviewStatus', params.get('reviewStatus'), c.status],
    ['dateFrom', params.get('dateFrom'), c.from],
    ['dateTo', params.get('dateTo'), c.to],
    ['sortBy', params.get('sortBy') && params.get('sortBy') !== 'date-desc' ? params.get('sortBy') : null, c.sort],
  ] as const
  // Advanced controls open themselves whenever one of them holds an active
  // value, so an active filter is never hidden behind a collapsed section.
  const advancedActive =
    params.has('dateFrom') ||
    params.has('dateTo') ||
    ((params.get('sortBy') ?? '') !== '' && params.get('sortBy') !== 'date-desc') ||
    ((params.get('limit') ?? '') !== '' && params.get('limit') !== '20')
  const advancedCount =
    ['dateFrom', 'dateTo'].filter(key => params.has(key)).length +
    ((params.get('sortBy') ?? '') !== '' && params.get('sortBy') !== 'date-desc' ? 1 : 0) +
    ((params.get('limit') ?? '') !== '' && params.get('limit') !== '20' ? 1 : 0)
  return (
    <>
      <div className="diary-library-filter-chips" aria-label={c.activeFilters}>
        {chipEntries.map(([key, value, label]) =>
          value ? (
            <span className="diary-filter-chip" key={key}>
              <span>
                {label}: {readableFilterValue(c, key, value)}
              </span>
              <button type="button" aria-label={`${c.reset} ${label}`} onClick={() => onRemoveFilter(key)}>
                &times;
              </button>
            </span>
          ) : null,
        )}
      </div>
      <form key={queryString} className="diary-filters" onSubmit={onApply} aria-label={c.apply}>
        <label className="diary-search">
          {c.search}
          <input
            name="search"
            type="search"
            maxLength={500}
            defaultValue={params.get('search') ?? ''}
            aria-invalid={invalidField(error, 'search')}
          />
        </label>
        <label>
          {c.symbol}
          <input
            name="symbol"
            type="text"
            inputMode="text"
            autoComplete="off"
            maxLength={20}
            defaultValue={params.get('symbol') ?? ''}
            aria-invalid={invalidField(error, 'symbol')}
          />
        </label>
        <label>
          {c.tag}
          <input
            name="tag"
            type="text"
            list="diary-filter-tags"
            autoComplete="off"
            maxLength={100}
            defaultValue={params.get('tag') ?? ''}
            aria-invalid={invalidField(error, 'tag')}
          />
          <datalist id="diary-filter-tags">
            {recentTags.map(tag => (
              <option key={tag} value={tag} />
            ))}
          </datalist>
        </label>
        <label>
          {c.status}
          <select
            name="reviewStatus"
            defaultValue={params.get('reviewStatus') ?? ''}
            onChange={event => event.currentTarget.form?.requestSubmit()}
          >
            <option value="">{c.all}</option>
            <option value="none">{c.none}</option>
            <option value="pending">{c.pending}</option>
            <option value="reviewed">{c.reviewed}</option>
          </select>
        </label>
        <Disclosure className="diary-advanced" open={advancedActive || undefined} data-testid="diary-advanced">
          <DisclosureSummary>
            {c.moreFilters}
            {advancedCount > 0 && (
              <span className="diary-advanced-count">
                {advancedCount} {c.activeFilters}
              </span>
            )}
          </DisclosureSummary>
          <div className="diary-advanced-grid">
            <label>
              {c.from}
              <input
                name="dateFrom"
                type="date"
                defaultValue={params.get('dateFrom') ?? ''}
                aria-invalid={invalidField(error, 'dateFrom')}
              />
            </label>
            <label>
              {c.to}
              <input
                name="dateTo"
                type="date"
                defaultValue={params.get('dateTo') ?? ''}
                aria-invalid={invalidField(error, 'dateTo')}
              />
            </label>
            <label>
              {c.sort}
              <select
                name="sortBy"
                defaultValue={params.get('sortBy') ?? 'date-desc'}
                onChange={event => event.currentTarget.form?.requestSubmit()}
              >
                <option value="date-desc">{c.newest}</option>
                <option value="date-asc">{c.oldest}</option>
                <option value="title-asc">{c.titleAsc}</option>
                <option value="title-desc">{c.titleDesc}</option>
              </select>
            </label>
            <label>
              {c.limit}
              <select
                name="limit"
                defaultValue={params.get('limit') ?? '20'}
                onChange={event => event.currentTarget.form?.requestSubmit()}
              >
                {[10, 20, 50, 100].map(value => (
                  <option value={value} key={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="diary-date-presets" role="group" aria-label={c.datePresets}>
            <span className="diary-date-presets-label">{c.datePresets}</span>
            {(
              [
                ['7d', c.preset7d],
                ['30d', c.preset30d],
                ['quarter', c.presetQuarter],
                ['year', c.presetYear],
              ] as const
            ).map(([preset, label]) => (
              <button
                key={preset}
                type="button"
                className="quiet-button button-compact"
                onClick={() => onApplyPreset(preset)}
              >
                {label}
              </button>
            ))}
          </div>
        </Disclosure>
        <div className="actions">
          <button type="submit">{c.apply}</button>
          <button type="button" className="secondary" onClick={onReset}>
            {c.reset}
          </button>
        </div>
      </form>
    </>
  )
}
