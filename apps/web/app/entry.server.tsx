import { randomBytes } from 'node:crypto'
import { renderToString } from 'react-dom/server'
import { ServerRouter, type EntryContext } from 'react-router'
import { CspNonceContext } from './csp-nonce'
import { addScriptNonce, applySecurityHeaders } from './security-headers'
import { canonicalOrigin } from './site-origin'

const direction =
  '<!-- THESIS: Keep original decisions and later evidence legible. OWN-WORLD: Cold white, ink green, flat agenda rows, system sans. STORY: Record today, revisit later. FIRST VIEWPORT: 216px navigation, task heading, one writing action; narrow screens stack. FORM: Decision agenda, candidate 4, seed 4587f8b7. FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance -->'
function createNonce(): string {
  return randomBytes(16).toString('base64')
}

/**
 * The ingress serves the apex and the `www.` host from the same backend, so
 * without this the two hosts are separate sites: cookies are host-only, which
 * splits one account into two sessions, and every page self-canonicalizes into
 * duplicate search index entries.
 *
 * The redirect is keyed on the hostname alone. TLS terminates at the ingress,
 * so the scheme this process observes is always `http` and comparing origins
 * would redirect to itself forever. Redirecting the document is enough: the
 * app never runs on `www.`, so its API, data, and asset requests never
 * originate there either.
 */
function canonicalHostRedirect(request: Request): Response | undefined {
  const url = new URL(request.url)
  if (!url.hostname.startsWith('www.') || url.hostname.length <= 4) return undefined
  const origin = canonicalOrigin(request.url)
  if (!origin) return undefined
  return new Response(null, {
    status: 301,
    headers: { Location: `${origin}${url.pathname}${url.search}`, 'Cache-Control': 'public, max-age=3600' },
  })
}

export default function handleRequest(
  request: Request,
  status: number,
  headers: Headers,
  context: EntryContext,
): Promise<Response> | Response {
  const redirect = canonicalHostRedirect(request)
  if (redirect) return redirect
  const nonce = createNonce()
  applySecurityHeaders(headers, nonce, {
    upgradeInsecureRequests: process.env.NODE_ENV === 'production',
    allowInsecureWebSocket: process.env.NODE_ENV !== 'production',
  })
  if (request.method === 'HEAD') return new Response(null, { status, headers })
  try {
    // React Router and React emit a few internal inline scripts without a
    // nonce even when one is supplied. Rendering the document in one pass lets
    // the response stamp the same nonce on every script tag, keeping the strict
    // `script-src` policy complete; the document is small enough to buffer.
    const html = renderToString(
      <CspNonceContext.Provider value={nonce}>
        <ServerRouter context={context} url={request.url} nonce={nonce} />
      </CspNonceContext.Provider>,
    )
    headers.set('Content-Type', 'text/html; charset=utf-8')
    const document = `<!DOCTYPE html>${addScriptNonce(html, nonce).replace('<body>', `<body>${direction}`)}`
    return new Response(document, { status, headers })
  } catch (error) {
    console.error(error)
    throw error
  }
}
