import { runAiReportOnce, runAiWorker, safeAiErrorCode } from './ai-reports/worker.js'
import { runWorkerCli } from './infra/worker-runtime.js'

await runWorkerCli({
  intervalEnv: 'AI_WORKER_INTERVAL_MS',
  defaultIntervalMs: 1_000,
  workerIdEnv: 'AI_WORKER_ID',
  workerIdPrefix: 'ai-worker',
  onceOperation: 'ai_report_worker_once',
  startedOperation: 'ai_report_worker_started',
  failedOperation: 'ai_report_worker',
  errorCode: 'AI_PROVIDER_UNAVAILABLE',
  startedFields: ({ intervalMs }) => ({ intervalMs }),
  failedFields: error => ({ errorCode: safeAiErrorCode(error) }),
  async runOnce({ db, workerId }) {
    const result = await runAiReportOnce({ db, workerId })
    return {
      status: result.status,
      reportId: 'reportId' in result ? result.reportId.toString() : undefined,
      errorCode: 'errorCode' in result ? result.errorCode : undefined,
    }
  },
  async runLoop({ db, workerId, intervalMs, signal, logger }) {
    await runAiWorker({ db, workerId, intervalMs, signal, logger })
  },
})
