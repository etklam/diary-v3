import type { Context, Hono } from 'hono'
import type { z } from 'zod'
import {
  adminInstitutionalFilingListQuerySchema,
  adminInstitutionalFilingListResponseSchema,
  adminInstitutionalFilingDetailResponseSchema,
  adminInstitutionalJobResponseSchema,
  adminInstitutionalOverviewResponseSchema,
  adminInstitutionalRebuildRequestSchema,
  serializedIdSchema,
  type ErrorCode,
} from '@diary/contracts'
import type { Database } from '@diary/db'
import type { AppEnv } from '../app-context.js'
import { requireAdminId as requireAdminUserId } from '../infra/auth-guards.js'
import { fail as apiFail, validationError as apiValidationError, parseJson as apiParseJson } from '../app-context.js'
import { createAdminInstitutionalOperationService } from './admin-operations-service.js'

type Dependencies = {
  db: Database
  now: () => Date
  fail?: (status: number, code: ErrorCode, message: string) => never
  validationError?: (error: z.ZodError) => never
  parseJson?: <T>(context: Context<AppEnv>, schema: z.ZodType<T>) => Promise<T>
}

export function registerAdminInstitutionalOperationRoutes(app: Hono<AppEnv>, dependencies: Dependencies) {
  const { db, now, fail = apiFail, validationError = apiValidationError, parseJson = apiParseJson } = dependencies
  const service = createAdminInstitutionalOperationService({ db, now, fail })

  const requireAdmin = (context: Context<AppEnv>) => {
    context.header('Cache-Control', 'no-store')
    return requireAdminUserId(context)
  }

  const parseId = (context: Context<AppEnv>, name = 'id') => {
    const parsed = serializedIdSchema.safeParse(context.req.param(name))
    if (!parsed.success) return validationError(parsed.error)
    return BigInt(parsed.data)
  }

  app.get('/api/admin/institutional/overview', async context => {
    await requireAdmin(context)
    return context.json(adminInstitutionalOverviewResponseSchema.parse({ data: await service.overview() }))
  })

  app.get('/api/admin/institutional/filings', async context => {
    await requireAdmin(context)
    const parsed = adminInstitutionalFilingListQuerySchema.safeParse(context.req.query())
    if (!parsed.success) return validationError(parsed.error)
    return context.json(adminInstitutionalFilingListResponseSchema.parse(await service.filingList(parsed.data)))
  })

  app.get('/api/admin/institutional/filings/:id', async context => {
    await requireAdmin(context)
    const id = parseId(context)
    const data = await service.filingDetail(id)
    if (!data) return fail(404, 'SEC_FILING_NOT_FOUND', 'Filing not found')
    return context.json(adminInstitutionalFilingDetailResponseSchema.parse({ data }))
  })

  /** Bring the manager's next SEC discovery forward. Repeating it cannot stack jobs. */
  app.post('/api/admin/gurus/:id/sync', async context => {
    await requireAdmin(context)
    const id = parseId(context)
    const result = await service.syncGuru(id)
    return context.json(adminInstitutionalJobResponseSchema.parse({ data: result.data }), result.statusCode)
  })

  /** Return a filing to the ingestion queue without deleting its preserved artifacts. */
  app.post('/api/admin/institutional/filings/:id/reprocess', async context => {
    await requireAdmin(context)
    const id = parseId(context)
    const result = await service.reprocessFiling(id)
    if (!result) return fail(404, 'SEC_FILING_NOT_FOUND', 'Filing not found')
    return context.json(adminInstitutionalJobResponseSchema.parse({ data: result.data }), result.statusCode)
  })

  /** Request one more effective-snapshot and analytics rebuild revision for a quarter. */
  app.post('/api/admin/gurus/:id/rebuild', async context => {
    await requireAdmin(context)
    const id = parseId(context)
    const input = await parseJson(context, adminInstitutionalRebuildRequestSchema)
    const result = await service.rebuildGuru(id, input.periodEnd)
    return context.json(adminInstitutionalJobResponseSchema.parse({ data: result.data }), result.statusCode)
  })

  /**
   * Operational diagnostics. Secrets, raw filing content, follower identities and
   * requesting-admin identities are never included.
   */
  app.get('/api/admin/institutional/diagnostics', async context => {
    await requireAdmin(context)
    const result = await service.diagnostics()
    return context.body(result.body, 200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${result.filename}"`,
      'Cache-Control': 'no-store',
    })
  })
}
