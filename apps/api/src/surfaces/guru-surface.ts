import type { Context, Hono } from 'hono'
import { fail, parseJson, validationError, type AppEnv } from '../app-context.js'
import { RATE_LIMIT_POLICIES } from '../rate-limit/index.js'
import { registerGuruAnalysisRoutes } from '../guru-analysis/routes.js'
import { registerGuruComparisonRoutes } from '../guru-comparison-routes.js'
import { registerGuruConsensusRoutes } from '../guru-consensus-routes.js'
import { registerGuruNotificationRoutes } from '../guru-notifications/routes.js'
import { registerGuruResearchRoutes } from '../guru-research.js'
import { registerGuruRoutes } from '../gurus.js'
import type { SurfaceContext } from './context.js'

/**
 * Guru reading and following.
 *
 * ORDERING CONSTRAINT — this one is load-bearing. `registerGuruRoutes` owns
 * `/api/gurus/:slug`, and Hono matches in registration order, so every literal
 * `/api/gurus/*` path must register before it or a profile slug will shadow it.
 * `registerGuruRoutes` therefore stays last in this function, and the reserved
 * slugs are additionally a check constraint in the database.
 * `tests/unit/api-route-order.test.ts` asserts the literal-before-slug
 * relationship directly, not just the frozen order.
 */
export function registerGuruSurface(app: Hono<AppEnv>, { db, now, consume, clientIp }: SurfaceContext) {
  // The catalogue and its analysis pages are public and join-heavy, so they
  // carry the shared public-read budget rather than none at all.
  const consumePublicRead = (context: Context<AppEnv>) =>
    consume(context, RATE_LIMIT_POLICIES.publicReadIp, 'ip', clientIp(context))
  // The directory (one segment) and `/:slug/analysis` already apply this
  // limiter inside their registrars. Everything else under /api/gurus is a
  // public, join-heavy research read and must share the same budget.
  app.use('/api/gurus/*', async (context, next) => {
    const parts = context.req.path.split('/').filter(Boolean)
    const literal = new Set(['consensus', 'stocks', 'sectors', 'compare', 'activity'])
    const directoryProfile = parts.length === 3 && !literal.has(parts[2]!) && !parts[2]!.endsWith('.csv')
    const analysis = parts.length === 4 && parts[3] === 'analysis' && !literal.has(parts[2]!)
    if (!directoryProfile && !analysis) await consumePublicRead(context)
    await next()
  })
  app.use('/api/stocks/:symbol/gurus', async (context, next) => {
    await consumePublicRead(context)
    await next()
  })
  registerGuruResearchRoutes(app, { db, fail, validationError })
  registerGuruConsensusRoutes(app, { db, fail, validationError })
  registerGuruComparisonRoutes(app, { db, now, fail, validationError })
  registerGuruNotificationRoutes(app, { db, now, fail, validationError, parseJson })
  registerGuruAnalysisRoutes(app, { db, now, fail, validationError, parseJson, consumePublicRead })
  // Must stay last: see the ordering constraint above.
  registerGuruRoutes(app, { db, now, fail, validationError, consumePublicRead })
}
