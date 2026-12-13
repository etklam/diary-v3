import type { Context, Hono } from 'hono'
import type { z } from 'zod'
import {
  adminInstitutionalIdentityEventCreateRequestSchema,
  adminInstitutionalIdentityEventListQuerySchema,
  adminInstitutionalIdentityEventListResponseSchema,
  adminInstitutionalIdentityEventResponseSchema,
  adminInstitutionalMappingListQuerySchema,
  adminInstitutionalMappingListResponseSchema,
  adminInstitutionalMappingRefreshJobResponseSchema,
  adminInstitutionalMappingOverrideRequestSchema,
  adminInstitutionalMappingOverrideResponseSchema,
  adminInstitutionalSecurityCreateRequestSchema,
  adminInstitutionalSecurityCreateResponseSchema,
  adminInstitutionalSecurityListQuerySchema,
  adminInstitutionalSecurityListResponseSchema,
  adminInstitutionalSecurityResponseSchema,
  serializedIdSchema,
  type ErrorCode,
} from '@diary/contracts'
import type { Database } from '@diary/db'
import type { AppEnv } from '../app-context.js'
import { requireAdminId as requireAdminUserId } from '../infra/auth-guards.js'
import { fail as apiFail, validationError as apiValidationError, parseJson as apiParseJson } from '../app-context.js'
import { createAdminSecurityMappingService } from './admin-security-mapping-service.js'

type AdminSecurityMappingDependencies = {
  db: Database
  now: () => Date
  fail?: (status: number, code: ErrorCode, message: string) => never
  validationError?: (error: z.ZodError) => never
  parseJson?: <T>(context: Context<AppEnv>, schema: z.ZodType<T>) => Promise<T>
}

export function registerAdminSecurityMappingRoutes(app: Hono<AppEnv>, dependencies: AdminSecurityMappingDependencies) {
  const { db, now, fail = apiFail, validationError = apiValidationError, parseJson = apiParseJson } = dependencies
  const service = createAdminSecurityMappingService({ db, now, fail })
  const requireAdmin = (context: Context<AppEnv>) => {
    context.header('Cache-Control', 'no-store')
    return requireAdminUserId(context)
  }
  const parseParamId = (context: Context<AppEnv>, name: string) => {
    const parsed = serializedIdSchema.safeParse(context.req.param(name))
    if (!parsed.success) return validationError(parsed.error)
    return BigInt(parsed.data)
  }

  app.get('/api/admin/institutional/securities', async context => {
    await requireAdmin(context)
    const parsed = adminInstitutionalSecurityListQuerySchema.safeParse(context.req.query())
    if (!parsed.success) return validationError(parsed.error)
    return context.json(adminInstitutionalSecurityListResponseSchema.parse(await service.listSecurities(parsed.data)))
  })

  app.get('/api/admin/institutional/securities/:id', async context => {
    await requireAdmin(context)
    const securityId = parseParamId(context, 'id')
    const security = await service.readSecurity(securityId)
    if (!security) return fail(404, 'SYS_NOT_FOUND', 'Security not found')
    return context.json(adminInstitutionalSecurityResponseSchema.parse({ data: security }))
  })

  app.post('/api/admin/institutional/securities', async context => {
    const actorUserId = await requireAdmin(context)
    const input = await parseJson(context, adminInstitutionalSecurityCreateRequestSchema)
    const created = await service.createSecurity(input, actorUserId)
    return context.json(
      adminInstitutionalSecurityCreateResponseSchema.parse({
        data: created.security,
        mappingRefreshJob: created.mappingRefreshJob,
      }),
      201,
    )
  })

  app.post('/api/admin/institutional/mappings/refresh-jobs/:id/run', async context => {
    await requireAdmin(context)
    const jobId = parseParamId(context, 'id')
    const job = await service.runRefreshJob(jobId)
    if (!job) return fail(404, 'SYS_NOT_FOUND', 'Mapping refresh job not found')
    return context.json(adminInstitutionalMappingRefreshJobResponseSchema.parse({ data: job }))
  })

  app.get('/api/admin/institutional/mappings', async context => {
    await requireAdmin(context)
    const parsed = adminInstitutionalMappingListQuerySchema.safeParse(context.req.query())
    if (!parsed.success) return validationError(parsed.error)
    return context.json(adminInstitutionalMappingListResponseSchema.parse(await service.listMappings(parsed.data)))
  })

  app.post('/api/admin/institutional/mappings/:holdingId/override', async context => {
    const actorUserId = await requireAdmin(context)
    const holdingId = parseParamId(context, 'holdingId')
    const input = await parseJson(context, adminInstitutionalMappingOverrideRequestSchema)
    return context.json(
      adminInstitutionalMappingOverrideResponseSchema.parse({
        data: await service.overrideMapping(holdingId, input, actorUserId),
      }),
      201,
    )
  })

  app.get('/api/admin/institutional/securities/:id/identity-events', async context => {
    await requireAdmin(context)
    const securityId = parseParamId(context, 'id')
    const parsed = adminInstitutionalIdentityEventListQuerySchema.safeParse(context.req.query())
    if (!parsed.success) return validationError(parsed.error)
    return context.json(
      adminInstitutionalIdentityEventListResponseSchema.parse(
        await service.listIdentityEvents(securityId, parsed.data),
      ),
    )
  })

  app.post('/api/admin/institutional/securities/:id/identity-events', async context => {
    const actorUserId = await requireAdmin(context)
    const fromSecurityId = parseParamId(context, 'id')
    const input = await parseJson(context, adminInstitutionalIdentityEventCreateRequestSchema)
    return context.json(
      adminInstitutionalIdentityEventResponseSchema.parse({
        data: await service.createIdentityEvent(fromSecurityId, input, actorUserId),
      }),
      201,
    )
  })
}
