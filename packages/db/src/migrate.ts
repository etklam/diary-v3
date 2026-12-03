import { createDatabase, migrateDatabase } from './index.js'
import { diaryExcerpt } from '@diary/domain'

const url = process.env.DATABASE_URL
if (!url) throw new Error('DATABASE_URL is required')

// Migrations run once in a dedicated Job and may legitimately exceed the
// request-path statement timeout; keep the pool's other bounds.
const database = createDatabase(url, { statementTimeoutMs: 300_000, queryTimeoutMs: 305_000 })
try {
  await migrateDatabase(database.db, {
    migrationsFolder: process.env.MIGRATIONS_FOLDER ?? 'packages/db/migrations',
    diaryExcerpt,
  })
  console.log(JSON.stringify({ operation: 'database_migrate', status: 'ok' }))
} finally {
  await database.pool.end()
}
