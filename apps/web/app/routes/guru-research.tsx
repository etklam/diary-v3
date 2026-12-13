import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router'
import {
  guruActivityQuerySchema,
  guruActivityResponseSchema,
  guruChangesResponseSchema,
  guruFilingsResponseSchema,
  guruHistoryResponseSchema,
  guruPortfolioResponseSchema,
  guruResearchQuerySchema,
} from '@diary/contracts'
import { apiFailure, FailureNotice, type Failure } from '../api-error'
import { api, useUi } from '../ui'
import { guruCopy, type GuruCopy } from './gurus-copy'
import { guruResearchCopy } from '../guru-research-copy'
import './guru-research.css'
import { ActivityView } from '../features/guru-research/activity-view'
import { ChangesView } from '../features/guru-research/changes-view'
import { FilingsView } from '../features/guru-research/filings-view'
import { HistoryView } from '../features/guru-research/history-view'
import { PortfolioView } from '../features/guru-research/portfolio-view'
import type {
  ActivityData,
  ChangesData,
  FilingsData,
  HistoryData,
  PortfolioData,
} from '../features/guru-research/types'
import { useDebouncedValue } from '../features/guru-research/use-debounced-value'

function modeFor(pathname: string) {
  if (pathname === '/gurus/activity') return 'activity'
  if (pathname.endsWith('/portfolio')) return 'portfolio'
  if (pathname.endsWith('/changes')) return 'changes'
  if (pathname.endsWith('/history')) return 'history'
  if (pathname.endsWith('/filings')) return 'filings'
  return 'portfolio'
}

