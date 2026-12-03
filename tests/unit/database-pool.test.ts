import { afterEach, describe, expect, it } from 'vitest'
import { createDatabase } from '@diary/db'

const poolEnvKeys = [
  'PG_POOL_MAX',
  'PG_CONNECTION_TIMEOUT_MS',
  'PG_IDLE_TIMEOUT_MS',
  'PG_STATEMENT_TIMEOUT_MS',
  'PG_QUERY_TIMEOUT_MS',
  'PG_APPLICATION_NAME',
] as const

const original = Object.fromEntries(poolEnvKeys.map(key => [key, process.env[key]]))

afterEach(() => {
  for (const key of poolEnvKeys) {
    const value = original[key]
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
})

describe('database pool bounds', () => {
  it('uses bounded defaults instead of pg’s unlimited waits', async () => {
    for (const key of poolEnvKeys) delete process.env[key]
    const database = createDatabase('postgresql://diary:unused@127.0.0.1:1/diary_v3')
    expect(database.pool.options.max).toBe(20)
    expect(database.pool.options.connectionTimeoutMillis).toBe(5_000)
    expect(database.pool.options.idleTimeoutMillis).toBe(30_000)
    expect(database.pool.options.statement_timeout).toBe(30_000)
    expect(database.pool.options.query_timeout).toBe(35_000)
    expect(database.pool.options.application_name).toBe('diary-v3')
    await database.pool.end()
  })

  it('accepts environment overrides for workers and long backfills', async () => {
    process.env.PG_POOL_MAX = '4'
    process.env.PG_CONNECTION_TIMEOUT_MS = '1500'
    process.env.PG_IDLE_TIMEOUT_MS = '9000'
    process.env.PG_STATEMENT_TIMEOUT_MS = '120000'
    process.env.PG_QUERY_TIMEOUT_MS = '125000'
    process.env.PG_APPLICATION_NAME = 'diary-v3-worker'
    const database = createDatabase('postgresql://diary:unused@127.0.0.1:1/diary_v3')
    expect(database.pool.options).toMatchObject({
      max: 4,
      connectionTimeoutMillis: 1_500,
      idleTimeoutMillis: 9_000,
      statement_timeout: 120_000,
      query_timeout: 125_000,
      application_name: 'diary-v3-worker',
    })
    await database.pool.end()
  })

  it('ignores invalid values rather than disabling the bound', async () => {
    process.env.PG_POOL_MAX = '0'
    process.env.PG_CONNECTION_TIMEOUT_MS = 'not-a-number'
    process.env.PG_STATEMENT_TIMEOUT_MS = '-1'
    const database = createDatabase('postgresql://diary:unused@127.0.0.1:1/diary_v3')
    expect(database.pool.options.max).toBe(20)
    expect(database.pool.options.connectionTimeoutMillis).toBe(5_000)
    expect(database.pool.options.statement_timeout).toBe(30_000)
    await database.pool.end()
  })
})
