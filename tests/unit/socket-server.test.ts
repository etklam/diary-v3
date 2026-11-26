import { createServer } from 'node:http'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { afterEach, expect, it, vi } from 'vitest'
import { io, type Socket } from 'socket.io-client'
import { createSocketServer, type SocketSession } from '../../apps/api/src/socket-server'
let runtime: ReturnType<typeof createSocketServer> | undefined
const clients: Socket[] = []
afterEach(async () => {
  for (const client of clients.splice(0)) client.disconnect()
  await runtime?.close()
  runtime = undefined
})
function socketEvent(socket: Socket, event: string) {
  return new Promise<unknown[]>(resolve => socket.once(event, (...args: unknown[]) => resolve(args)))
}
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => (resolve = done))
  return { promise, resolve }
}
const hint = {
  id: '8',
  message: 'Synthetic',
  triggerAt: '2026-03-02T09:00:00.000Z',
  diary: { id: '3', title: 'Synthetic' },
}
async function setup(
  options: {
    clock?: { now: number }
    sessions?: Record<string, { id: string; expiresIn: number }>
  } = {},
) {
  const clock = options.clock ?? { now: Date.now() }
  const sessions = options.sessions ?? {
    'token-a': { id: 'user-a', expiresIn: 60_000 },
    'token-b': { id: 'user-b', expiresIn: 60_000 },
  }
  const server = createServer((_request, response) => response.end('Synthetic socket server'))
  const authenticate = vi.fn(async (token: string): Promise<SocketSession> => {
    const entry = sessions[token]
    if (!entry) throw new Error('Invalid token')
    return { id: entry.id, tokenVersion: 0, expiresAt: new Date(clock.now + entry.expiresIn) }
  })
  runtime = createSocketServer(server, {
    webOrigin: 'https://diary.example.test',
    production: true,
    authenticate,
    dismiss: async () => {},
    now: () => new Date(clock.now),
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  function client(token: string) {
    const socket = io(url, {
      autoConnect: false,
      reconnection: false,
      timeout: 1500,
      transports: ['websocket'],
      auth: { token },
    })
    clients.push(socket)
    return socket
  }
  return { client, authenticate, clock }
}
it('keeps another account handshake valid when a different user is revoked mid-handshake', async () => {
  const { client, authenticate } = await setup()
  const gate = deferred<SocketSession>()
  let entered!: () => void
  const authenticating = new Promise<void>(resolve => (entered = resolve))
  authenticate.mockImplementationOnce(() => {
    entered()
    return gate.promise
  })
  const other = client('token-b')
  const ready = socketEvent(other, 'connection:success')
  const rejected = vi.fn()
  other.on('connect_error', rejected)
  other.connect()
  await authenticating
  runtime!.revokeUser('user-a')
  gate.resolve({ id: 'user-b', tokenVersion: 0, expiresAt: new Date(Date.now() + 60_000) })
  expect((await ready)[0]).toMatchObject({ userId: 'user-b' })
  expect(rejected).not.toHaveBeenCalled()
  expect(other.connected).toBe(true)
})
it('rejects the revoked account handshake and socket without touching another account', async () => {
  const { client, authenticate } = await setup()
  const accountA = client('token-a'),
    accountB = client('token-b')
  const connected = Promise.all([
    socketEvent(accountA, 'connection:success'),
    socketEvent(accountB, 'connection:success'),
  ])
  accountA.connect()
  accountB.connect()
  await connected
  const gate = deferred<SocketSession>()
  let entered!: () => void
  const authenticating = new Promise<void>(resolve => (entered = resolve))
  authenticate.mockImplementationOnce(() => {
    entered()
    return gate.promise
  })
  const secondA = client('token-a'),
    rejected = socketEvent(secondA, 'connect_error'),
    disconnected = socketEvent(accountA, 'disconnect'),
    leaked = vi.fn()
  accountB.on('disconnect', leaked)
  secondA.connect()
  await authenticating
  runtime!.revokeUser('user-a')
  gate.resolve({ id: 'user-a', tokenVersion: 0, expiresAt: new Date(Date.now() + 60_000) })
  const [error] = await rejected
  expect((error as Error).message).toBe('Invalid token')
  await disconnected
  expect(accountA.connected).toBe(false)
  expect(accountB.connected).toBe(true)
  expect(leaked).not.toHaveBeenCalled()
  expect(runtime!.emitToUser('user-b', 'alert:triggered', hint)).toBe(true)
})
it('delivers hints only inside the target room and disconnects expired sockets', async () => {
  const clock = { now: Date.now() }
  const { client } = await setup({
    clock,
    sessions: {
      'live-a': { id: 'user-a', expiresIn: 60_000 },
      'expired-a': { id: 'user-a', expiresIn: 1_000 },
      'expired-b': { id: 'user-b', expiresIn: 1_000 },
    },
  })
  const live = client('live-a'),
    expiredA = client('expired-a'),
    expiredB = client('expired-b')
  const connected = Promise.all([live, expiredA, expiredB].map(socket => socketEvent(socket, 'connection:success')))
  live.connect()
  expiredA.connect()
  expiredB.connect()
  await connected
  const leaked = vi.fn()
  expiredB.on('alert:triggered', leaked)
  clock.now += 10_000
  const incoming = socketEvent(live, 'alert:triggered'),
    expiredDisconnected = socketEvent(expiredA, 'disconnect')
  expect(runtime!.emitToUser('user-a', 'alert:triggered', hint)).toBe(true)
  expect((await incoming)[0]).toEqual(hint)
  await expiredDisconnected
  expect(expiredA.connected).toBe(false)
  expect(runtime!.emitToUser('user-b', 'alert:triggered', hint)).toBe(false)
  expect(leaked).not.toHaveBeenCalled()
  expect(live.connected).toBe(true)
})
