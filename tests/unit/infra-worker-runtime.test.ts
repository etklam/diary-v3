import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createCoalescingInterval,
  createLeaseHeartbeat,
  parseWorkerInterval,
  sleepAbortable,
} from '../../apps/api/src/infra/worker-runtime.js'

afterEach(() => {
  vi.useRealTimers()
})

describe('infra worker runtime', () => {
  it('validates the shared poll bound and default', () => {
    expect(parseWorkerInterval({}, 'WORKER_POLL_MS', 1_000)).toBe(1_000)
    expect(parseWorkerInterval({ WORKER_POLL_MS: '250' }, 'WORKER_POLL_MS', 1_000)).toBe(250)
    expect(() => parseWorkerInterval({ WORKER_POLL_MS: '249' }, 'WORKER_POLL_MS', 1_000)).toThrow(
      'WORKER_POLL_MS must be an integer between 250 and 60000',
    )
    expect(() => parseWorkerInterval({ WORKER_POLL_MS: '1.5' }, 'WORKER_POLL_MS', 1_000)).toThrow()
    expect(() => parseWorkerInterval({ WORKER_POLL_MS: '60001' }, 'WORKER_POLL_MS', 1_000)).toThrow()
  })

  it('resolves an aborted sleep without throwing', async () => {
    vi.useFakeTimers()
    const controller = new AbortController()
    const pending = sleepAbortable(1_000, controller.signal)
    controller.abort()
    await expect(pending).resolves.toBeUndefined()
    await expect(sleepAbortable(1_000, AbortSignal.abort())).resolves.toBeUndefined()
  })

  it('coalesces interval ticks while a run is in flight and stops cleanly', async () => {
    vi.useFakeTimers()
    let runs = 0
    let release: (() => void) | undefined
    const interval = createCoalescingInterval({
      intervalMs: 10,
      run: async () => {
        runs += 1
        await new Promise<void>(resolve => {
          release = resolve
        })
      },
    })
    const first = interval.trigger()
    const second = interval.trigger()
    expect(runs).toBe(1)
    release?.()
    await first
    await second
    expect(runs).toBe(1)
    interval.start()
    expect(runs).toBe(2)
    release?.()
    await interval.stop()
    expect(interval.isStopped()).toBe(true)
  })

  it('aborts the lease signal when a heartbeat reports loss', async () => {
    vi.useFakeTimers()
    const heartbeat = createLeaseHeartbeat({
      intervalMs: 10,
      now: () => new Date('2026-01-01T00:00:00Z'),
      heartbeat: () => false,
    })
    heartbeat.start()
    await vi.advanceTimersByTimeAsync(10)
    expect(heartbeat.signal.aborted).toBe(true)
    heartbeat.stop()
  })

  it('aborts the lease signal when a heartbeat throws', async () => {
    vi.useFakeTimers()
    const onError = vi.fn()
    const heartbeat = createLeaseHeartbeat({
      intervalMs: 10,
      now: () => new Date('2026-01-01T00:00:00Z'),
      heartbeat: () => {
        throw new Error('synthetic heartbeat failure')
      },
      onError,
    })
    heartbeat.start()
    await vi.advanceTimersByTimeAsync(10)
    expect(onError).toHaveBeenCalledOnce()
    expect(heartbeat.signal.aborted).toBe(true)
    heartbeat.stop()
  })
})
