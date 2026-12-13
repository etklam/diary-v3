import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { disposeTestDatabaseTemplates, provisionTestDatabase } from '../support/database'

interface QueryRecord {
  sql: string
  params?: unknown[]
}

interface FakePoolApi {
  connectionString: string
  queries: QueryRecord[]
  ended: boolean
  query(sql: string, params?: unknown[]): Promise<{ rows: Array<Record<string, unknown>> }>
  end(): Promise<void>
}

const mocks = vi.hoisted(() => {
  const state = {
    pools: [] as FakePoolApi[],
    plainCreates: [] as string[],
    cloneCreates: [] as Array<{ name: string; template: string }>,
    dropped: [] as string[],
    handles: [] as Array<{ url: string; pool: FakePoolApi }>,
    migrateCalls: [] as Array<{ migrationsFolder?: string }>,
    templateName: null as string | null,
    /** Counts the fake `pg_stat_activity` reports for the template, in order. */
    templatePolls: [] as number[],
    templatePollCount: 0,
    cloneInFlight: 0,
    maxCloneInFlight: 0,
  }

  class FakePool implements FakePoolApi {
    connectionString: string
    queries: QueryRecord[] = []
    ended = false
    constructor(options: { connectionString?: string } = {}) {
      this.connectionString = options.connectionString ?? ''
      state.pools.push(this)
    }
    async query(sql: string, params?: unknown[]) {
      this.queries.push({ sql, params })
      const clone = /^CREATE DATABASE "([^"]+)" TEMPLATE "([^"]+)"$/.exec(sql)
      if (clone) {
        state.cloneCreates.push({ name: clone[1]!, template: clone[2]! })
        state.cloneInFlight += 1
        state.maxCloneInFlight = Math.max(state.maxCloneInFlight, state.cloneInFlight)
        await new Promise(resolve => setTimeout(resolve, 5))
        state.cloneInFlight -= 1
        return { rows: [] }
      }
      const create = /^CREATE DATABASE "([^"]+)"$/.exec(sql)
      if (create) {
        state.plainCreates.push(create[1]!)
        state.templateName = create[1]!
        return { rows: [] }
      }
      if (sql.startsWith('DROP DATABASE')) {
        const drop = /DROP DATABASE IF EXISTS "([^"]+)"/.exec(sql)
        if (drop) state.dropped.push(drop[1]!)
        return { rows: [] }
      }
      if (sql.startsWith('SELECT count(*)')) {
        if (params?.[0] === state.templateName) {
          state.templatePollCount += 1
          const count = state.templatePolls.length ? state.templatePolls.shift()! : 0
          return { rows: [{ count }] }
        }
        return { rows: [{ count: 0 }] }
      }
      return { rows: [] }
    }
    async end() {
      this.ended = true
    }
  }

  return { state, FakePool }
})

vi.mock('pg', () => ({ default: { Pool: mocks.FakePool }, Pool: mocks.FakePool }))
vi.mock('@diary/db', () => ({
  createDatabase: (url: string) => {
    const pool = new mocks.FakePool({ connectionString: url })
    mocks.state.handles.push({ url, pool })
    return { db: { url }, pool }
  },
  migrateDatabase: async (_db: unknown, options: { migrationsFolder?: string }) => {
    mocks.state.migrateCalls.push(options)
  },
}))

const basePath = () => new URL(process.env.DATABASE_URL ?? 'postgresql://diary:diary_local@127.0.0.1:55433/diary_v3')

function resetState() {
  mocks.state.pools.length = 0
  mocks.state.plainCreates.length = 0
  mocks.state.cloneCreates.length = 0
  mocks.state.dropped.length = 0
  mocks.state.handles.length = 0
  mocks.state.migrateCalls.length = 0
  mocks.state.templateName = null
  mocks.state.templatePolls.length = 0
  mocks.state.templatePollCount = 0
  mocks.state.cloneInFlight = 0
  mocks.state.maxCloneInFlight = 0
}

