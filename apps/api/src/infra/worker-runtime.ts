import { setTimeout as delay } from 'node:timers/promises'
import { createDatabase } from '@diary/db'
import type { Database } from '@diary/db'
import type { Pool } from 'pg'

/**
 * Shared lifecycle for worker entrypoints and background timers.
 *
 * The CLI harness owns process concerns (environment validation, signals,
 * structured logs, pool shutdown); feature modules only describe one iteration
 * and the daemon loop.
 */

export const WORKER_MIN_INTERVAL_MS = 250
export const WORKER_MAX_INTERVAL_MS = 60_000

/** Sleep for `ms`, resolving early (not rejecting) when the signal aborts. */
export async function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return
  try {
    await delay(ms, undefined, signal ? { signal } : undefined)
  } catch {
    /* abort ends the sleep */
  }
}

/**
 * Run `run` on an interval, coalescing ticks while a previous run is still in
 * flight. `run` receives `isStopped` so it can abandon work after shutdown.
 */
export function createCoalescingInterval(options: {
  intervalMs: number
  run: (isStopped: () => boolean) => Promise<void>
}): { start(): void; stop(): Promise<void>; trigger(): Promise<void>; isStopped(): boolean } {
  let running: Promise<void> | undefined
  let timer: ReturnType<typeof setInterval> | undefined
  let stopped = false
  const isStopped = () => stopped
  function trigger() {
    if (stopped) return Promise.resolve()
    if (!running)
      running = options
        .run(isStopped)
        .catch(() => undefined)
        .finally(() => {
          running = undefined
        })
    return running
  }
  function start() {
    if (timer !== undefined) return
    stopped = false
    timer = setInterval(() => {
      void trigger()
    }, options.intervalMs)
    timer.unref?.()
    void trigger()
  }
  async function stop() {
    stopped = true
    if (timer !== undefined) clearInterval(timer)
    timer = undefined
    await running
  }
  return { start, stop, trigger, isStopped }
}

/**
 * Keep a claim alive while a provider call runs. A failed or rejected heartbeat
 * aborts `signal` so the in-flight call stops instead of working under a lease
 * that another worker may already own.
 */
export function createLeaseHeartbeat(options: {
  intervalMs: number
  now: () => Date
  heartbeat: (at: Date) => Promise<boolean> | boolean
  onLost?: () => void
  onError?: (error: unknown) => void
}): { start(): void; stop(): void; signal: AbortSignal } {
  const controller = new AbortController()
  let timer: ReturnType<typeof setInterval> | undefined
  const beat = () => {
    if (controller.signal.aborted) return
    void Promise.resolve()
      .then(() => options.heartbeat(options.now()))
      .then(owned => {
        if (!owned) {
          options.onLost?.()
          controller.abort()
        }
      })
      .catch(error => {
        options.onError?.(error)
        controller.abort()
      })
  }
  return {
    signal: controller.signal,
    start() {
      if (timer !== undefined) return
      timer = setInterval(beat, options.intervalMs)
      timer.unref?.()
    },
    stop() {
      if (timer !== undefined) clearInterval(timer)
      timer = undefined
      controller.abort()
    },
  }
}

export interface WorkerRuntimeContext {
  db: Database
  pool: Pool
  workerId: string
  intervalMs: number
  signal: AbortSignal
  logger: Pick<Console, 'log' | 'info' | 'error'>
}

export interface WorkerCliOptions {
  env?: NodeJS.ProcessEnv
  argv?: readonly string[]
  intervalEnv: string
  defaultIntervalMs: number
  workerIdEnv: string
  workerIdPrefix: string
  /** Extra validation after the shared poll bound (for example provider env). */
  validate?: (env: NodeJS.ProcessEnv, intervalMs: number) => void
  onceOperation: string
  startedOperation: string
  failedOperation: string
  errorCode: string
  /** Override the failure log fields (for example a feature-specific error code). */
  failedFields?: (error: unknown) => Record<string, unknown>
  /** Extra fields on the daemon start log. */
  startedFields?: (context: WorkerRuntimeContext) => Record<string, unknown>
  runOnce: (context: WorkerRuntimeContext) => Promise<Record<string, unknown>>
  runLoop: (context: WorkerRuntimeContext) => Promise<void>
  /** Started before the daemon loop and drained before the pool closes. */
  background?: (context: WorkerRuntimeContext) => Promise<void>
}

export function parseWorkerInterval(env: NodeJS.ProcessEnv, name: string, defaultIntervalMs: number): number {
  const intervalMs = Number(env[name] ?? defaultIntervalMs)
  if (!Number.isInteger(intervalMs) || intervalMs < WORKER_MIN_INTERVAL_MS || intervalMs > WORKER_MAX_INTERVAL_MS)
    throw new Error(`${name} must be an integer between ${WORKER_MIN_INTERVAL_MS} and ${WORKER_MAX_INTERVAL_MS}`)
  return intervalMs
}

/** One process-level harness for every `*-worker-cli.ts` entrypoint. */
export async function runWorkerCli(options: WorkerCliOptions): Promise<void> {
  const env = options.env ?? process.env
  const argv = options.argv ?? process.argv
  const databaseUrl = env.DATABASE_URL?.trim()
  if (!databaseUrl) throw new Error('DATABASE_URL is required')
  const intervalMs = parseWorkerInterval(env, options.intervalEnv, options.defaultIntervalMs)
  options.validate?.(env, intervalMs)
  const workerId = env[options.workerIdEnv]?.trim() || `${options.workerIdPrefix}-${process.pid}`
  const logger = console
  const database = createDatabase(databaseUrl)
  const abortController = new AbortController()
  const stop = () => abortController.abort()
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  const fatal = (operation: string) => (reason: unknown) => {
    logger.error(
      JSON.stringify({
        operation,
        status: 'failed',
        errorCode: options.errorCode,
        errorName: reason instanceof Error ? reason.name : typeof reason,
      }),
    )
    process.exit(1)
  }
  process.on('unhandledRejection', fatal(`${options.failedOperation}_unhandled_rejection`))
  process.on('uncaughtException', fatal(`${options.failedOperation}_uncaught_exception`))
  let background: Promise<void> | undefined
  const context: WorkerRuntimeContext = {
    db: database.db,
    pool: database.pool,
    workerId,
    intervalMs,
    signal: abortController.signal,
    logger,
  }

  try {
    if (argv.includes('--once')) {
      const result = await options.runOnce(context)
      logger.log(JSON.stringify({ operation: options.onceOperation, workerId, ...result }))
    } else {
      logger.log(
        JSON.stringify({
          operation: options.startedOperation,
          workerId,
          ...(options.startedFields?.(context) ?? {}),
        }),
      )
      background = options.background?.(context)
      await options.runLoop(context)
    }
  } catch (error) {
    logger.error(
      JSON.stringify({
        operation: options.failedOperation,
        status: 'failed',
        ...(options.failedFields?.(error) ?? { errorCode: options.errorCode }),
      }),
    )
    process.exitCode = 1
  } finally {
    abortController.abort()
    await background?.catch(() => undefined)
    await database.pool.end()
  }
}
