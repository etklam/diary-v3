import { type ErrorCode } from '@diary/contracts'
import { performanceQuerySchema, performanceResponseSchema } from '@diary/contracts/performance'
import { calendarDateInTimezone } from '@diary/domain'
import { computePerformanceStats } from '@diary/domain/performance-stats'
import { users, type Database } from '@diary/db'
import { eq } from 'drizzle-orm'
import type { Hono } from 'hono'
import type { z } from 'zod'
import type { AppEnv } from './app-context.js'
import { fail as apiFail, validationError as apiValidationError } from './app-context.js'
import { readUserLedger } from './ledger.js'
export function registerPerformanceRoute(
  app: Hono<AppEnv>,
  dependencies: {
    db: Database
    now?: () => Date
    fail?: (status: number, code: ErrorCode, message: string) => never
    validationError?: (error: z.ZodError) => never
  },
) {
  const { db, now = () => new Date(), fail = apiFail, validationError = apiValidationError } = dependencies
  app.get('/api/stats/performance', async c => {
    c.header('Cache-Control', 'no-store')
    const user = c.get('user')
    if (!user) return fail(401, 'AUTH_UNAUTHORIZED', 'Authentication required')
    const parsed = performanceQuerySchema.safeParse(c.req.query())
    if (!parsed.success) return validationError(parsed.error)
    const userId = BigInt(user.id)
    const [rows, [account]] = await Promise.all([
      readUserLedger(db, userId),
      db.select({ timezone: users.timezone }).from(users).where(eq(users.id, userId)).limit(1),
    ])
    const scopedRows = parsed.data.symbol ? rows.filter(row => row.symbol === parsed.data.symbol) : rows
    const timezone = account?.timezone ?? 'UTC'
    const result = computePerformanceStats(scopedRows, { period: parsed.data.period, timezone })
    const currentMonthKey = calendarDateInTimezone(now(), timezone).slice(0, 7)
    const currentMonthTradeCount = scopedRows.filter(
      row => calendarDateInTimezone(row.tradeDate, timezone).slice(0, 7) === currentMonthKey,
    ).length
    return c.json(
      performanceResponseSchema.parse({
        ...result,
        topWins: result.topWins.map(trade => ({ ...trade, sellDate: trade.sellDate.toISOString() })),
        topLosses: result.topLosses.map(trade => ({ ...trade, sellDate: trade.sellDate.toISOString() })),
        currentMonthTradeCount,
        currentMonthKey,
      }),
    )
  })
}