const templateCreations = () => mocks.state.plainCreates.filter(name => name.startsWith('diary_v3_tmpl_'))

beforeEach(() => resetState())
afterEach(async () => {
  await disposeTestDatabaseTemplates()
  resetState()
})

describe('test database templates', () => {
  it('migrates one template and clones it for later databases', async () => {
    const first = await provisionTestDatabase('tmpl_reuse')
    const second = await provisionTestDatabase('tmpl_reuse')

    expect(templateCreations()).toHaveLength(1)
    expect(mocks.state.cloneCreates).toHaveLength(2)
    const template = mocks.state.cloneCreates[0]!.template
    expect(mocks.state.cloneCreates.every(clone => clone.template === template)).toBe(true)
    // The template migrated once; clones reuse that schema without replaying it.
    expect(mocks.state.migrateCalls).toHaveLength(1)
    expect(first.url).toContain('tmpl_reuse_')
    expect(second.url).toContain('tmpl_reuse_')

    await first.dispose()
    await second.dispose()
  })

  it('connects the admin pool to the maintenance database, never the template', async () => {
    const database = await provisionTestDatabase('tmpl_admin')
    const template = mocks.state.templateName
    expect(template).toBeTruthy()

    const handlePools = new Set(mocks.state.handles.map(handle => handle.pool))
    for (const pool of mocks.state.pools.filter(pool => !handlePools.has(pool))) {
      const path = new URL(pool.connectionString).pathname
      expect(path).toBe(basePath().pathname)
      expect(path).not.toContain(template!)
    }
    await database.dispose()
  })

  it('serializes concurrent clones of one template', async () => {
    const databases = await Promise.all(
      Array.from({ length: 4 }, (_, index) => provisionTestDatabase(`tmpl_serial_${index}`)),
    )
    expect(templateCreations()).toHaveLength(1)
    expect(mocks.state.cloneCreates).toHaveLength(4)
    expect(mocks.state.maxCloneInFlight).toBe(1)
    await Promise.all(databases.map(database => database.dispose()))
  })

  it('waits for the template pool to disconnect before cloning', async () => {
    mocks.state.templatePolls = [2, 1, 0]
    const database = await provisionTestDatabase('tmpl_wait')

    expect(mocks.state.templatePollCount).toBe(3)
    const templateHandle = mocks.state.handles.find(handle => handle.url.includes(mocks.state.templateName!))
    expect(templateHandle?.pool.ended).toBe(true)
    await database.dispose()
  })

  it('migrates a fresh database when a custom migrations folder is supplied', async () => {
    const database = await provisionTestDatabase('tmpl_custom', '/tmp/historical-migrations')

    expect(templateCreations()).toHaveLength(0)
    expect(mocks.state.cloneCreates).toHaveLength(0)
    expect(mocks.state.migrateCalls).toHaveLength(1)
    expect(mocks.state.migrateCalls[0]).toMatchObject({ migrationsFolder: '/tmp/historical-migrations' })
    expect(mocks.state.plainCreates).toHaveLength(1)
    await database.dispose()
  })

  it('drops templates on disposal and starts a fresh one afterwards', async () => {
    const first = await provisionTestDatabase('tmpl_dispose')
    const template = mocks.state.templateName!
    await disposeTestDatabaseTemplates()

    expect(mocks.state.dropped).toContain(template)
    const templatePool = mocks.state.pools.find(pool =>
      pool.queries.some(query => query.sql === `CREATE DATABASE "${template}"`),
    )
    expect(templatePool?.ended).toBe(true)

    await first.dispose()
    mocks.state.templateName = null
    const second = await provisionTestDatabase('tmpl_dispose_again')
    expect(templateCreations()).toHaveLength(2)
    expect(mocks.state.templateName).not.toBe(template)
    await second.dispose()
  })
})
