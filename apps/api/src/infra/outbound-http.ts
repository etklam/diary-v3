import { lookup } from 'node:dns/promises'
import { request } from 'node:https'
import { isIP } from 'node:net'

/**
 * Outbound HTTP safety primitives shared by every provider integration:
 * public-address validation, DNS-pinned HTTPS requests, bounded response reads
 * and `Retry-After` parsing.
 *
 * Feature modules keep their own error type by supplying `fail`; this module
 * never invents a user-facing code of its own.
 */

export class AiProviderError extends Error {
  constructor(
    public readonly code: string,
    public readonly retryAfter: number | null = null,
  ) {
    super(code)
    this.name = 'AiProviderError'
  }
}

export interface ResolvedAddress {
  address: string
  family: number
}

export function isPublicIpv4(address: string): boolean {
  if (isIP(address) !== 4) return false
  const [a = 0, b = 0, c = 0] = address.split('.').map(Number)
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)))) ||
    (a === 192 && b === 88 && c === 99) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113)
  )
}

export function isPublicIpv6(address: string): boolean {
  if (isIP(address) !== 6 || address.includes('%')) return false
  // Only global unicast; reject mapped/translation, transition and special-use ranges.
  let canonical: string
  try {
    canonical = new URL(`http://[${address}]/`).hostname.slice(1, -1).toLowerCase()
  } catch {
    return false
  }
  const [firstText, secondText] = canonical.split(':')
  const first = Number.parseInt(firstText || '0', 16)
  const second = Number.parseInt(secondText || '0', 16)
  if (!Number.isFinite(first) || first < 0x2000 || first > 0x3fff) return false
  return !(
    first === 0x2002 ||
    first === 0x3ffe ||
    first === 0x3fff ||
    (first === 0x2001 && (second <= 0x1ff || second === 0xdb8))
  )
}

export function isPublicIpAddress(address: string): boolean {
  return isPublicIpv4(address) || isPublicIpv6(address)
}

/** Historical AI-facing name; kept because provider code and tests use it. */
export const isPublicAiAddress = isPublicIpAddress

export function validateHttpsAiBaseUrl(raw: string): URL {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new AiProviderError('AI_UNSAFE_ENDPOINT')
  }
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    isIP(url.hostname.replace(/^\[|\]$/g, '')) ||
    raw.includes('\\')
  )
    throw new AiProviderError('AI_UNSAFE_ENDPOINT')
  const normalized = url.href.replace(/\/$/, '')
  return new URL(`${normalized}/`)
}

export function validateBaseUrl(
  raw: string,
  allowlist = (process.env.AI_ALLOWED_BASE_URLS ?? 'https://api.deepseek.com').split(','),
): URL {
  const url = validateHttpsAiBaseUrl(raw)
  const normalized = url.href.replace(/\/$/, '')
  if (!allowlist.some(value => value.trim().replace(/\/$/, '') === normalized))
    throw new AiProviderError('AI_UNSAFE_ENDPOINT')
  return url
}

export type AiEndpointResolver = (
  hostname: string,
  options: { all: true; verbatim: true },
) => Promise<Array<{ address: string; family: number }>>

export async function resolveAiEndpoint(baseUrl: string, resolver: AiEndpointResolver = lookup, allowlist?: string[]) {
  const url = validateBaseUrl(baseUrl, allowlist)
  const addresses = await resolver(url.hostname, { all: true, verbatim: true }).catch(() => {
    throw new AiProviderError('AI_PROVIDER_UNAVAILABLE')
  })
  if (!addresses.length || addresses.some(item => !isPublicIpAddress(item.address)))
    throw new AiProviderError('AI_UNSAFE_ENDPOINT')
  return { url, address: addresses[0]! }
}

export type PinnedFailure = 'timeout' | 'unavailable' | 'request-too-large' | 'response-too-large'

export interface PinnedHttpsRequest {
  url: URL
  /** URL handed to the resolver when it differs from `url` (for example a base URL). */
  resolveUrl?: URL
  method?: string
  headers?: Readonly<Record<string, string>>
  body?: string
  timeoutMs?: number
  maxResponseBytes?: number
  signal?: AbortSignal
  allowedBaseUrls?: readonly string[]
}

