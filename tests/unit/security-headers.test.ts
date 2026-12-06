import { describe, expect, it } from 'vitest'
import { applySecurityHeaders, contentSecurityPolicy } from '../../apps/web/app/security-headers'

describe('web document security headers', () => {
  it('emits a nonce-based script policy with no object, base or form escape hatches', () => {
    const csp = contentSecurityPolicy('synthetic-nonce')
    expect(csp).toContain("default-src 'self'")
    expect(csp).toContain("base-uri 'self'")
    expect(csp).toContain("object-src 'none'")
    expect(csp).toContain("frame-ancestors 'self'")
    expect(csp).toContain("form-action 'self'")
    expect(csp).toContain("connect-src 'self'")
    expect(csp).not.toContain('wss:')
    expect(csp).not.toContain(' ws:')
    expect(csp).toContain("script-src 'self' 'nonce-synthetic-nonce'")
    expect(csp).not.toContain("script-src 'self' 'unsafe-inline'")
    expect(csp).not.toContain('upgrade-insecure-requests')
    expect(contentSecurityPolicy('nonce', { upgradeInsecureRequests: true })).toContain('upgrade-insecure-requests')
    expect(contentSecurityPolicy('nonce', { allowInsecureWebSocket: true })).toContain("connect-src 'self' ws:")
  })

  it('sets transport and permission controls without overwriting route-owned values', () => {
    const headers = new Headers({ 'Referrer-Policy': 'no-referrer' })
    applySecurityHeaders(headers, 'nonce')
    expect(headers.get('Referrer-Policy')).toBe('no-referrer')
    expect(headers.get('Strict-Transport-Security')).toBe('max-age=31536000; includeSubDomains')
    expect(headers.get('Permissions-Policy')).toContain('microphone=(self)')
    expect(headers.get('Permissions-Policy')).toContain('geolocation=()')
    expect(headers.get('X-Content-Type-Options')).toBe('nosniff')
    expect(headers.get('X-Frame-Options')).toBe('SAMEORIGIN')
  })
})
