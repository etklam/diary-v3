import type { Context, Hono } from 'hono'
import {
  guruComparisonQuerySchema,
  guruComparisonResponseSchema,
  stockGuruResearchQuerySchema,
  stockGuruResearchResponseSchema,
  type ErrorCode,
} from '@diary/contracts'
import type { Database } from '@diary/db'
import type { AppEnv } from './app-context.js'
import { fail as apiFail, validationError as apiValidationError } from './app-context.js'
import { createGuruComparisonService } from './guru-comparison-service.js'

type Dependencies = {
  db: Database
  now: () => Date
  fail?: (status: number, code: ErrorCode, message: string) => never
  validationError?: (error: import('zod').ZodError) => never
}

export function registerGuruComparisonRoutes(
  app: Hono<AppEnv>,
  { db, now, fail = apiFail, validationError = apiValidationError }: Dependencies,
) {
  const service = createGuruComparisonService({ db, now, fail })
  const cached = (context: Context<AppEnv>) =>
    context.header('Cache-Control', 'public, max-age=30, stale-while-revalidate=60')

  app.get('/api/gurus/compare', async context => {
    const parsed = guruComparisonQuerySchema.safeParse(context.req.query())
    if (!parsed.success) return validationError(parsed.error)
    const data = await service.compareGurus(parsed.data)
    cached(context)
    return context.json(guruComparisonResponseSchema.parse({ data }))
  })

  app.get('/api/stocks/:symbol/gurus', async context => {
    const parsed = stockGuruResearchQuerySchema.safeParse(context.req.query())
    if (!parsed.success) return validationError(parsed.error)
    const data = await service.stockGuruResearch(context.req.param('symbol'), parsed.data)
    cached(context)
    return context.json(stockGuruResearchResponseSchema.parse({ data }))
  })
}
