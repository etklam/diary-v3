/**
 * Shared server-side API addressing for public article routes. API_ORIGIN lets
 * the SSR process reach the API directly; otherwise the request origin is used.
 */
export function apiUrl(request: Request, path: string) {
  const origin =
    typeof window === 'undefined' && typeof process !== 'undefined' && process.env.API_ORIGIN
      ? process.env.API_ORIGIN
      : new URL(request.url).origin
  return `${origin}${path}`
}

export function articleRequestInit(request: Request): RequestInit {
  const headers = new Headers()
  // SSR requests must carry the browser session to the API. Preserve explicit
  // credentials when supplied so the API can apply its fail-closed rules.
  for (const name of ['cookie', 'authorization', 'x-api-key']) {
    const value = request.headers.get(name)
    if (value !== null) headers.set(name, value)
  }
  return { cache: 'no-store', credentials: 'same-origin', headers }
}
