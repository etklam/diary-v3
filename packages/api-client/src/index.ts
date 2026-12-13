import createClient from 'openapi-fetch'
import type { paths } from './generated.js'

export type ClientOptions = {
  baseUrl?: string
  fetch?: typeof globalThis.fetch
  getAccessToken?: () => string | null | Promise<string | null>
  /** Cookie access may need an async bootstrap when no CSRF cookie is present yet. */
  getCsrfToken?: () => string | null | Promise<string | null>
}

/** Standard fetch transport; storage and browser cookie access belong to the caller. */
export function createApiClient(options: ClientOptions = {}) {
  const client = createClient<paths>({
    baseUrl: options.baseUrl ?? '',
    fetch: options.fetch,
    credentials: 'same-origin',
  })
  client.use({
    async onRequest({ request }) {
      const accessToken = await options.getAccessToken?.()
      if (accessToken) request.headers.set('Authorization', `Bearer ${accessToken}`)
      if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
        const csrfToken = await options.getCsrfToken?.()
        if (csrfToken) request.headers.set('x-csrf-token', csrfToken)
      }
      return request
    },
  })
  return client
}

export type { components, operations, paths } from './generated.js'

export { createNativeSession } from './native-session.js'
export { NativeSessionError } from './native-session.js'
export type { NativeSessionErrorDetail, NativeSessionOptions, NativeSessionStorage } from './native-session.js'

export { createWebSession, NO_AUTOMATIC_SESSION_RETRY_HEADER } from './web-session.js'
export type { WebSessionOptions } from './web-session.js'
