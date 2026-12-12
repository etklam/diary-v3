import { runPendingGuruAnalysisInvalidationOnce } from './guru-analysis/service.js'
import { runGuruAnalysisOnce, runGuruAnalysisWorker } from './guru-analysis/worker.js'
import { runWorkerCli, sleepAbortable } from './infra/worker-runtime.js'

await runWorkerCli({
  intervalEnv: 'GURU_ANALYSIS_POLL_MS',
  defaultIntervalMs: 2_000,
  workerIdEnv: 'GURU_ANALYSIS_WORKER_ID',
  workerIdPrefix: 'guru-analysis',
  onceOperation: 'guru_analysis_once',
  startedOperation: 'guru_analysis_started',
  failedOperation: 'guru_analysis_worker',
  errorCode: 'GURU_ANALYSIS_WORKER_RUNTIME',
  startedFields: ({ intervalMs }) => ({ intervalMs }),
  async runOnce(context) {
    // Invalidation runs first so a rebuilt quarter is never generated against stale input.
    const invalidation = await runPendingGuruAnalysisInvalidationOnce(context.db)
    const result = await runGuruAnalysisOnce({
      db: context.db,
      workerId: context.workerId,
      signal: context.signal,
      logger: console,
    })
    return {
      status: result.status,
      runId: 'runId' in result ? result.runId.toString() : undefined,
      errorCode: 'errorCode' in result ? result.errorCode : undefined,
      invalidation: invalidation?.status,
    }
  },
  async background({ db, intervalMs, signal }) {
    while (!signal.aborted) {
      try {
        while (await runPendingGuruAnalysisInvalidationOnce(db)) {
          /* drain the outbox */
        }
      } catch {
        console.error(JSON.stringify({ operation: 'guru_analysis_invalidation', status: 'failed' }))
      }
      await sleepAbortable(intervalMs, signal)
    }
  },
  async runLoop(context) {
    await runGuruAnalysisWorker({
      db: context.db,
      workerId: context.workerId,
      intervalMs: context.intervalMs,
      signal: context.signal,
      logger: console,
    })
  },
})
