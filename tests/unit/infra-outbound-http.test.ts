import { describe, expect, it, vi } from 'vitest'
import {
  createPinnedHttpsTransport,
  isPublicIpAddress,
  isPublicIpv4,
  isPublicIpv6,
  parseRetryAfterMs,
  readBoundedText,
  resolveAiEndpoint,
  validateBaseUrl,
} from '../../apps/api/src/infra/outbound-http.js'

describe('infra outbound address policy', () => {
  it.each([
    ['0.0.0.0', false],
    ['10.1.2.3', false],
    ['100.64.0.1', false],
    ['127.0.0.1', false],
    ['169.254.169.254', false],
    ['172.16.0.1', false],
    ['192.0.0.1', false],
    ['192.0.2.1', false],
    ['192.88.99.1', false],
    ['192.168.1.1', false],
    ['198.18.0.1', false],
    ['198.51.100.1', false],
    ['203.0.113.1', false],
    ['224.0.0.1', false],
    ['8.8.8.8', true],
    ['192.0.1.1', true],
  ])('classifies IPv4 %s', (address, expected) => {
    expect(isPublicIpv4(address)).toBe(expected)
    expect(isPublicIpAddress(address)).toBe(expected)
  })

  it.each([
    ['::1', false],
    ['::ffff:8.8.8.8', false],
    ['fc00::1', false],
    ['fe80::1', false],
    ['2001:db8::1', false],
    ['2001::1', false],
    ['2002:808:808::1', false],
    ['64:ff9b::a00:1', false],
    ['2001:4860::1', true],
    ['2606:4700:4700::1111', true],
  ])('classifies IPv6 %s', (address, expected) => {
    expect(isPublicIpv6(address)).toBe(expected)
    expect(isPublicIpAddress(address)).toBe(expected)
  })

  it('rejects a DNS result containing any non-public address', async () => {
    await expect(
      resolveAiEndpoint('https://api.deepseek.com', async () => [
        { address: '8.8.8.8', family: 4 },
        { address: '127.0.0.1', family: 4 },
      ]),
    ).rejects.toThrow('AI_UNSAFE_ENDPOINT')
  })

  it('validates the base URL against the allowlist', () => {
    expect(() => validateBaseUrl('http://api.deepseek.com')).toThrow()
    expect(() => validateBaseUrl('https://127.0.0.1')).toThrow()
    expect(() => validateBaseUrl('https://api.deepseek.com.evil.test')).toThrow()
    expect(validateBaseUrl('https://api.deepseek.com').href).toBe('https://api.deepseek.com/')
  })
})

describe('infra bounded response helpers', () => {
  it('reads a fetch response within the limit', async () => {
    await expect(readBoundedText(new Response('synthetic'), 64)).resolves.toBe('synthetic')
  })

  it('rejects a declared or streamed body over the limit', async () => {
    await expect(
      readBoundedText(new Response('synthetic', { headers: { 'content-length': '100' } }), 4),
    ).rejects.toThrow('Response exceeds 4 bytes')
    await expect(readBoundedText(new Response('synthetic'), 4)).rejects.toThrow('Response exceeds 4 bytes')
  })

  it('parses retry-after seconds, dates and caps', () => {
    expect(parseRetryAfterMs('3')).toBe(3_000)
    expect(parseRetryAfterMs('3', Date.now(), 1_500)).toBe(1_500)
    const now = Date.parse('2026-01-01T00:00:00Z')
    expect(parseRetryAfterMs('2026-01-01T00:00:05Z', now)).toBe(5_000)
    expect(parseRetryAfterMs('not-a-date')).toBeNull()
    expect(parseRetryAfterMs('2020-01-01T00:00:00Z', now)).toBe(0)
  })
})

describe('infra pinned HTTPS transport', () => {
  function failingTransport() {
    const fail = vi.fn((value: string) => {
      throw Object.assign(new Error(value), { kind: value })
    })
    const resolver = vi.fn(async () => ({ address: { address: '8.8.8.8', family: 4 } }))
    return { transport: createPinnedHttpsTransport({ resolveEndpoint: resolver, fail }), resolver }
  }

  it('fails pre-aborted requests without resolving DNS', async () => {
    const { transport, resolver } = failingTransport()
    await expect(
      transport({ url: new URL('https://example.test/'), signal: AbortSignal.abort() }),
    ).rejects.toMatchObject({ kind: 'timeout' })
    expect(resolver).not.toHaveBeenCalled()
  })

  it('rejects oversized request bodies before resolving DNS', async () => {
    const fail = vi.fn((value: string) => {
      throw Object.assign(new Error(value), { kind: value })
    })
    const resolver = vi.fn(async () => ({ address: { address: '8.8.8.8', family: 4 } }))
    const transport = createPinnedHttpsTransport({ resolveEndpoint: resolver, fail, maxRequestBytes: 4 })
    await expect(transport({ url: new URL('https://example.test/'), body: 'synthetic' })).rejects.toMatchObject({
      kind: 'request-too-large',
    })
    expect(resolver).not.toHaveBeenCalled()
  })
})
