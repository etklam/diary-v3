import type { Context, Hono } from 'hono'
import {
  guruActivityQuerySchema,
  guruActivityResponseSchema,
  guruChangesResponseSchema,
  guruFilingsResponseSchema,
  guruHistoryResponseSchema,
  guruPortfolioResponseSchema,
  guruPositionHistoryQuerySchema,
  guruPositionHistoryResponseSchema,
  guruResearchQuerySchema,
  type ErrorCode,
} from '@diary/contracts'
import type { Database } from '@diary/db'
import type { AppEnv } from './app-context.js'
import { fail as apiFail, validationError as apiValidationError } from './app-context.js'
import { createGuruResearchService } from './guru-research-service.js'
import { assertCsvWithinLimit, toCsv } from './infra/csv.js'
import { ExportTooLargeError } from './export-guard.js'

type Dependencies = {
  db: Database
  fail?: (status: number, code: ErrorCode, message: string) => never
  validationError?: (error: import('zod').ZodError) => never
}

const GURU_CSV_OPTIONS = { alwaysQuote: true, lineEnding: '\r\n', trailingLineEnding: true } as const

function guruCsv(rows: readonly (readonly unknown[])[]): string {
  const body = toCsv(rows, GURU_CSV_OPTIONS)
  assertCsvWithinLimit(body)
  return body
}

/**
 * Serialize a Guru export, mapping the shared size guard to the 413 the trade
 * and portfolio exports already return instead of an unhandled 500.
 */
export function guruCsvBody(
  rows: readonly (readonly unknown[])[],
  fail: (status: number, code: ErrorCode, message: string) => never,
): string {
  try {
    return guruCsv(rows)
  } catch (error) {
    if (error instanceof ExportTooLargeError) return fail(413, 'SYS_VALIDATION_ERROR', error.message)
    throw error
  }
}

function csvResponse(context: Context<AppEnv>, filename: string, body: string) {
  context.header('Cache-Control', 'public, max-age=60, stale-while-revalidate=120')
  return context.body(body, 200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${filename}"`,
  })
}

const EMPTY_QUARTER = {
  periodEnd: null,
  filedAt: null,
  status: 'PENDING',
  reportedValueUsd: null,
  holdingCount: null,
  topFiveConcentrationPercent: null,
  topTenConcentrationPercent: null,
  hhi: null,
  turnoverPercent: null,
  turnoverBand: null,
  actionCounts: { new: 0, add: 0, reduce: 0, exit: 0 },
  largestPosition: null,
  topHoldings: [],
  sectorAllocation: [],
  mappingCoveragePercent: null,
  accession: null,
  form: null,
  sourceUrl: null,
} as const

