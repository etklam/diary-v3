import { Counter, Gauge, Histogram, Registry } from 'prom-client'

/**
 * Application metrics for the single API process. Labels are deliberately
 * bounded: the route label is Hono's matched route pattern, never the request
 * path, so identifiers cannot create unbounded series.
 */
export interface ApiMetrics {
  registry: Registry
  observeRequest(method: string, route: string, status: number, durationMs: number): void
  setPool(stats: { total: number; idle: number; waiting: number }): void
}

export function createApiMetrics(): ApiMetrics {
  const registry = new Registry()
  const requests = new Counter({
    name: 'diary_v3_http_requests_total',
    help: 'HTTP requests handled by the API, by method, matched route and status.',
    labelNames: ['method', 'route', 'status'] as const,
    registers: [registry],
  })
  const duration = new Histogram({
    name: 'diary_v3_http_request_duration_seconds',
    help: 'API request duration in seconds, by method, matched route and status.',
    labelNames: ['method', 'route', 'status'] as const,
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
    registers: [registry],
  })
  const poolTotal = new Gauge({
    name: 'diary_v3_db_pool_clients',
    help: 'PostgreSQL pool clients by state.',
    labelNames: ['state'] as const,
    registers: [registry],
  })

  return {
    registry,
    observeRequest(method, route, status, durationMs) {
      const labels = { method, route, status: String(status) }
      requests.inc(labels)
      duration.observe(labels, durationMs / 1000)
    },
    setPool(stats) {
      poolTotal.set({ state: 'total' }, stats.total)
      poolTotal.set({ state: 'idle' }, stats.idle)
      poolTotal.set({ state: 'waiting' }, stats.waiting)
    },
  }
}
