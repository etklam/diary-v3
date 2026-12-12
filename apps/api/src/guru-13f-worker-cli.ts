import { createSecEdgarService } from './sec-edgar/service.js'
import { createPostgresSecSharedScheduler } from './sec-edgar/postgres-scheduler.js'
import { runGuruFilingDiscoveryOnce, runGuruFilingDiscoveryWorker } from './institutional/discovery-worker.js'
import { runWorkerCli, type WorkerRuntimeContext } from './infra/worker-runtime.js'

const env = process.env
const userAgent = env.SEC_USER_AGENT?.trim()
const intervalHours = Number(env.GURU_SEC_DISCOVERY_INTERVAL_HOURS ?? 24)

function optionsFor(context: WorkerRuntimeContext) {
  if (!userAgent || !userAgent.includes('@'))
    throw new Error('SEC_USER_AGENT must include application name and contact email')
  const sec = createSecEdgarService(userAgent, undefined, createPostgresSecSharedScheduler(context.db))
  return {
    db: context.db,
    sec,
    workerId: context.workerId,
    pollMs: context.intervalMs,
    intervalMs: intervalHours * 60 * 60_000,
    signal: context.signal,
    logger: console,
  }
}

await runWorkerCli({
  intervalEnv: 'GURU_SEC_DISCOVERY_POLL_MS',
  defaultIntervalMs: 5_000,
  workerIdEnv: 'GURU_SEC_DISCOVERY_WORKER_ID',
  workerIdPrefix: 'guru-sec-discovery',
  onceOperation: 'guru_13f_discovery_once',
  startedOperation: 'guru_13f_discovery_started',
  failedOperation: 'guru_13f_discovery_worker',
  errorCode: 'SEC_13F_WORKER_RUNTIME',
  validate() {
    if (!userAgent || !userAgent.includes('@'))
      throw new Error('SEC_USER_AGENT must include application name and contact email')
    if (!Number.isInteger(intervalHours) || intervalHours < 1 || intervalHours > 168)
      throw new Error('GURU_SEC_DISCOVERY_INTERVAL_HOURS must be an integer between 1 and 168')
  },
  startedFields: ({ intervalMs }) => ({ pollMs: intervalMs, intervalHours }),
  async runOnce(context) {
    const result = await runGuruFilingDiscoveryOnce(optionsFor(context))
    return {
      status: result.status,
      managerId: 'managerId' in result ? result.managerId.toString() : undefined,
      periodEnd: 'periodEnd' in result ? result.periodEnd : undefined,
      snapshotId: 'snapshotId' in result ? result.snapshotId.toString() : undefined,
      changed: 'changed' in result ? result.changed : undefined,
      jobId: 'jobId' in result ? result.jobId.toString() : undefined,
      discovered: 'discovered' in result ? result.discovered : undefined,
      processed: 'processed' in result ? result.processed : undefined,
      completed: 'completed' in result ? result.completed : undefined,
      errorCode: 'errorCode' in result ? result.errorCode : undefined,
    }
  },
  async runLoop(context) {
    await runGuruFilingDiscoveryWorker(optionsFor(context))
  },
})
