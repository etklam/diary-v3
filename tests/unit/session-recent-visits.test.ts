import { afterEach, describe, expect, it, vi } from 'vitest'

function createMemoryStorage(): Storage {
  const data = Object.create(null) as Record<string, string>
  return Object.defineProperties(data, {
    length: { get: () => Object.keys(data).length },
    clear: {
      value: () => {
        for (const key of Object.keys(data)) delete data[key]
      },
    },
    getItem: { value: (key: string) => (key in data ? data[key]! : null) },
    key: { value: (index: number) => Object.keys(data)[index] ?? null },
    removeItem: {
      value: (key: string) => {
        delete data[key]
      },
    },
    setItem: {
      value: (key: string, value: string) => {
        data[key] = String(value)
      },
    },
  }) as unknown as Storage
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function stubSessionEnvironment() {
  const local = createMemoryStorage()
  const session = createMemoryStorage()
  vi.resetModules()
  vi.stubGlobal('localStorage', local)
  vi.stubGlobal('sessionStorage', session)
  vi.stubGlobal('window', {
    location: { origin: 'http://localhost', pathname: '/stocks' },
    addEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })
  return { local, session }
}

describe('identity-scoped recent visits', () => {
  it('clears recent visits on a 401 expiry while keeping quick-diary drafts', async () => {
    const { local, session: sessionStore } = stubSessionEnvironment()
    sessionStore.setItem(
      'diary-recent-visits',
      JSON.stringify([{ path: '/diaries/42', label: 'Private entry', kind: 'diary' }]),
    )
    local.setItem('diary-quick-draft:1', '{"value":{}}')

    const session = await import('../../apps/web/app/session')
    // The 401 path passes neither flag: drafts survive for the re-login, but
    // route history belongs to the identity that just ended.
    session.clearPrivateSession()

    expect(sessionStore.getItem('diary-recent-visits')).toBeNull()
    expect(local.getItem('diary-quick-draft:1')).toBe('{"value":{}}')
  })

  it('still drops drafts and recent visits on an explicit sign-out', async () => {
    const { local, session: sessionStore } = stubSessionEnvironment()
    sessionStore.setItem('diary-recent-visits', '[]')
    local.setItem('diary-quick-draft:1', '{}')

    const session = await import('../../apps/web/app/session')
    session.clearPrivateSession(true)

    expect(sessionStore.getItem('diary-recent-visits')).toBeNull()
    expect(local.getItem('diary-quick-draft:1')).toBeNull()
  })
})
