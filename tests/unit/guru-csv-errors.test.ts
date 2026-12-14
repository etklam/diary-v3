import { describe, expect, it } from 'vitest'
import type { ErrorCode } from '@diary/contracts'
import { ApiError } from '../../apps/api/src/app-context.js'
import { guruCsvBody } from '../../apps/api/src/guru-research.js'

const fail = (status: number, code: ErrorCode, message: string): never => {
  throw new ApiError(status, code, message)
}

describe('Guru CSV export size guard', () => {
  it('renders a normal export with the Guru format', () => {
    expect(guruCsvBody([['a', 'b']], fail)).toBe('"a","b"\r\n')
  })

  it('maps an oversized export to 413 instead of an unhandled 500', () => {
    const oversized = [['x'.repeat(32 * 1024 * 1024 + 1)]]
    let caught: unknown
    try {
      guruCsvBody(oversized, fail)
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(ApiError)
    expect(caught).toMatchObject({ statusCode: 413, code: 'SYS_VALIDATION_ERROR' })
  })
})
