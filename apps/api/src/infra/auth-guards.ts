import { serializedIdSchema } from '@diary/contracts'
import { users, type Database, type DatabaseTx } from '@diary/db'
import { eq } from 'drizzle-orm'
import type { Context } from 'hono'
import { fail, validationError, type AppEnv } from '../app-context.js'
import type { SessionUser } from '../auth-session.js'

/**
 * Shared route guards.
 *
 * `authenticateAccess` (see `auth-session.ts`) reloads the account row from
 * PostgreSQL on every request, so `c.get('user')` already carries the current
 * role. `requireAdmin` therefore trusts that session snapshot; admin surfaces
 * that must not race a role downgrade call `requireAdminFresh` (boundary
 * re-read) or `assertAdminInTx` (re-verify inside the write transaction).
 */

export function requireUser(c: Context<AppEnv>): SessionUser {
  const user = c.get('user')
  if (!user) fail(401, 'AUTH_UNAUTHORIZED', 'Authentication required')
  return user
}

export function requireAdmin(c: Context<AppEnv>): SessionUser {
  const user = requireUser(c)
  if (user.role !== 'ADMIN') fail(403, 'AUTH_FORBIDDEN', 'Admin access required')
  return user
}

export function requireUserId(c: Context<AppEnv>): bigint {
  return BigInt(requireUser(c).id)
}

export function requireAdminId(c: Context<AppEnv>): bigint {
  return BigInt(requireAdmin(c).id)
}

/**
 * Admin boundary guard that re-reads `users.role` before the handler runs.
 *
 * Authentication already reloads the account at the start of the request, but
 * a role downgrade committed between that read and this handler must still
 * revoke the request. Admin route groups use this instead of `requireAdminId`
 * so a destructive handler never acts on a stale role snapshot; transactions
 * may additionally call `assertAdminInTx` to re-verify under their own read.
 */
export async function requireAdminFresh(c: Context<AppEnv>, db: Pick<Database, 'select'>): Promise<bigint> {
  const user = requireUser(c)
  const [current] = await db
    .select({ id: users.id, role: users.role })
    .from(users)
    .where(eq(users.id, BigInt(user.id)))
    .limit(1)
  if (!current) fail(401, 'AUTH_UNAUTHORIZED', 'Authentication required')
  if (current.role !== 'ADMIN') fail(403, 'AUTH_FORBIDDEN', 'Admin access required')
  return current.id
}

/** Parse a serialized id path/query parameter or fail with a validation error. */
export function requireSerializedId(value: string | undefined): bigint {
  const parsed = serializedIdSchema.safeParse(value ?? '')
  if (!parsed.success) validationError(parsed.error)
  return BigInt(parsed.data)
}

export function requireIdParam(c: Context<AppEnv>, param = 'id'): bigint {
  return requireSerializedId(c.req.param(param))
}

/** The common `(userId, resourceId)` pair derived from the session and `:id`. */
export function requireOwnerAndId(c: Context<AppEnv>, param = 'id'): { userId: bigint; id: bigint } {
  return { userId: requireUserId(c), id: requireIdParam(c, param) }
}

/**
 * Re-verify the admin role inside a transaction that locks or otherwise reads
 * `users`, so a role change committed after the request authenticated cannot
 * be bypassed. Callers pass the transaction handle and the acting user id.
 */
export async function assertAdminInTx(tx: Pick<DatabaseTx, 'select'>, userId: bigint): Promise<void> {
  const [actor] = await tx.select({ role: users.role }).from(users).where(eq(users.id, userId)).limit(1)
  if (!actor) fail(401, 'AUTH_UNAUTHORIZED', 'Authentication required')
  if (actor.role !== 'ADMIN') fail(403, 'AUTH_FORBIDDEN', 'Admin access required')
}
