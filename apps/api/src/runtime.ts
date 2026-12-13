import { createPriceAlertChecker } from './price-alert-checker.js'
import { createMarketData, createYahooUpstream } from './market-data/index.js'
import { createServer } from 'node:http'
import { getRequestListener } from '@hono/node-server'
import { fail } from './app-context.js'
import { createApp, type AppDependencies } from './app.js'
import { createAuthSessionService, purgeExpiredRefreshTokens } from './auth-session.js'
import { dismissDiaryAlert } from './alerts.js'
import { createSocketServer } from './socket-server.js'
import { createAlertPusher, findUpcomingAlerts } from './alert-pusher.js'
import { createMemoryRateLimitRuntime } from './rate-limit/index.js'
/** One HTTP listener and foreground reminder timer per API process. */
export function createApiRuntime(dependencies: Omit<AppDependencies, 'onAccountRevoked'>) {
  const { db, config } = dependencies
  // Shared with `createApp`, so credential/session errors must throw `ApiError`
  // via `fail` rather than bare `Error` (which HTTP error mapping turns into 500).
  const auth =
    dependencies.auth ??
    createAuthSessionService({
      db,
      jwtSecret: config.jwtSecret,
      now: dependencies.now,
      randomUUID: dependencies.randomUUID,
      fail,
    })
  const marketData =
    dependencies.marketData ?? createMarketData({ upstream: createYahooUpstream(), now: dependencies.now })
  const rateLimiter = dependencies.rateLimiter ?? createMemoryRateLimitRuntime()
  const lifecycle = { shuttingDown: false }
  const app = createApp({
    ...dependencies,
    auth,
    marketData,
    rateLimiter,
    shuttingDown: () => lifecycle.shuttingDown,
    onAccountRevoked: userId => sockets.revokeUser(userId),
  })
  const server = createServer(getRequestListener(app.fetch))
  const sockets = createSocketServer(server, {
    webOrigin: config.webOrigin,
    production: config.nodeEnv === 'production',
    authenticate: auth.authenticateSocketAccess,
    now: dependencies.now,
    dismiss: async (userId, alertId) => {
      if (!(await dismissDiaryAlert(db, BigInt(userId), BigInt(alertId)))) throw new Error('Alert not found')
    },
  })
  const pusher = createAlertPusher({
    findUpcoming: (start, end) => findUpcomingAlerts(db, start, end),
    emitToUser: sockets.emitToUser,
    now: dependencies.now,
    log: (context, result, error) => {
      if (result === 'failed')
        (dependencies.logger ?? console).error('Reminder push failed', {
          ...context,
          result,
          error: error instanceof Error ? error.name : 'Unknown',
        })
      else console.info(JSON.stringify({ ...context, result }))
    },
  })
  const priceChecker = createPriceAlertChecker({
    db,
    now: dependencies.now,
    quote: async (symbol, needsHistory) => {
      // A trigger must be based on a fresh provider read; a cached quote would
      // keep firing through an outage. Daily history, by contrast, changes once
      // per session, so the cache is correct there.
      const quote = await marketData.quote(symbol, true)
      // A fallback cached price is useful for reading, not for a new trigger.
      if (quote.source === 'stale') return null
      let historicalCloses
      if (needsHistory) {
        try {
          const history = await marketData.historical(symbol, '1y', false)
          historicalCloses = history.source === 'stale' ? null : history.data
        } catch {
          historicalCloses = null
        }
      }
      return { currentPrice: quote.data.regularMarketPrice, previousClose: quote.data.previousClose, historicalCloses }
    },
    emit: (userId, payload) => {
      sockets.emitToUser(userId, 'price-alert:triggered', payload)
    },
    log: (context, error) =>
      (dependencies.logger ?? console).error('Price reminder check failed', {
        ...context,
        error: error instanceof Error ? error.name : 'Unknown',
      }),
  })
  // Refresh rows are otherwise only removed one account at a time; native
  // rotation adds a row per refresh, so they need a periodic sweep.
  const purge = () => {
    void purgeExpiredRefreshTokens(db, dependencies.now?.() ?? new Date()).catch(() => undefined)
  }
  purge()
  const purgeTimer = setInterval(purge, 6 * 60 * 60_000)
  purgeTimer.unref?.()

  let closing: Promise<void> | undefined
  function close() {
    closing ??= (async () => {
      lifecycle.shuttingDown = true
      clearInterval(purgeTimer)
      // Start closing the listener (socket.io closes the HTTP server) before
      // market/timers/rate-limit teardown, so new requests stop being accepted
      // while existing ones drain. A bounded deadline keeps a held connection
      // from blocking the process past the orchestrator's grace period.
      const stopping = Promise.all([pusher.stop(), priceChecker.stop()])
      const closeSockets = sockets.close()
      const deadline = new Promise<void>(resolve => {
        const timer = setTimeout(resolve, 20_000)
        timer.unref?.()
      })
      await Promise.race([Promise.all([closeSockets, marketData.close(), stopping, rateLimiter.close()]), deadline])
    })()
    return closing
  }
  return { app, server, sockets, pusher, priceChecker, close }
}
