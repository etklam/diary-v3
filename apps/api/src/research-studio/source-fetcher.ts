import { createPinnedHttpsTransport, resolveAiEndpoint, type AiProviderError } from '../infra/outbound-http.js'

export type SourceFetchRequest = {
  url: string
  method?: 'GET' | 'POST'
  headers?: Readonly<Record<string, string>>
  body?: string
  timeoutMs?: number
  maxBytes?: number
  allowedBaseUrls: readonly string[]
  signal?: AbortSignal
}

export type SourceFetchResponse = {
  status: number
  headers: Readonly<Record<string, string>>
  body: string
  retrievedAt: string
}

export type SourceTransport = (request: SourceFetchRequest) => Promise<SourceFetchResponse>

export class SourceFetchError extends Error {
  constructor(
    readonly code:
      | 'SOURCE_UNSAFE_ENDPOINT'
      | 'SOURCE_TIMEOUT'
      | 'SOURCE_BODY_TOO_LARGE'
      | 'SOURCE_REDIRECT'
      | 'SOURCE_HTTP_ERROR'
      | 'SOURCE_INVALID_RESPONSE',
    message: string,
    readonly status?: number,
  ) {
    super(message)
    this.name = 'SourceFetchError'
  }
}

function mapOutboundError(error: unknown): SourceFetchError {
  const code = error as Partial<AiProviderError>
  if (code.code === 'AI_UNSAFE_ENDPOINT')
    return new SourceFetchError(
      'SOURCE_UNSAFE_ENDPOINT',
      'Source endpoint is not an approved public HTTPS destination.',
    )
  if (code.code === 'AI_PROVIDER_TIMEOUT')
    return new SourceFetchError('SOURCE_TIMEOUT', 'Source endpoint resolution timed out.')
  return new SourceFetchError('SOURCE_UNSAFE_ENDPOINT', 'Source endpoint could not be safely resolved.')
}

function headersOf(headers: Readonly<Record<string, string | string[] | undefined>>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(headers).flatMap(([key, value]) =>
      value === undefined ? [] : [[key.toLowerCase(), Array.isArray(value) ? value.join(', ') : value]],
    ),
  )
}

type ResolvedSourceEndpoint = Awaited<ReturnType<typeof resolveAiEndpoint>>
type SourceEndpointResolver = (
  origin: string,
  allowedBaseUrls: readonly string[],
  signal: AbortSignal,
) => Promise<ResolvedSourceEndpoint>

function timeoutError(): SourceFetchError {
  return new SourceFetchError('SOURCE_TIMEOUT', 'Source request was cancelled or timed out.')
}

async function resolveWithDeadline(
  resolver: SourceEndpointResolver,
  origin: string,
  allowedBaseUrls: readonly string[],
  signal: AbortSignal,
): Promise<ResolvedSourceEndpoint> {
  if (signal.aborted) throw timeoutError()
  let onAbort: (() => void) | undefined
  try {
    const abort = new Promise<never>((_, reject) => {
      onAbort = () => reject(timeoutError())
      signal.addEventListener('abort', onAbort, { once: true })
      if (signal.aborted) onAbort()
    })
    return await Promise.race([resolver(origin, allowedBaseUrls, signal), abort])
  } finally {
    if (onAbort) signal.removeEventListener('abort', onAbort)
  }
}

