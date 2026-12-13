import { useEffect, useState } from 'react'
import { guruPositionHistoryResponseSchema } from '@diary/contracts'
import { api } from '../../api-client'
import type { Locale } from '../../destinations'
import { compactUsd, formatExactDecimal, percent } from '../../guru-format'
import { Disclosure, DisclosureSummary } from '../../ui'
import type { Holding, ResearchCopy } from './types'

export function PositionHistory({
  slug,
  holding,
  locale,
  copy,
}: {
  slug: string
  holding: Holding
  locale: Locale
  copy: ResearchCopy
}) {
  const [open, setOpen] = useState(false)
  const [history, setHistory] = useState<ReturnType<typeof guruPositionHistoryResponseSchema.parse>['data'] | null>(
    null,
  )
  const [failure, setFailure] = useState(false)
  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    void api
      .GET('/api/gurus/{slug}/position-history', {
        params: { path: { slug }, query: { positionKey: holding.positionKey } },
        signal: controller.signal,
      })
      .then(response => {
        const parsed = guruPositionHistoryResponseSchema.safeParse(response.data)
        if (controller.signal.aborted) return
        if (response.response.ok && parsed.success) setHistory(parsed.data.data)
        else setFailure(true)
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailure(true)
      })
    return () => controller.abort()
  }, [holding.positionKey, open, slug])
  return (
    <Disclosure className="guru-position-history" onToggle={event => setOpen(event.currentTarget.open)}>
      <DisclosureSummary>{copy.details}</DisclosureSummary>
      {failure && <p role="alert">{copy.failed}</p>}
      {!history && !failure && open && <p role="status">{copy.loading}</p>}
      {history && (
        <>
          <a
            className="secondary guru-export-link"
            href={`/api/gurus/${encodeURIComponent(slug)}/position-history.csv?${new URLSearchParams({ positionKey: holding.positionKey })}`}
          >
            {copy.export}
          </a>
          <ol>
            {history.history.map(row => (
              <li key={row.periodEnd}>
                <time>{row.periodEnd}</time>
                <span>
                  {copy.action}: {row.action}
                </span>
                <span>
                  {copy.shares}: {formatExactDecimal(row.quantity, locale)}
                </span>
                <span>
                  {copy.weight}: {percent(row.weightPercent, locale)}
                </span>
                <span>
                  {copy.reported}: {compactUsd(row.reportedValueUsd, locale)}
                </span>
                <span>
                  {copy.rankLabel}: {row.rank ?? '—'}
                </span>
                <span>
                  {row.source.map(source => (
                    <a key={source.accession} href={source.sourceUrl} target="_blank" rel="noreferrer">
                      {source.accession}
                    </a>
                  ))}
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
    </Disclosure>
  )
}