export interface PinnedHttpsResponse {
  status: number
  headers: Readonly<Record<string, string | string[] | undefined>>
  body: string
  retryAfter: string | null
}

export type PinnedHttpsTransport = (input: PinnedHttpsRequest) => Promise<PinnedHttpsResponse>

/**
 * Resolve an endpoint to one already-validated address and pin it at the socket
 * `lookup`. TLS still verifies the original hostname.
 */
export type PinnedEndpointResolver = (
  url: URL,
  allowedBaseUrls: readonly string[],
  signal: AbortSignal,
) => Promise<{ address: ResolvedAddress }>

export function createPinnedHttpsTransport(options: {
  resolveEndpoint: PinnedEndpointResolver
  fail: (kind: PinnedFailure) => never
  defaultTimeoutMs?: number
  maxRequestBytes?: number
  maxResponseBytes?: number
}): PinnedHttpsTransport {
  const maxRequestBytes = options.maxRequestBytes ?? Number.POSITIVE_INFINITY
  const defaultMaxResponseBytes = options.maxResponseBytes ?? 1_000_000
  const defaultTimeoutMs = options.defaultTimeoutMs ?? 10_000

  return async input => {
    const timeoutMs = input.timeoutMs ?? defaultTimeoutMs
    const maxResponseBytes = input.maxResponseBytes ?? defaultMaxResponseBytes
    if (input.body !== undefined && Buffer.byteLength(input.body, 'utf8') > maxRequestBytes)
      return options.fail('request-too-large')

    const signal = AbortSignal.any([AbortSignal.timeout(timeoutMs), ...(input.signal ? [input.signal] : [])])
    if (signal.aborted) return options.fail('timeout')

    return resolveBeforeDeadline(
      options.resolveEndpoint(input.resolveUrl ?? input.url, input.allowedBaseUrls ?? [], signal),
      signal,
      options,
    ).then(
      endpoint =>
        new Promise<PinnedHttpsResponse>((resolve, reject) => {
          let settled = false
          const fail = (kind: PinnedFailure) => {
            if (settled) return
            settled = true
            try {
              options.fail(kind)
            } catch (error) {
              reject(error)
            }
          }
          const req = request(
            input.url,
            {
              method: input.method ?? (input.body === undefined ? 'GET' : 'POST'),
              agent: false,
              signal,
              family: endpoint.address.family,
              lookup: (_hostname, _options, callback) =>
                callback(null, endpoint.address.address, endpoint.address.family),
              headers: input.headers,
            },
            response => {
              const chunks: Buffer[] = []
              let bytes = 0
              response.on('data', (chunk: Buffer) => {
                if (settled) return
                bytes += chunk.length
                if (bytes > maxResponseBytes) {
                  req.destroy()
                  fail('response-too-large')
                  return
                }
                chunks.push(chunk)
              })
              response.on('error', () => fail('unavailable'))
              response.on('end', () => {
                if (settled) return
                settled = true
                resolve({
                  status: response.statusCode ?? 502,
                  headers: response.headers,
                  body: Buffer.concat(chunks).toString('utf8'),
                  retryAfter:
                    typeof response.headers['retry-after'] === 'string' ? response.headers['retry-after'] : null,
                })
              })
            },
          )
          req.on('error', () => fail(signal.aborted ? 'timeout' : 'unavailable'))
          req.end(input.body)
        }),
    )
  }

  async function resolveBeforeDeadline(
    promise: Promise<{ address: ResolvedAddress }>,
    signal: AbortSignal,
    transportOptions: { fail: (kind: PinnedFailure) => never },
  ): Promise<{ address: ResolvedAddress }> {
    if (signal.aborted) {
      // The caller may abort while the resolver promise is being created; keep
      // its rejection observed even though this branch fails immediately.
      promise.catch(() => undefined)
      return transportOptions.fail('timeout')
    }
    let remove = () => {}
    const aborted = new Promise<never>((_, reject) => {
      const onAbort = () => reject(SENTINEL)
      remove = () => signal.removeEventListener('abort', onAbort)
      signal.addEventListener('abort', onAbort, { once: true })
      if (signal.aborted) onAbort()
    })
    try {
      return await Promise.race([promise, aborted])
    } catch (error) {
      if (error === SENTINEL) return transportOptions.fail('timeout')
      throw error
    } finally {
      remove()
    }
  }
}

