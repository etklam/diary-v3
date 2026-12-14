import { describe, expect, it } from 'vitest'
import { Hono } from 'hono'
import { ApiError, type AppEnv } from '../../apps/api/src/app-context.js'
import {
  assertAdminInTx,
  requireAdmin,
  requireAdminFresh,
  requireOwnerAndId,
  requireUser,
  requireUserId,
} from '../../apps/api/src/infra/auth-guards.js'

function appWithUser(user?: AppEnv['Variables']['user']) {
  const app = new Hono<AppEnv>()
  app.use('*', async (context, next) => {
    if (user) context.set('user', user)
    await next()
  })
  app.onError((error, context) => {
    if (error instanceof ApiError) return context.json({ code: error.code }, error.statusCode as 400)
    return context.json({ code: 'SYS_INTERNAL_ERROR' }, 500)
  })
  return app
}

const user = { id: '42', email: 'synthetic@example.test', role: 'USER' as const, tokenVersion: 1 }
const admin = { ...user, role: 'ADMIN' as const }

describe('infra auth guards', () => {
  it('returns the authenticated session user and owner id', async () => {
    const app = appWithUser(user)
    app.get('/api/whoami', context =>
      context.json({ id: requireUser(context).id, owner: String(requireUserId(context)) }),
    )
    const response = await app.request('/api/whoami')
    expect(await response.json()).toEqual({ id: '42', owner: '42' })
  })

  it('rejects an anonymous request', async () => {
    const app = appWithUser()
    app.get('/api/whoami', context => context.json({ id: requireUser(context).id }))
    const response = await app.request('/api/whoami')
    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({ code: 'AUTH_UNAUTHORIZED' })
  })

  it('allows an admin and rejects a non-admin role', async () => {
    const allowed = appWithUser(admin)
    allowed.get('/api/admin', context => context.json({ id: requireAdmin(context).id }))
    expect(await (await allowed.request('/api/admin')).json()).toEqual({ id: '42' })

    const denied = appWithUser(user)
    denied.get('/api/admin', context => context.json({ id: requireAdmin(context).id }))
    const response = await denied.request('/api/admin')
    expect(response.status).toBe(403)
    expect(await response.json()).toEqual({ code: 'AUTH_FORBIDDEN' })
  })

  it('parses the owner and resource id pair', async () => {
    const app = appWithUser(user)
    app.get('/api/resource/:id', context => {
      const owner = requireOwnerAndId(context)
      return context.json({ userId: String(owner.userId), id: String(owner.id) })
    })
    expect(await (await app.request('/api/resource/7')).json()).toEqual({ userId: '42', id: '7' })
    expect((await app.request('/api/resource/not-an-id')).status).toBe(400)
  })

  it('re-verifies the admin role inside a transaction', async () => {
    const txWith = (role: 'USER' | 'ADMIN') =>
      ({
        select: () => ({
          from: () => ({
            where: () => ({ limit: async () => [{ role }] }),
          }),
        }),
      }) as never
    await expect(assertAdminInTx(txWith('ADMIN'), 1n)).resolves.toBeUndefined()
    await expect(assertAdminInTx(txWith('USER'), 1n)).rejects.toMatchObject({ code: 'AUTH_FORBIDDEN' })
  })

  it('re-reads the role at the admin boundary', async () => {
    const app = appWithUser(admin)
    app.get('/api/admin/fresh', async context =>
      context.json({ id: String(await requireAdminFresh(context, dbReturning({ id: 42n, role: 'ADMIN' }))) }),
    )
    expect(await (await app.request('/api/admin/fresh')).json()).toEqual({ id: '42' })
  })

  it('rejects a session downgraded after authentication', async () => {
    const app = appWithUser(admin)
    app.get('/api/admin/fresh', async context => {
      await requireAdminFresh(context, dbReturning({ id: 42n, role: 'USER' }))
      return context.json({ ok: true })
    })
    const response = await app.request('/api/admin/fresh')
    expect(response.status).toBe(403)
    expect(await response.json()).toEqual({ code: 'AUTH_FORBIDDEN' })
  })

  it('rejects a boundary check when the account row is gone', async () => {
    const app = appWithUser(admin)
    app.get('/api/admin/fresh', async context => {
      await requireAdminFresh(context, dbReturning(undefined))
      return context.json({ ok: true })
    })
    const response = await app.request('/api/admin/fresh')
    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({ code: 'AUTH_UNAUTHORIZED' })
  })
})

function dbReturning(row?: { id: bigint; role: 'USER' | 'ADMIN' }) {
  return {
    select: () => ({
      from: () => ({
        where: () => ({ limit: async () => (row ? [row] : []) }),
      }),
    }),
  } as never
}