export default function GuruResearchPage() {
  const { slug = '' } = useParams()
  const { pathname } = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const { locale } = useUi()
  const c: GuruCopy = guruCopy[locale]
  const copy = guruResearchCopy(locale)
  const mode = modeFor(pathname)
  const period = searchParams.get('period') ?? ''
  const [portfolioData, setPortfolioData] = useState<PortfolioData | null>(null)
  const [changesData, setChangesData] = useState<ChangesData | null>(null)
  const [historyData, setHistoryData] = useState<HistoryData | null>(null)
  const [filingsData, setFilingsData] = useState<FilingsData | null>(null)
  const [activityData, setActivityData] = useState<ActivityData | null>(null)
  const [failure, setFailure] = useState<Failure | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [search, setSearch] = useState('')
  const [guruFilter, setGuruFilter] = useState('')
  const [sector, setSector] = useState('')
  const [securityType, setSecurityType] = useState('')
  const [quantityType, setQuantityType] = useState('')
  const [action, setAction] = useState('')
  const [minWeight, setMinWeight] = useState('')
  const [minChangePercent, setMinChangePercent] = useState('')
  const [sort, setSort] = useState<'rank' | 'weight' | 'value' | 'change'>('rank')
  const debouncedSearch = useDebouncedValue(search)
  const debouncedGuru = useDebouncedValue(guruFilter)
  const debouncedSector = useDebouncedValue(sector)
  const debouncedMinWeight = useDebouncedValue(minWeight)
  const debouncedMinChange = useDebouncedValue(minChangePercent)
  const [refreshing, setRefreshing] = useState(false)
  const [knownSectors, setKnownSectors] = useState<string[]>([])
  const [knownSecurityTypes, setKnownSecurityTypes] = useState<string[]>([])

  useEffect(() => {
    setPortfolioData(null)
    setChangesData(null)
    setHistoryData(null)
    setFilingsData(null)
    setActivityData(null)
  }, [slug, mode, period])

  // Filter options describe one manager's holdings portfolio. A different
  // manager must not inherit the previous option list or its selected filters,
  // but a period or tab change keeps them so the dropdowns stay populated.
  useEffect(() => {
    setKnownSectors([])
    setKnownSecurityTypes([])
    setSector('')
    setSecurityType('')
  }, [slug])

  const researchQuery = useMemo(
    () =>
      guruResearchQuerySchema.parse({
        ...(period ? { period } : {}),
        ...(debouncedSearch ? { search: debouncedSearch } : {}),
        ...(debouncedSector ? { sector: debouncedSector } : {}),
        ...(securityType ? { securityType } : {}),
        ...(quantityType ? { quantityType } : {}),
        ...(['NEW', 'STRONG_ADD', 'ADD', 'UNCHANGED', 'REDUCE', 'STRONG_REDUCE', 'EXIT'].includes(action)
          ? { action }
          : {}),
        ...(action === '__new__' ? { newOnly: 'true' } : {}),
        ...(action === '__increased__' ? { increasedOnly: 'true' } : {}),
        ...(action === '__reduced__' ? { reducedOnly: 'true' } : {}),
        sort,
      }),
    [action, debouncedSearch, debouncedSector, period, quantityType, securityType, sort],
  )

  useEffect(() => {
    const controller = new AbortController()
    setFailure(null)
    // Clear any indicator left by a request that this effect aborts, including
    // a tab switch into a mode that never sets it.
    setRefreshing(false)
    if (mode === 'activity') {
      const parsedQuery = guruActivityQuerySchema.safeParse({
        ...(debouncedSearch ? { symbol: debouncedSearch } : {}),
        ...(debouncedSector ? { sector: debouncedSector } : {}),
        ...(period ? { period } : {}),
        ...(debouncedGuru ? { guru: debouncedGuru } : {}),
        ...(action ? { action } : {}),
        ...(debouncedMinWeight ? { minWeight: debouncedMinWeight } : {}),
        ...(debouncedMinChange ? { minChangePercent: debouncedMinChange } : {}),
      })
      // A free-text threshold that fails validation is a filter error, not an
      // empty result: say so, otherwise a period change leaves the reset
      // effect's null data spinning forever with no way to retry.
      if (!parsedQuery.success) {
        setFailure({ message: copy.invalidFilter, fields: [] })
        return
      }
      setRefreshing(true)
      void api
        .GET('/api/gurus/activity', { params: { query: parsedQuery.data }, signal: controller.signal })
        .then(response => {
          const parsed = guruActivityResponseSchema.safeParse(response.data)
          if (controller.signal.aborted) return
          if (!response.response.ok || !parsed.success) setFailure(apiFailure(response.error, copy.failed))
          else setActivityData(parsed.data.data)
        })
        .catch(error => {
          if (!controller.signal.aborted) setFailure(apiFailure(error, copy.failed))
        })
        .finally(() => {
          if (!controller.signal.aborted) setRefreshing(false)
        })
    } else if (mode === 'portfolio' || mode === 'changes') {
      setRefreshing(true)
      if (mode === 'portfolio')
        void api
          .GET('/api/gurus/{slug}/portfolio', {
            params: { path: { slug }, query: researchQuery },
            signal: controller.signal,
          })
          .then(response => {
            if (controller.signal.aborted) return
            const parsed = guruPortfolioResponseSchema.safeParse(response.data)
            if (!response.response.ok || !parsed.success) setFailure(apiFailure(response.error, copy.failed))
            else {
              setPortfolioData(parsed.data.data)
              setKnownSectors(prev =>
                [
                  ...new Set([...prev, ...parsed.data.data.holdings.flatMap(row => (row.sector ? [row.sector] : []))]),
                ].sort(),
              )
              setKnownSecurityTypes(prev =>
                [
                  ...new Set([
                    ...prev,
                    ...parsed.data.data.holdings.flatMap(row => (row.securityType ? [row.securityType] : [])),
                  ]),
                ].sort(),
              )
            }
          })
          .catch(error => {
            if (!controller.signal.aborted) setFailure(apiFailure(error, copy.failed))
          })
          .finally(() => {
            if (!controller.signal.aborted) setRefreshing(false)
          })
      else
        void api
          .GET('/api/gurus/{slug}/changes', {
            params: { path: { slug }, query: researchQuery },
            signal: controller.signal,
          })
          .then(response => {
            if (controller.signal.aborted) return
            const parsed = guruChangesResponseSchema.safeParse(response.data)
            if (!response.response.ok || !parsed.success) setFailure(apiFailure(response.error, copy.failed))
            else setChangesData(parsed.data.data)
          })
          .catch(error => {
            if (!controller.signal.aborted) setFailure(apiFailure(error, copy.failed))
          })
          .finally(() => {
            if (!controller.signal.aborted) setRefreshing(false)
          })
    } else if (mode === 'history') {
      setHistoryData(null)
      void api
        .GET('/api/gurus/{slug}/history', { params: { path: { slug } }, signal: controller.signal })
        .then(response => {
          const parsed = guruHistoryResponseSchema.safeParse(response.data)
          if (controller.signal.aborted) return
          if (!response.response.ok || !parsed.success) setFailure(apiFailure(response.error, copy.failed))
          else setHistoryData(parsed.data.data)
        })
        .catch(error => {
          if (!controller.signal.aborted) setFailure(apiFailure(error, copy.failed))
        })
    } else {
      setFilingsData(null)
      void api
        .GET('/api/gurus/{slug}/filings', { params: { path: { slug } }, signal: controller.signal })
        .then(response => {
          const parsed = guruFilingsResponseSchema.safeParse(response.data)
          if (controller.signal.aborted) return
          if (!response.response.ok || !parsed.success) setFailure(apiFailure(response.error, copy.failed))
          else setFilingsData(parsed.data.data)
        })
        .catch(error => {
          if (!controller.signal.aborted) setFailure(apiFailure(error, copy.failed))
        })
    }
    return () => controller.abort()
  }, [
    action,
    attempt,
    copy.failed,
    copy.invalidFilter,
    debouncedGuru,
    debouncedMinChange,
    debouncedMinWeight,
    debouncedSearch,
    debouncedSector,
    mode,
    period,
    researchQuery,
    slug,
  ])

  const activeData = mode === 'portfolio' ? portfolioData : mode === 'changes' ? changesData : null
  const person = activeData?.profile ?? historyData?.profile ?? filingsData?.profile
  const quarter = mode === 'portfolio' ? portfolioData?.quarter : mode === 'changes' ? changesData?.quarter : undefined
  const periods =
    mode === 'portfolio' ? (portfolioData?.periods ?? []) : mode === 'changes' ? (changesData?.periods ?? []) : []
  const csvQuery = new URLSearchParams()
  if (period) csvQuery.set('period', period)
  if (search) csvQuery.set('search', search)
  if (sector) csvQuery.set('sector', sector)
  if (securityType) csvQuery.set('securityType', securityType)
  if (quantityType) csvQuery.set('quantityType', quantityType)
  for (const [key, value] of Object.entries(researchQuery)) if (typeof value === 'string') csvQuery.set(key, value)
  const download = `/api/gurus/${encodeURIComponent(slug)}/${mode === 'changes' ? 'changes.csv' : 'portfolio.csv'}?${csvQuery.toString()}`

  function choosePeriod(value: string) {
    const next = new URLSearchParams(searchParams)
    if (value) next.set('period', value)
    else next.delete('period')
    setSearchParams(next)
  }

  if (failure)
    return (
      <section className="guru-research-page">
        <Link to="/gurus">← {c.back}</Link>
        <FailureNotice failure={failure} id="guru-research-error" messageOverride={copy.failed} />
        <button className="secondary" type="button" onClick={() => setAttempt(value => value + 1)}>
          {copy.retry}
        </button>
      </section>
    )
  const loading =
    mode === 'portfolio'
      ? !portfolioData
      : mode === 'changes'
        ? !changesData
        : mode === 'history'
          ? !historyData
          : mode === 'filings'
            ? !filingsData
            : !activityData
  if (loading)
    return (
      <section className="guru-research-page" data-testid={`guru-${mode}`}>
        <p role="status">{copy.loading}</p>
      </section>
    )

  if (mode === 'activity')
    return (
      <ActivityView
        search={search}
        setSearch={setSearch}
        guruFilter={guruFilter}
        setGuruFilter={setGuruFilter}
        sector={sector}
        setSector={setSector}
        period={period}
        choosePeriod={choosePeriod}
        action={action}
        setAction={setAction}
        minWeight={minWeight}
        setMinWeight={setMinWeight}
        minChangePercent={minChangePercent}
        setMinChangePercent={setMinChangePercent}
        refreshing={refreshing}
        activityData={activityData!}
        locale={locale}
        c={c}
        copy={copy}
      />
    )

  const modeTitle =
    mode === 'portfolio'
      ? copy.portfolio
      : mode === 'changes'
        ? copy.changes
        : mode === 'history'
          ? copy.history
          : copy.filings

  return (
    <section className="guru-research-page" data-testid={`guru-${mode}`}>
      <Link className="guru-back-link" to={person ? `/gurus/${person.slug}` : '/gurus'}>
        ← {c.overview}
      </Link>
      <p className="guru-disclosure" role="note">
        {copy.disclosed}
      </p>
      {person && (
        <header className="guru-research-heading">
          <p className="guru-eyebrow">{person.managerName}</p>
          <h1>{person.name}</h1>
          <nav aria-label="Guru research sections" className="guru-research-tabs">
            <Link to={`/gurus/${person.slug}`}>{c.overview}</Link>
            <Link to={`/gurus/${person.slug}/portfolio`} aria-current={mode === 'portfolio' ? 'page' : undefined}>
              {copy.portfolio}
            </Link>
            <Link to={`/gurus/${person.slug}/changes`} aria-current={mode === 'changes' ? 'page' : undefined}>
              {copy.changes}
            </Link>
            <Link to={`/gurus/${person.slug}/history`} aria-current={mode === 'history' ? 'page' : undefined}>
              {copy.history}
            </Link>
            <Link to={`/gurus/${person.slug}/analysis`}>{c.analysis}</Link>
            <Link to={`/gurus/${person.slug}/filings`} aria-current={mode === 'filings' ? 'page' : undefined}>
              {copy.filings}
            </Link>
          </nav>
          <h2 className="guru-research-subtitle">{modeTitle}</h2>
        </header>
      )}

      {(mode === 'portfolio' || mode === 'changes') && (
        <div className="guru-research-period-row">
          <label>
            {copy.quarter}
            <select
              value={period || quarter?.periodEnd || ''}
              onChange={event => choosePeriod(event.currentTarget.value)}
            >
              <option value="">{periods.find(row => row.status === 'READY')?.periodEnd ?? copy.all}</option>
              {periods.map(row => (
                <option key={row.periodEnd ?? 'none'} value={row.periodEnd ?? ''}>
                  {row.periodEnd ?? '—'} · {copy.statusLabel(row.status)}
                </option>
              ))}
            </select>
          </label>
          <span className={`guru-quality is-${(quarter?.status ?? 'PENDING').toLowerCase()}`}>
            {copy.statusLabel(quarter?.status ?? 'PENDING')}
          </span>
          <a className="secondary guru-export-link" href={download}>
            {copy.export}
          </a>
        </div>
      )}

      {quarter && quarter.status !== 'READY' && (
        <p className="guru-stale-note" role="status">
          {copy.dataPartial}
        </p>
      )}

      {mode === 'portfolio' && (
        <PortfolioView
          copy={copy}
          locale={locale}
          slug={slug}
          data={portfolioData!}
          quarterStatus={quarter?.status ?? 'PENDING'}
          refreshing={refreshing}
          search={search}
          setSearch={setSearch}
          sector={sector}
          setSector={setSector}
          securityType={securityType}
          setSecurityType={setSecurityType}
          quantityType={quantityType}
          setQuantityType={setQuantityType}
          action={action}
          setAction={setAction}
          sort={sort}
          setSort={setSort}
          knownSectors={knownSectors}
          knownSecurityTypes={knownSecurityTypes}
        />
      )}

      {mode === 'changes' && <ChangesView copy={copy} locale={locale} data={changesData!} />}

      {mode === 'history' && <HistoryView copy={copy} locale={locale} slug={slug} data={historyData!} />}

      {mode === 'filings' && <FilingsView copy={copy} locale={locale} data={filingsData!} />}
    </section>
  )
}
