/**
 * Document security headers. The API sets its own response headers; this
 * module owns only what Web SSR emits for a document response.
 *
 * `frame-ancestors` remains in the CSP as well as `X-Frame-Options` because the
 * CSP directive is the modern control and the header covers older agents.
 * Microphone is allowed for the same-origin speech capture in Quick Diary;
 * everything else stays disabled.
 */
export interface SecurityHeaderOptions {
  /** Only enable in production; local HTTP development must not upgrade assets. */
  upgradeInsecureRequests?: boolean
  /** Local HTTP development uses ws://; production only needs secure WebSockets. */
  allowInsecureWebSocket?: boolean
}

export function contentSecurityPolicy(nonce: string, options: SecurityHeaderOptions = {}): string {
  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'self'",
    "form-action 'self'",
    `script-src 'self' 'nonce-${nonce}'`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https:",
    "font-src 'self'",
    // 'self' already covers the same-origin WebSocket; a bare `wss:` allowed
    // exfiltration to any host if script execution were ever achieved.
    `connect-src 'self'${options.allowInsecureWebSocket ? ' ws:' : ''}`,
    "manifest-src 'self'",
    "worker-src 'self'",
    "media-src 'self'",
  ]
  if (options.upgradeInsecureRequests) directives.push('upgrade-insecure-requests')
  return directives.join('; ')
}

/**
 * React Router/React emit a few internal inline scripts without a nonce even
 * when the public `<Scripts nonce>` path is used. The document is rendered in
 * one pass, so stamping the same nonce on every script tag that lacks one keeps
 * the strict `script-src` policy complete without weakening it.
 */
export function addScriptNonce(html: string, nonce: string): string {
  return html.replace(
    /<script(?![^>]*\snonce=)([^>]*)>/gi,
    (_match, attributes: string) => `<script nonce="${nonce}"${attributes}>`,
  )
}

export function applySecurityHeaders(headers: Headers, nonce: string, options: SecurityHeaderOptions = {}): void {
  if (!headers.has('Content-Security-Policy'))
    headers.set('Content-Security-Policy', contentSecurityPolicy(nonce, options))
  if (!headers.has('X-Frame-Options')) headers.set('X-Frame-Options', 'SAMEORIGIN')
  if (!headers.has('X-Content-Type-Options')) headers.set('X-Content-Type-Options', 'nosniff')
  if (!headers.has('Referrer-Policy')) headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  if (!headers.has('Strict-Transport-Security'))
    headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
  if (!headers.has('Permissions-Policy'))
    headers.set('Permissions-Policy', 'camera=(), microphone=(self), geolocation=(), payment=(), usb=()')
}
