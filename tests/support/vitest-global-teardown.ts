import pg from 'pg'

const TEMPLATE_NAME_RE = /^diary_v3_tmpl_([0-9]+)_[a-f0-9]+$/

/** A process exists when `kill(pid, 0)` succeeds or fails with `EPERM`. */
function ownerAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/**
 * A leftover template is safe to drop only when its owning process is gone.
 *
 * Template names embed the creating process id. A concurrently running vitest
 * process keeps its templates idle between clones, so dropping every
 * connection-less template would delete another run's clone source. Templates
 * owned by this process are always ours and may be dropped.
 */
export function shouldDropTemplate(
  name: string,
  isAlive: (pid: number) => boolean = ownerAlive,
  selfPid = process.pid,
): boolean {
  const match = TEMPLATE_NAME_RE.exec(name)
  if (!match) return false
  const pid = Number(match[1])
  if (!Number.isSafeInteger(pid) || pid <= 0) return false
  return pid === selfPid || !isAlive(pid)
}

/**
 * Vitest global teardown fallback that drops any leftover `diary_v3_tmpl_*`
 * databases created by worker processes whose async `beforeExit` cleanup did
 * not complete before exit.
 */
export async function teardown() {
  let maintenance: URL
  try {
    maintenance = new URL(process.env.DATABASE_URL ?? 'postgresql://diary:diary_local@127.0.0.1:55433/diary_v3')
  } catch {
    return
  }
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(maintenance.hostname)) return

  const admin = new pg.Pool({
    connectionString: maintenance.toString(),
    connectionTimeoutMillis: 1500,
    max: 1,
  })
  try {
    const result = await admin.query<{ datname: string }>(
      `SELECT datname
       FROM pg_database d
       WHERE datname LIKE 'diary_v3_tmpl_%'
         AND NOT EXISTS (
           SELECT 1
           FROM pg_stat_activity a
           WHERE a.datname = d.datname
             AND a.pid <> pg_backend_pid()
         )
       ORDER BY datname`,
    )
    for (const row of result.rows) {
      if (!shouldDropTemplate(row.datname)) continue
      await admin.query(`DROP DATABASE IF EXISTS "${row.datname}"`).catch(() => {})
    }
  } catch {
    // Best-effort cleanup: unit-only runs execute without PostgreSQL running.
  } finally {
    await admin.end().catch(() => {})
  }
}