export function registerGuruResearchRoutes(
  app: Hono<AppEnv>,
  { db, fail = apiFail, validationError = apiValidationError }: Dependencies,
) {
  const service = createGuruResearchService({ db })
  const publicCache = (context: Context<AppEnv>) =>
    context.header('Cache-Control', 'public, max-age=30, stale-while-revalidate=60')

  app.get('/api/gurus/:slug/portfolio', async context => {
    const parsed = guruResearchQuerySchema.safeParse(context.req.query())
    if (!parsed.success) return validationError(parsed.error)
    publicCache(context)
    const result = await service.portfolio(context.req.param('slug'), parsed.data)
    if (!result) return fail(404, 'GURU_NOT_FOUND', 'Guru not found')
    return context.json(
      guruPortfolioResponseSchema.parse({
        data: {
          profile: result.profile,
          quarter: result.selected.quarter ?? EMPTY_QUARTER,
          periods: result.selected.periods,
          holdings: result.rows
            .filter(row => row.quantity !== null && row.reportedValueUsd !== null)
            .map(service.publicHolding),
        },
      }),
    )
  })

  app.get('/api/gurus/:slug/changes', async context => {
    const parsed = guruResearchQuerySchema.safeParse(context.req.query())
    if (!parsed.success) return validationError(parsed.error)
    publicCache(context)
    const result = await service.portfolio(context.req.param('slug'), parsed.data)
    if (!result) return fail(404, 'GURU_NOT_FOUND', 'Guru not found')
    const changes = result.rows.filter(row => row.action !== 'UNCHANGED')
    const byGroup = (group: string) => changes.filter(row => row.group === group)
    return context.json(
      guruChangesResponseSchema.parse({
        data: {
          profile: result.profile,
          quarter: result.selected.quarter ?? EMPTY_QUARTER,
          periods: result.selected.periods,
          newPositions: byGroup('new').map(service.publicHolding),
          increasedPositions: byGroup('increased').map(service.publicHolding),
          reducedPositions: byGroup('reduced').map(service.publicHolding),
          exitedPositions: byGroup('exited').map(service.publicHolding),
          largestWeightChanges: result.largestWeightChanges.map(service.publicHolding),
          largestRankChanges: result.largestRankChanges.map(service.publicHolding),
        },
      }),
    )
  })

  app.get('/api/gurus/:slug/history', async context => {
    publicCache(context)
    const result = await service.history(context.req.param('slug'))
    if (!result) return fail(404, 'GURU_NOT_FOUND', 'Guru not found')
    return context.json(guruHistoryResponseSchema.parse({ data: { profile: result.profile, periods: result.periods } }))
  })

  app.get('/api/gurus/:slug/position-history', async context => {
    const parsed = guruPositionHistoryQuerySchema.safeParse(context.req.query())
    if (!parsed.success) return validationError(parsed.error)
    publicCache(context)
    const result = await service.positionHistory(context.req.param('slug'), parsed.data.positionKey)
    if (!result) return fail(404, 'GURU_NOT_FOUND', 'Guru not found')
    if (!result.row) return fail(404, 'GURU_NOT_FOUND', 'Position history not found')
    return context.json(
      guruPositionHistoryResponseSchema.parse({
        data: {
          profile: result.profile,
          positionKey: parsed.data.positionKey,
          ticker: result.row.ticker,
          company: result.row.company,
          history: result.history,
        },
      }),
    )
  })

  app.get('/api/gurus/:slug/filings', async context => {
    publicCache(context)
    const result = await service.filings(context.req.param('slug'))
    if (!result) return fail(404, 'GURU_NOT_FOUND', 'Guru not found')
    return context.json(guruFilingsResponseSchema.parse({ data: { profile: result.profile, filings: result.filings } }))
  })

  app.get('/api/gurus/activity', async context => {
    const parsed = guruActivityQuerySchema.safeParse(context.req.query())
    if (!parsed.success) return validationError(parsed.error)
    publicCache(context)
    return context.json(guruActivityResponseSchema.parse({ data: await service.activity(parsed.data) }))
  })

  app.get('/api/gurus/:slug/portfolio.csv', async context => {
    const parsed = guruResearchQuerySchema.safeParse(context.req.query())
    if (!parsed.success) return validationError(parsed.error)
    const result = await service.portfolioCsv(context.req.param('slug'), parsed.data)
    if (!result) return fail(404, 'GURU_NOT_FOUND', 'Guru not found')
    return csvResponse(context, result.filename, guruCsvBody(result.rows, fail))
  })

  app.get('/api/gurus/:slug/changes.csv', async context => {
    const parsed = guruResearchQuerySchema.safeParse(context.req.query())
    if (!parsed.success) return validationError(parsed.error)
    const result = await service.changesCsv(context.req.param('slug'), parsed.data)
    if (!result) return fail(404, 'GURU_NOT_FOUND', 'Guru not found')
    return csvResponse(context, result.filename, guruCsvBody(result.rows, fail))
  })

  app.get('/api/gurus/:slug/position-history.csv', async context => {
    const parsed = guruPositionHistoryQuerySchema.safeParse(context.req.query())
    if (!parsed.success) return validationError(parsed.error)
    const result = await service.positionHistoryCsv(context.req.param('slug'), parsed.data.positionKey)
    if (result.status === 'guru-missing') return fail(404, 'GURU_NOT_FOUND', 'Guru not found')
    if (result.status === 'position-missing') return fail(404, 'GURU_NOT_FOUND', 'Position history not found')
    return csvResponse(context, result.filename, guruCsvBody(result.rows, fail))
  })
}