const SENTINEL = Symbol('pinned-https-abort')

export interface AiTransportRequest {
  baseUrl: string
  path: 'models' | 'chat/completions'
  apiKey: string
  body?: unknown
  timeoutMs: number
  signal?: AbortSignal
  allowedBaseUrls?: string[]
}

export interface AiTransportResponse {
  status: number
  body: string
  retryAfter: string | null
}

export type AiTransport = (input: AiTransportRequest) => Promise<AiTransportResponse>

const aiTransport = createPinnedHttpsTransport({
  resolveEndpoint: async (url, allowedBaseUrls, signal) => {
    const endpoint = await Promise.race([
      resolveAiEndpoint(url.href, undefined, allowedBaseUrls.length ? [...allowedBaseUrls] : undefined),
      new Promise<never>((_, reject) => {
        signal.addEventListener('abort', () => reject(new AiProviderError('AI_PROVIDER_TIMEOUT')), { once: true })
      }),
    ])
    return { address: endpoint.address }
  },
  fail: kind => {
    if (kind === 'timeout') throw new AiProviderError('AI_PROVIDER_TIMEOUT')
    if (kind === 'request-too-large') throw new AiProviderError('AI_REPORT_CONTEXT_TOO_LARGE')
    if (kind === 'response-too-large') throw new AiProviderError('AI_OUTPUT_INVALID')
    throw new AiProviderError('AI_PROVIDER_UNAVAILABLE')
  },
  maxRequestBytes: 2_000_000,
  maxResponseBytes: 512_000,
  defaultTimeoutMs: 30_000,
})

export const aiHttpsTransport: AiTransport = async input => {
  if (input.signal?.aborted) throw new AiProviderError('AI_PROVIDER_TIMEOUT')
  const baseUrl = validateBaseUrl(input.baseUrl, input.allowedBaseUrls)
  const url = new URL(input.path, baseUrl)
  let body: string | undefined
  try {
    body = input.body === undefined ? undefined : JSON.stringify(input.body)
  } catch {
    throw new AiProviderError('AI_OUTPUT_INVALID')
  }
  const response = await aiTransport({
    url,
    resolveUrl: baseUrl,
    method: body === undefined ? 'GET' : 'POST',
    body,
    timeoutMs: input.timeoutMs,
    signal: input.signal,
    allowedBaseUrls: input.allowedBaseUrls,
    headers: {
      Authorization: `Bearer ${input.apiKey}`,
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json', 'Content-Length': String(Buffer.byteLength(body)) } : {}),
    },
  })
  return { status: response.status, body: response.body, retryAfter: response.retryAfter }
}

/** Read a fetch `Response` body without exceeding `maxBytes`. */
export async function readBoundedResponse(
  response: Response,
  maxBytes: number,
  options: { signal?: AbortSignal; onTooLarge?: () => never } = {},
): Promise<string> {
  const declaredLength = Number(response.headers.get('content-length'))
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    if (options.onTooLarge) return options.onTooLarge()
    throw new Error(`Response exceeds ${maxBytes} bytes`)
  }
  if (!response.body) return ''
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let length = 0
  try {
    while (true) {
      if (options.signal?.aborted) throw new Error('Response read aborted')
      const { done, value } = await reader.read()
      if (done) break
      length += value.byteLength
      if (length > maxBytes) {
        await reader.cancel(`Response exceeds ${maxBytes} bytes`)
        if (options.onTooLarge) return options.onTooLarge()
        throw new Error(`Response exceeds ${maxBytes} bytes`)
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  const bytes = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
}

export const readBoundedText = readBoundedResponse

/** Parse `Retry-After` as milliseconds from now, capped and never negative. */
export function parseRetryAfterMs(
  value: string | null | undefined,
  now = Date.now(),
  maxMs = Number.MAX_SAFE_INTEGER,
): number | null {
  if (!value) return null
  if (/^\d+(?:\.\d+)?$/.test(value.trim())) return Math.min(maxMs, Math.max(0, Math.ceil(Number(value) * 1_000)))
  const timestamp = Date.parse(value)
  return Number.isFinite(timestamp) ? Math.min(maxMs, Math.max(0, timestamp - now)) : null
}
