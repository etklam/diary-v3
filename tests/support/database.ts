import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { createDatabase, migrateDatabase } from '@diary/db'
import { diaryExcerpt } from '@diary/domain'

/**
 * Per-process migrated template databases, keyed by maintenance URL.
 *
 * Integration suites each provision their own database. Replaying the full
 * migration set into every one of them dominates a run, so the first provision
 * migrates a template once and later provisions clone it with
 * `CREATE DATABASE ... TEMPLATE`. PostgreSQL refuses a clone while the template
 * has sessions attached, so the template is only marked ready after its pool
 * has closed and `pg_stat_activity` reports zero connections; clones are also
 * serialized per template.
 *
 * Admin pools are deliberately short-lived: a pool left open for the template's
 * lifetime would keep the worker's event loop alive and prevent `beforeExit`
 * cleanup. Each phase opens a pool against the base maintenance database, never
 * the template itself.
 */
interface TemplateEntry {
  name: string
  maintenance: string
  ready: Promise<void>
  /** Promise-chain mutex; PostgreSQL rejects concurrent clones of one template. */
  cloneTail: Promise<void>
}

const templates = new Map<string, TemplateEntry>()
let cleanupRegistered = false

function maintenanceUrl() {
  const url = new URL(process.env.DATABASE_URL ?? 'postgresql://diary:diary_local@127.0.0.1:55433/diary_v3')
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
    throw new Error('Tests require a local disposable PostgreSQL server')
  return url
}

/** Poll until PostgreSQL reports no sessions attached to `database`. */
async function waitForNoConnections(admin: pg.Pool, database: string, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs
  while (true) {
    const active = await admin.query<{ count: number }>(
      'SELECT count(*)::int AS count FROM pg_stat_activity WHERE datname = $1',
      [database],
    )
    if (active.rows[0]?.count === 0) return
    if (Date.now() >= deadline)
      throw new Error('Test database connections did not close; database retained for diagnosis')
    await new Promise(resolve => setTimeout(resolve, 10))
  }
}

function serializeClone<T>(entry: TemplateEntry, task: () => Promise<T>) {
  const result = entry.cloneTail.then(task, task)
  entry.cloneTail = result.then(
    () => undefined,
    () => undefined,
  )
  return result
}

async function initializeTemplate(entry: TemplateEntry) {
  const admin = new pg.Pool({ connectionString: entry.maintenance })
  let created = false
  try {
    await admin.query(`CREATE DATABASE "${entry.name}"`)
    created = true
    const templateUrl = new URL(entry.maintenance)
    templateUrl.pathname = `/${entry.name}`
    const templateDb = createDatabase(templateUrl.toString())
    try {
      await migrateDatabase(templateDb.db, { diaryExcerpt })
    } finally {
      // pg_pool.end resolves just before PostgreSQL closes the backend socket,
      // so wait for pg_stat_activity to observe the disconnect before clones.
      await templateDb.pool.end()
    }
    await waitForNoConnections(admin, entry.name)
  } catch (error) {
    if (created) await admin.query(`DROP DATABASE IF EXISTS "${entry.name}"`).catch(() => {})
    throw error
  } finally {
    await admin.end().catch(() => {})
  }
}

function ensureTemplate(maintenance: URL) {
  const key = maintenance.toString()
  const existing = templates.get(key)
  if (existing) return existing

  const entry: TemplateEntry = {
    name: `diary_v3_tmpl_${process.pid}_${randomUUID().replaceAll('-', '').slice(0, 8)}`,
    maintenance: key,
    ready: Promise.resolve(),
    cloneTail: Promise.resolve(),
  }
  entry.ready = initializeTemplate(entry).catch(error => {
    templates.delete(key)
    throw error
  })
  templates.set(key, entry)
  registerProcessCleanup()
  return entry
}

function registerProcessCleanup() {
  if (cleanupRegistered) return
  cleanupRegistered = true
  process.once('beforeExit', () => {
    void disposeTestDatabaseTemplates().catch(() => {})
  })
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      void disposeTestDatabaseTemplates()
        .catch(() => {})
        .finally(() => {
          // `once` already removed this listener, so re-raising restores the
          // default signal disposition instead of overriding the runner.
          process.kill(process.pid, signal)
        })
    })
  }
}

/**
 * Drop every template database created by this process. Exported so a suite
 * can release them deterministically; process exit signals call it as a
 * best-effort fallback.
 */
export async function disposeTestDatabaseTemplates() {
  const entries = [...templates.values()]
  templates.clear()
  await Promise.all(
    entries.map(async entry => {
      const admin = new pg.Pool({ connectionString: entry.maintenance })
      try {
        await entry.ready.catch(() => {})
        await waitForNoConnections(admin, entry.name).catch(() => {})
        await admin.query(`DROP DATABASE IF EXISTS "${entry.name}"`)
      } catch {
        // Best effort: the template is disposable even if the server is gone.
      } finally {
        await admin.end().catch(() => {})
      }
    }),
  )
}

/** A fresh local database per suite; never reset or truncate an existing database. */
export async function provisionTestDatabase(prefix = 'diary_v3_test', migrationsFolder?: string) {
  if (!/^[a-z][a-z0-9_]{0,25}$/.test(prefix)) throw new Error('Invalid test database prefix')
  const name = `${prefix}_${randomUUID().replaceAll('-', '')}`
  const maintenance = maintenanceUrl()
  const admin = new pg.Pool({ connectionString: maintenance.toString() })
  let adminEnded = false
  const endAdmin = async () => {
    if (adminEnded) return
    adminEnded = true
    await admin.end()
  }
  try {
    if (migrationsFolder === undefined) {
      const template = ensureTemplate(maintenance)
      await template.ready
      await serializeClone(template, () => admin.query(`CREATE DATABASE "${name}" TEMPLATE "${template.name}"`))
    } else {
      // Custom migration folders describe a different schema history; they
      // cannot use the shared latest template and migrate their own database.
      await admin.query(`CREATE DATABASE "${name}"`)
    }
  } catch (error) {
    await endAdmin()
    throw error
  }

  const url = new URL(maintenance)
  url.pathname = `/${name}`
  const database = createDatabase(url.toString())
  let disposed = false
  async function dispose() {
    if (disposed) return
    disposed = true
    await database.pool.end()
    try {
      await waitForNoConnections(admin, name)
      await admin.query(`DROP DATABASE IF EXISTS "${name}"`)
    } finally {
      await endAdmin()
    }
  }
  try {
    if (migrationsFolder !== undefined) await migrateDatabase(database.db, { diaryExcerpt, migrationsFolder })
  } catch (error) {
    await dispose()
    throw error
  }
  return { ...database, url: url.toString(), dispose }
}
