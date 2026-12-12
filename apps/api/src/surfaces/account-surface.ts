import type { Hono } from 'hono'
import type { AppEnv } from '../app-context.js'
import { registerAchievementRoutes } from '../achievements.js'
import { registerAgentStockRoutes } from '../agent-stocks.js'
import { registerAlertRoutes } from '../alerts.js'
import { registerApiKeyRoutes } from '../api-keys.js'
import { registerDisciplineRoutes } from '../discipline.js'
import { registerGoalRoutes } from '../goals.js'
import { registerPartnerRoutes } from '../partners.js'
import { registerPriceAlertRoutes } from '../price-alerts.js'
import type { SurfaceContext } from './context.js'

/**
 * What an account owns about its own practice: agent access and API keys,
 * partner links, trading principles, achievements, goals and both reminder
 * kinds. API keys are the only registrar here that throttles, because minting a
 * credential is the one costly write.
 */
export function registerAccountSurface(app: Hono<AppEnv>, { db, now, consume }: SurfaceContext) {
  registerAgentStockRoutes(app, { db, now })
  registerApiKeyRoutes(app, { db, now, consume })
  registerPartnerRoutes(app, { db, now, consume })
  registerDisciplineRoutes(app, { db, now })
  registerAchievementRoutes(app, { db, now })
  registerGoalRoutes(app, { db, now })
  registerPriceAlertRoutes(app, { db, now })
  registerAlertRoutes(app, { db, now })
}
