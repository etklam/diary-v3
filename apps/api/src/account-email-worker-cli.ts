import { runAccountEmailWorker, runAccountEmailWorkerOnce } from './account-email/worker.js'
import { runWorkerCli } from './infra/worker-runtime.js'

await runWorkerCli({
  intervalEnv: 'MAIL_WORKER_POLL_MS',
  defaultIntervalMs: 1_000,
  workerIdEnv: 'MAIL_WORKER_ID',
  workerIdPrefix: 'mail-worker',
  onceOperation: 'mail_worker_once',
  startedOperation: 'mail_worker_started',
  failedOperation: 'mail_worker',
  errorCode: 'MAIL_WORKER_RUNTIME',
  startedFields: ({ intervalMs }) => ({ pollMs: intervalMs }),
  async runOnce({ db, pool, workerId }) {
    const result = await runAccountEmailWorkerOnce({ db, pool, workerId })
    return { status: result.status }
  },
  async runLoop({ db, pool, workerId, intervalMs, signal }) {
    await runAccountEmailWorker({ db, pool, workerId, pollMs: intervalMs, signal })
  },
})
