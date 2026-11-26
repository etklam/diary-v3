import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

/** Each case needs the module-level session state to start fresh. */
async function freshSession(pathname = '/stocks') {
  vi.resetModules()
  const session = await import('../../apps/web/app/session')
  vi.stubGlobal('window', { location: { origin: 'http://localhost', pathname } })
  return session
}

function deferred() {
  let release = () => {}
  const gate = new Promise<void>(resolve => {
    release = resolve
  })
  return { gate, release: () => release() }
}

const privateGets = [
  '/api/stocks/AAPL/notes',
  '/api/stocks/AAPL/thesis',
  '/api/gurus/notifications',
  '/api/stocks/AAPL/guru-watch',
  '/api/gurus/buffett/follow',
]

describe('private request isolation after local sign-out', () => {
  it.each(privateGets)('does not send %s', async path => {
    const session = await freshSession()
    const transport = vi.spyOn(session.webSession, 'fetch')
    session.clearPrivateSession()

    const response = await session.sessionFetch(`http://localhost${path}`)

    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({ data: { code: 'AUTH_UNAUTHORIZED' } })
    expect(transport).not.toHaveBeenCalled()
  })

  it('does not send a non-GET blog mutation', async () => {
    const session = await freshSession()
    const transport = vi.spyOn(session.webSession, 'fetch')
    session.clearPrivateSession()

    const response = await session.sessionFetch('http://localhost/api/blog', {
      method: 'POST',
      body: JSON.stringify({ title: 'Synthetic draft' }),
    })

    expect(response.status).toBe(401)
    expect(transport).not.toHaveBeenCalled()
  })

  it('still allows the public blog index read', async () => {
    const session = await freshSession()
    const transport = vi.spyOn(session.webSession, 'fetch').mockResolvedValue(Response.json([{ id: 'public-article' }]))
    session.clearPrivateSession()

    const response = await session.sessionFetch('http://localhost/api/blog')

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual([{ id: 'public-article' }])
    expect(transport).toHaveBeenCalledTimes(1)
  })
})

describe('in-flight private responses across an identity change', () => {
  it.each(privateGets)('discards %s when the identity ends', async path => {
    const session = await freshSession()
    session.markSignedIn()
    const { gate, release } = deferred()
    vi.spyOn(session.webSession, 'fetch').mockImplementation(async () => {
      await gate
      return Response.json({ data: { secret: 'synthetic' } })
    })

    const pending = session.sessionFetch(`http://localhost${path}`)
    session.clearPrivateSession()
    release()

    expect((await pending).status).toBe(401)
  })

  it('discards an in-flight blog mutation when the identity ends', async () => {
    const session = await freshSession()
    session.markSignedIn()
    const { gate, release } = deferred()
    vi.spyOn(session.webSession, 'fetch').mockImplementation(async () => {
      await gate
      return Response.json({ data: { id: 'synthetic' } })
    })

    const pending = session.sessionFetch('http://localhost/api/blog', {
      method: 'POST',
      body: JSON.stringify({ title: 'Synthetic draft' }),
    })
    session.clearPrivateSession()
    release()

    expect((await pending).status).toBe(401)
  })

  it.each(['/api/stocks/AAPL/notes', '/api/gurus/notifications'])(
    'discards %s when another identity signs in',
    async path => {
      const session = await freshSession()
      session.markSignedIn()
      const { gate, release } = deferred()
      vi.spyOn(session.webSession, 'fetch').mockImplementation(async () => {
        await gate
        return Response.json({ data: { secret: 'synthetic' } })
      })

      const pending = session.sessionFetch(`http://localhost${path}`)
      session.markSignedIn(true)
      release()

      expect((await pending).status).toBe(401)
    },
  )
})
