import type { Context, Hono } from 'hono'
import type { z } from 'zod'
import type { ErrorCode } from '@diary/contracts'
import { rotationBatchRequestSchema, rotationBatchResponseSchema } from '@diary/contracts/rotation'
import type { AppEnv } from './app-context.js'
import { fail as apiFail, parseJson as apiParseJson } from './app-context.js'
import { RotationBatchBusy, type runRotationBatch } from './rotation-batch.js'
import { executeRotationScopes } from './rotation-execution.js'
import { requireAdmin } from './infra/auth-guards.js'
export function registerRotationAdmin(
  app: Hono<AppEnv>,
  dependencies: {
    run?: (scope: 'sectors' | 'indexes' | 'core') => ReturnType<typeof runRotationBatch>
    parseJson?: <T>(context: Context<AppEnv>, schema: z.ZodType<T>) => Promise<T>
    fail?: (status: number, code: ErrorCode, message: string) => never
  },
) {
  const fail = dependencies.fail ?? apiFail
  const parseJson = dependencies.parseJson ?? apiParseJson
  app.post('/api/admin/market/rotation-batch', async c => {
    c.header('Cache-Control', 'no-store')
    requireAdmin(c)
    const { scope } = await parseJson(c, rotationBatchRequestSchema)
    if (!dependencies.run) return fail(503, 'SYS_INTERNAL_ERROR', 'Rotation runtime unavailable')
    try {
      const execution = await executeRotationScopes(scope, dependencies.run)
      if (!execution.ok) throw execution.error
      const results = execution.results
      if (scope !== 'all') return c.json(rotationBatchResponseSchema.parse({ success: true, result: results[0] }))
      return c.json(
        rotationBatchResponseSchema.parse({
          success: true,
          results,
          totalUpserted: results.reduce((sum, row) => sum + row.upsertedCount, 0),
          totalErrors: results.reduce((sum, row) => sum + row.errors.length, 0),
        }),
      )
    } catch (error) {
      if (error instanceof RotationBatchBusy) return fail(409, 'ROTATION_BATCH_BUSY', 'This scope is already updating')
      throw error
    }
  })
}
