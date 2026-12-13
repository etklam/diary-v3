import { diaryListQuerySchema } from '@diary/contracts/diary-list'
import { diarySavedViewQuerySchema, diarySavedViewSchema } from '@diary/contracts/diary-saved-view'
import type { z } from 'zod'

export type SavedView = z.infer<typeof diarySavedViewSchema>
export type SavedViewQuery = z.infer<typeof diarySavedViewQuerySchema>

export const savedViewKeys = ['search', 'symbol', 'tag', 'dateFrom', 'dateTo', 'reviewStatus', 'sortBy'] as const

export function queryFromParams(params: URLSearchParams): SavedViewQuery {
  const parsed = diaryListQuerySchema.safeParse(Object.fromEntries(params))
  if (!parsed.success) return { sortBy: 'date-desc' }
  const query = Object.fromEntries(
    savedViewKeys.flatMap(key => {
      const value = parsed.data[key]
      return value === undefined || value === '' ? [] : [[key, value]]
    }),
  )
  return diarySavedViewQuerySchema.parse(query)
}

export function queryFingerprint(query: SavedViewQuery) {
  const normalized = diarySavedViewQuerySchema.parse(query)
  return JSON.stringify({
    search: normalized.search,
    symbol: normalized.symbol,
    tag: normalized.tag,
    dateFrom: normalized.dateFrom,
    dateTo: normalized.dateTo,
    reviewStatus: normalized.reviewStatus,
    sortBy: normalized.sortBy ?? 'date-desc',
  })
}

export function displayQuery(params: URLSearchParams) {
  return queryFromParams(params)
}
