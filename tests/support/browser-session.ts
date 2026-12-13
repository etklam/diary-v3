import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import type { AddressInfo } from 'node:net'
import { serve } from '@hono/node-server'
import type { Env, Hono } from 'hono'

type Method = 'PUT' | 'PATCH' | 'DELETE'

/** Small HTTP cookie jar for server contract tests; no browser mocks. */
export class BrowserSession {
  readonly cookies = new Map<string, string>()
  constructor(readonly baseUrl: string) {}
  async request(path: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers)
    if (this.cookies.size) headers.set('cookie', [...this.cookies].map(([key, value]) => `${key}=${value}`).join('; '))
    const response = await fetch(`${this.baseUrl}${path}`, { ...init, headers })
    for (const cookie of response.headers.getSetCookie()) {
      const pair = cookie.split(';')[0]!
      const separator = pair.indexOf('=')
      const key = pair.slice(0, separator)
      const value = pair.slice(separator + 1)
      if (value === '' || /max-age=0(?:;|$)/i.test(cookie)) this.cookies.delete(key)
      else this.cookies.set(key, value)
    }
    return response
  }
  post(path: string, body: unknown, csrf = true, extraHeaders: HeadersInit = {}) {
    const headers = new Headers(extraHeaders)
    headers.set('content-type', 'application/json')
    if (csrf && this.cookies.has('csrf-token')) headers.set('x-csrf-token', this.cookies.get('csrf-token')!)
    return this.request(path, { method: 'POST', headers, body: JSON.stringify(body) })
  }
  put(path: string, body: unknown, csrf = true, extraHeaders: HeadersInit = {}) {
    return this.mutate('PUT', path, body, csrf, extraHeaders)
  }
  patch(path: string, body: unknown, csrf = true, extraHeaders: HeadersInit = {}) {
    return this.mutate('PATCH', path, body, csrf, extraHeaders)
  }
  delete(path: string, body?: unknown, csrf = true, extraHeaders: HeadersInit = {}) {
    return this.mutate('DELETE', path, body, csrf, extraHeaders)
  }
  private mutate(method: Method, path: string, body: unknown, csrf: boolean, extraHeaders: HeadersInit) {
    const headers = new Headers(extraHeaders)
    if (body !== undefined) headers.set('content-type', 'application/json')
    if (csrf && this.cookies.has('csrf-token')) headers.set('x-csrf-token', this.cookies.get('csrf-token')!)
    return this.request(path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
  }
}

/**
 * Start an ephemeral loopback server for an already-built Hono app. Tests that
 * need the app's fetch handler without repeating listen/address bookkeeping use
 * this; `close` waits for the socket to actually close.
 */
export async function createTestServer<E extends Env>(app: Hono<E>) {
  const server = serve({ fetch: app.fetch, hostname: '127.0.0.1', port: 0 })
  await once(server, 'listening')
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  return {
    baseUrl,
    close: async () => {
      server.close()
      await once(server, 'close')
    },
  }
}

/** Register and sign in a synthetic account, returning the session and identity. */
export async function registerAndLogin(
  session: BrowserSession,
  email = `${randomUUID()}@example.test`,
  password = 'test-password-123',
) {
  const registered = await session.post('/api/auth/register', { email, password, name: 'Test investor' })
  if (registered.status !== 200) throw new Error(`register failed with status ${registered.status}`)
  const loggedIn = await session.post('/api/auth/login', { email, password })
  if (loggedIn.status !== 200) throw new Error(`login failed with status ${loggedIn.status}`)
  const me = await session.request('/api/auth/me')
  if (me.status !== 200) throw new Error(`session check failed with status ${me.status}`)
  return { email, password, response: loggedIn }
}
