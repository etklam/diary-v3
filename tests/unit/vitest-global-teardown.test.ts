import { describe, expect, it } from 'vitest'
import { shouldDropTemplate } from '../support/vitest-global-teardown.js'

describe('vitest global teardown template sweep', () => {
  it('drops a template whose owning process is gone', () => {
    expect(shouldDropTemplate('diary_v3_tmpl_123_abcdef12', () => false, 999)).toBe(true)
  })

  it('keeps a template owned by a concurrent live process', () => {
    expect(shouldDropTemplate('diary_v3_tmpl_123_abcdef12', () => true, 999)).toBe(false)
  })

  it('drops leftover templates owned by this process', () => {
    expect(shouldDropTemplate('diary_v3_tmpl_42_abcdef12', () => true, 42)).toBe(true)
  })

  it('ignores names that are not per-process templates', () => {
    expect(shouldDropTemplate('diary_v3', () => false, 999)).toBe(false)
    expect(shouldDropTemplate('diary_v3_tmpl_notanumber_abcdef12', () => false, 999)).toBe(false)
  })
})
