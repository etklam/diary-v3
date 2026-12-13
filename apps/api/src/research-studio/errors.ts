import type { ErrorCode } from '@diary/contracts'

export class ResearchServiceError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message)
    this.name = 'ResearchServiceError'
  }
}

export function fail(statusCode: number, code: ErrorCode, message: string): never {
  throw new ResearchServiceError(statusCode, code, message)
}