export function createPinnedSourceTransport(
  options: { resolveEndpoint?: SourceEndpointResolver } = {},
): SourceTransport {
  const resolveEndpoint =
    options.resolveEndpoint ?? ((origin, allowedBaseUrls) => resolveAiEndpoint(origin, undefined, [...allowedBaseUrls]))
  const transport = createPinnedHttpsTransport({
    resolveEndpoint: async (url, allowedBaseUrls, signal) => {
      const resolved = await resolveWithDeadline(resolveEndpoint, url.origin, allowedBaseUrls, signal)
      return { address: resolved.address }
    },
    fail: kind => {
      if (kind === 'timeout') throw timeoutError()
      if (kind === 'request-too-large' || kind === 'response-too-large')
        throw new SourceFetchError('SOURCE_BODY_TOO_LARGE', 'Source response exceeds the configured limit.')
      throw new SourceFetchError('SOURCE_INVALID_RESPONSE', 'Source response could not be read.')
    },
    maxResponseBytes: 1_000_000,
  })
  return async input => {
    const timeoutMs = input.timeoutMs ?? 10_000
    const maxBytes = input.maxBytes ?? 1_000_000
    if (input.body && Buffer.byteLength(input.body, 'utf8') > maxBytes)
      throw new SourceFetchError('SOURCE_BODY_TOO_LARGE', 'Source request body exceeds the configured limit.')
    let url: URL
    try {
      url = new URL(input.url)
    } catch {
      throw new SourceFetchError('SOURCE_UNSAFE_ENDPOINT', 'Source URL is invalid.')
    }
    if (url.protocol !== 'https:' || url.username || url.password || url.hash)
      throw new SourceFetchError('SOURCE_UNSAFE_ENDPOINT', 'Source URL must be HTTPS without credentials or fragments.')
    let response: Awaited<ReturnType<typeof transport>>
    try {
      response = await transport({
        url,
        method: input.method ?? 'GET',
        timeoutMs,
        maxResponseBytes: maxBytes,
        signal: input.signal,
        allowedBaseUrls: input.allowedBaseUrls,
        body: input.body,
        headers: {
          Accept: 'application/json, text/plain;q=0.9',
          ...(input.body
            ? { 'Content-Type': 'application/json', 'Content-Length': String(Buffer.byteLength(input.body, 'utf8')) }
            : {}),
          ...(input.headers ?? {}),
        },
      })
    } catch (error) {
      if (error instanceof SourceFetchError) throw error
      throw mapOutboundError(error)
    }
    const status = response.status
    if (status >= 300 && status < 400)
      throw new SourceFetchError('SOURCE_REDIRECT', 'Source redirects are not followed.', status)
    if (status < 200 || status >= 300)
      throw new SourceFetchError('SOURCE_HTTP_ERROR', `Source returned HTTP ${status}.`, status)
    return {
      status,
      headers: headersOf(response.headers),
      body: response.body,
      retrievedAt: new Date().toISOString(),
    }
  }
}

const pinnedSourceTransport: SourceTransport = createPinnedSourceTransport()

export type SourceFetcher = {
  request: SourceTransport
  json<T>(input: SourceFetchRequest): Promise<{ data: T; response: SourceFetchResponse }>
  text(input: SourceFetchRequest): Promise<{ text: string; response: SourceFetchResponse }>
}

export function createSourceFetcher(options: { transport?: SourceTransport } = {}): SourceFetcher {
  const transport = options.transport ?? pinnedSourceTransport
  const request: SourceTransport = async input => {
    const response = await transport(input)
    const maxBytes = input.maxBytes ?? 1_000_000
    if (Buffer.byteLength(response.body, 'utf8') > maxBytes)
      throw new SourceFetchError('SOURCE_BODY_TOO_LARGE', 'Source response exceeds the configured limit.')
    if (response.status >= 300 && response.status < 400)
      throw new SourceFetchError('SOURCE_REDIRECT', 'Source redirects are not followed.', response.status)
    if (response.status < 200 || response.status >= 300)
      throw new SourceFetchError('SOURCE_HTTP_ERROR', `Source returned HTTP ${response.status}.`, response.status)
    return response
  }
  return {
    request,
    async json<T>(input: SourceFetchRequest) {
      const response = await request(input)
      const contentType = response.headers['content-type'] ?? ''
      if (contentType && !/json|javascript/u.test(contentType))
        throw new SourceFetchError('SOURCE_INVALID_RESPONSE', 'Source response is not JSON.')
      try {
        return { data: JSON.parse(response.body) as T, response }
      } catch {
        throw new SourceFetchError('SOURCE_INVALID_RESPONSE', 'Source response is not valid JSON.')
      }
    },
    async text(input: SourceFetchRequest) {
      const response = await request(input)
      return { text: response.body, response }
    },
  }
}
