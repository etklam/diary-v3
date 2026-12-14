import { describe, expect, it } from 'vitest'
import { ScenarioCache } from '../../scripts/e2e-scenario-cache'

describe('ScenarioCache', () => {
  it('evicts and disposes the least recently used entry past capacity', () => {
    const disposed: string[] = []
    const cache = new ScenarioCache<string>(2, value => {
      disposed.push(value)
    })

    cache.set('a', 'A')
    cache.set('b', 'B')
    cache.set('c', 'C')

    expect(cache.size).toBe(2)
    expect(disposed).toEqual(['A'])
    expect(cache.get('a')).toBeUndefined()
    expect(cache.get('b')).toBe('B')
    expect(cache.get('c')).toBe('C')
  })

  it('refreshes recency on get before eviction', () => {
    const disposed: string[] = []
    const cache = new ScenarioCache<string>(2, value => {
      disposed.push(value)
    })

    cache.set('a', 'A')
    cache.set('b', 'B')
    expect(cache.get('a')).toBe('A')
    cache.set('c', 'C')

    expect(disposed).toEqual(['B'])
    expect(cache.get('a')).toBe('A')
    expect(cache.get('c')).toBe('C')
  })

  it('disposes the instance it replaces when a key is set again', () => {
    const disposed: string[] = []
    const cache = new ScenarioCache<string>(2, value => {
      disposed.push(value)
    })

    cache.set('a', 'A1')
    cache.set('a', 'A2')

    expect(disposed).toEqual(['A1'])
    expect(cache.size).toBe(1)
    expect(cache.get('a')).toBe('A2')
  })

  it('tolerates a synchronous throwing disposer and keeps the cache bounded', () => {
    const cache = new ScenarioCache<string>(1, () => {
      throw new Error('disposal failed')
    })

    cache.set('a', 'A')
    expect(() => cache.set('b', 'B')).not.toThrow()
    expect(cache.size).toBe(1)
    expect(cache.get('b')).toBe('B')
  })
})
