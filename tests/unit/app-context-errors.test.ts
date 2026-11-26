import { describe, expect, it } from 'vitest'
import { isForeignKeyViolation, isUniqueViolation } from '../../apps/api/src/app-context'

/** The shape node-postgres surfaces, sometimes wrapped by a transaction helper. */
function pgError(code: string, constraint?: string) {
  return Object.assign(new Error('database rejected the statement'), constraint ? { code, constraint } : { code })
}

function wrapped(cause: unknown) {
  return Object.assign(new Error('transaction rolled back'), { cause })
}

describe('isUniqueViolation', () => {
  it('matches the direct error and honours an optional constraint', () => {
    const error = pgError('23505', 'users_email_lower_key')

    expect(isUniqueViolation(error)).toBe(true)
    expect(isUniqueViolation(error, 'users_email_lower_key')).toBe(true)
    expect(isUniqueViolation(error, 'gurus_slug_unique')).toBe(false)
  })

  it('walks wrapped causes', () => {
    expect(isUniqueViolation(wrapped(pgError('23505')))).toBe(true)
    expect(isUniqueViolation(wrapped(wrapped(pgError('23505', 'x_key'))), 'x_key')).toBe(true)
  })

  it('rejects unrelated errors and non-objects', () => {
    expect(isUniqueViolation(pgError('23503'))).toBe(false)
    expect(isUniqueViolation(null)).toBe(false)
    expect(isUniqueViolation('23505')).toBe(false)
  })
})

describe('isForeignKeyViolation', () => {
  it('matches the direct error and honours an optional constraint', () => {
    const error = pgError('23503', 'diaries_user_id_users_id_fk')

    expect(isForeignKeyViolation(error)).toBe(true)
    expect(isForeignKeyViolation(error, 'diaries_user_id_users_id_fk')).toBe(true)
    expect(isForeignKeyViolation(error, 'ai_reports_diary_id_diaries_id_fk')).toBe(false)
  })

  it('walks wrapped causes', () => {
    expect(isForeignKeyViolation(wrapped(pgError('23503')))).toBe(true)
    expect(isForeignKeyViolation(wrapped(pgError('23503', 'x_fk')), 'x_fk')).toBe(true)
    expect(isForeignKeyViolation(wrapped(pgError('23503', 'x_fk')), 'y_fk')).toBe(false)
  })

  it('does not confuse a unique violation with a foreign key one', () => {
    expect(isForeignKeyViolation(pgError('23505'))).toBe(false)
  })

  it('rejects non-objects and still reads a direct error with no cause', () => {
    expect(isForeignKeyViolation(undefined)).toBe(false)
    expect(isForeignKeyViolation(42)).toBe(false)
    expect(isForeignKeyViolation({ code: '23503', cause: undefined })).toBe(true)
  })
})
