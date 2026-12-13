import type { Locale } from '../../destinations'
import { HoldingTable } from './holding-table'
import type { PortfolioData, ResearchCopy } from './types'

type PortfolioViewProps = {
  copy: ResearchCopy
  locale: Locale
  slug: string
  data: PortfolioData
  quarterStatus: string
  refreshing: boolean
  search: string
  setSearch: (value: string) => void
  sector: string
  setSector: (value: string) => void
  securityType: string
  setSecurityType: (value: string) => void
  quantityType: string
  setQuantityType: (value: string) => void
  action: string
  setAction: (value: string) => void
  sort: 'rank' | 'weight' | 'value' | 'change'
  setSort: (value: 'rank' | 'weight' | 'value' | 'change') => void
  knownSectors: string[]
  knownSecurityTypes: string[]
  onRetry?: never
}

/** Portfolio filters and the holdings table. */
export function PortfolioView({
  copy,
  locale,
  slug,
  data,
  quarterStatus,
  refreshing,
  search,
  setSearch,
  sector,
  setSector,
  securityType,
  setSecurityType,
  quantityType,
  setQuantityType,
  action,
  setAction,
  sort,
  setSort,
  knownSectors,
  knownSecurityTypes,
}: PortfolioViewProps) {
  const portfolioRows = data.holdings
  return (
    <>
      <div className="guru-research-filters">
        <label>
          {copy.search}
          <input value={search} onChange={event => setSearch(event.currentTarget.value)} />
        </label>
        <label>
          {copy.sector}
          <select value={sector} onChange={event => setSector(event.currentTarget.value)}>
            <option value="">{copy.all}</option>
            {knownSectors.map(value => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label>
          {copy.securityType}
          <select value={securityType} onChange={event => setSecurityType(event.currentTarget.value)}>
            <option value="">{copy.all}</option>
            {knownSecurityTypes.map(value => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label>
          {copy.quantityType}
          <select value={quantityType} onChange={event => setQuantityType(event.currentTarget.value)}>
            <option value="">{copy.all}</option>
            <option value="SH">{copy.shares}</option>
            <option value="PRN">{copy.principal}</option>
          </select>
        </label>
        <label>
          {copy.actionFilter}
          <select value={action} onChange={event => setAction(event.currentTarget.value)}>
            <option value="">{copy.all}</option>
            <option value="__new__">{copy.newOnly}</option>
            <option value="__increased__">{copy.increasedOnly}</option>
            <option value="__reduced__">{copy.reducedOnly}</option>
          </select>
        </label>
        <label>
          {copy.sort}
          <select value={sort} onChange={event => setSort(event.currentTarget.value as typeof sort)}>
            <option value="rank">{copy.rank}</option>
            <option value="weight">{copy.weight}</option>
            <option value="value">{copy.value}</option>
            <option value="change">{copy.change}</option>
          </select>
        </label>
      </div>
      {refreshing && (
        <p className="guru-muted" role="status">
          {copy.loading}
        </p>
      )}
      {quarterStatus === 'READY' && portfolioRows.length === 0 ? (
        <p className="guru-muted">{copy.empty}</p>
      ) : (
        <HoldingTable slug={slug} rows={portfolioRows} locale={locale} c={copy} />
      )}
    </>
  )
}
