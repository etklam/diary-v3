import type { Failure } from '../../api-error'

// Only errors whose API contract rejects the write before persistence may
// clear the durable append marker. Unknown status codes and internal failures
// remain recoverable because the server may have committed the request.
const appendDefiniteNoWriteCodes = [
  'AUTH_LOGIN_INVALID_CREDENTIALS',
  'AUTH_NO_REFRESH_TOKEN',
  'AUTH_TOKEN_EXPIRED',
  'AUTH_TOKEN_INVALID',
  'AUTH_TOKEN_NOT_FOUND',
  'AUTH_TOKEN_REVOKED',
  'AUTH_UNAUTHORIZED',
  'AUTH_FORBIDDEN',
  'AUTH_API_KEY_SCOPE_DENIED',
  'AUTH_RATE_LIMITED',
  'CSRF_FAILED',
  'DIARY_ALREADY_EXISTS',
  'SYS_VALIDATION_ERROR',
  'SYS_NOT_FOUND',
] as const

/** The request certainly did not reach persistence, so the append marker can drop. */
export function isDefiniteAppendNoWrite(failure: Failure) {
  return typeof failure.code === 'string' && (appendDefiniteNoWriteCodes as readonly string[]).includes(failure.code)
}

/** The quick composer receives a status as well as a code, so it can be equally certain. */
export function isDefiniteAppendRejection(status: number, code?: string) {
  if (status === 400) return code === 'SYS_VALIDATION_ERROR'
  if (status === 401)
    return (
      code === 'AUTH_UNAUTHORIZED' ||
      code === 'AUTH_TOKEN_INVALID' ||
      code === 'AUTH_TOKEN_EXPIRED' ||
      code === 'AUTH_TOKEN_NOT_FOUND' ||
      code === 'AUTH_TOKEN_REVOKED'
    )
  if (status === 403) return code === 'AUTH_FORBIDDEN' || code === 'CSRF_FAILED'
  return status === 409 && code === 'DIARY_ALREADY_EXISTS'
}
