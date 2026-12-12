import type { ErrorCode } from '@diary/contracts'
import { ApiError, type ErrorDetail } from '../app-context.js'

/**
 * Shared error translation.
 *
 * Feature routes can throw `HttpMappedError` (or register a mapper for their
 * own domain error subclass) instead of wrapping every handler in a
 * `safely()`/`invoke()` try/catch that converts errors to `ApiError`.
 */

export class HttpMappedError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: ErrorCode,
    message: string,
    readonly details: ErrorDetail[] | null = null,
  ) {
    super(message)
    this.name = 'HttpMappedError'
  }
}

export interface ErrorMapping {
  statusCode: number
  code: ErrorCode
  message: string
  details?: ErrorDetail[] | null
}

export type DomainErrorMapper = (error: unknown) => ErrorMapping | null | undefined

const mappers: DomainErrorMapper[] = []

/** Register a feature-owned mapper once at module scope. */
export function registerErrorMapper(mapper: DomainErrorMapper): void {
  mappers.push(mapper)
}

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error
  if (error instanceof HttpMappedError) return new ApiError(error.statusCode, error.code, error.message, error.details)
  for (const mapper of mappers) {
    const mapped = mapper(error)
    if (mapped) return new ApiError(mapped.statusCode, mapped.code, mapped.message, mapped.details ?? null)
  }
  return new ApiError(500, 'SYS_INTERNAL_ERROR', 'Internal server error')
}

/** Throw the shared `ApiError` for an already classified domain error. */
export function mapDomainError(error: unknown): never {
  throw toApiError(error)
}
