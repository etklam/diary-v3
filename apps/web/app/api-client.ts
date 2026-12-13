import { createApiClient } from '@diary/api-client'
import { csrfToken, sessionFetch } from './session'

let csrfBootstrap: Promise<unknown> | undefined

/**
 * Mutating requests need the CSRF cookie. When the document has no cookie yet
 * — a fresh document after a private-cache purge, for instance — a single GET
 * to the session endpoint makes the server issue one. Concurrent mutations
 * share that bootstrap instead of racing several requests for the same cookie.
 */
async function ensureCsrfToken(): Promise<string | null> {
  const current = csrfToken()
  if (current) return current
  csrfBootstrap ??= sessionFetch('/api/auth/me')
    .catch(() => undefined)
    .finally(() => {
      csrfBootstrap = undefined
    })
  await csrfBootstrap
  return csrfToken()
}

/**
 * The single typed API transport for the web app. Non-UI modules import this
 * directly; `ui.tsx` re-exports it so longstanding call sites keep working.
 */
export const api = createApiClient({ fetch: sessionFetch, getCsrfToken: ensureCsrfToken })
