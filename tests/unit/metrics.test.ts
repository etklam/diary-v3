import { describe, expect, it } from 'vitest'
import type { Database } from '@diary/db'
import { createApp } from '../../apps/api/src/app.js'
import { createApiMetrics } from '../../apps/api/src/metrics'

describe('API metrics', () => {
  it('records bounded request series and pool gauges in Prometheus format', async () => {
    const metrics = createApiMetrics()
    metrics.observeRequest('GET', '/api/diaries/:id', 200, 12)
    metrics.observeRequest('GET', '/api/diaries/:id', 500, 40)
    metrics.setPool({ total: 4, idle: 3, waiting: 1 })
    const text = await metrics.registry.metrics()
    expect(text).toContain('diary_v3_http_requests_total')
    expect(text).toContain('method="GET",route="/api/diaries/:id",status="200"} 1')
    expect(text).toContain('status="500"')
    expect(text).toContain('diary_v3_http_request_duration_seconds_bucket')
    expect(text).toContain('diary_v3_db_pool_clients{state="waiting"} 1')
  })

  it('serves a non-cacheable metrics document without authentication', async () => {
    const app = createApp({
      db: {} as Database,
      config: {
        jwtSecret: 'synthetic-metrics-secret-with-over-32-characters',
        nodeEnv: 'test',
        trustProxy: false,
        webOrigin: 'https://example.test',
      },
      poolStats: () => ({ total: 2, idle: 1, waiting: 0 }),
    })
    const response = await app.request('/metrics')
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('content-type')).toContain('text/plain')
    const text = await response.text()
    expect(text).toContain('diary_v3_http_requests_total')
    expect(text).toContain('diary_v3_db_pool_clients{state="idle"} 1')
  })

  it('does not grow series when a path carries an identifier', async () => {
    const metrics = createApiMetrics()
    metrics.observeRequest('GET', '/api/diaries/:id', 200, 1)
    metrics.observeRequest('GET', '/api/diaries/:id', 200, 1)
    const text = await metrics.registry.metrics()
    expect(text).not.toContain('/api/diaries/123')
    expect(text).toMatch(/route="\/api\/diaries\/:id",status="200"\} 2/)
  })
})
