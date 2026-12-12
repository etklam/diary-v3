import {
  createLatestCompletedUsEquitySessionResolver,
  createVerifiedUsEquityCalendarProvider,
} from './research-studio/sources.js'
import { createResearchStudioService, runResearchWorkerOnce } from './research-studio/service.js'
import { createOpenRouterResearchTransport } from './research-studio/transport.js'
import { runResearchWorker } from './research-studio/worker.js'
import { runWorkerCli } from './infra/worker-runtime.js'

function serviceFor(db: Parameters<typeof createResearchStudioService>[0]['db'], workerId: string) {
  const calendar = createVerifiedUsEquityCalendarProvider()
  return createResearchStudioService({
    db,
    transport: createOpenRouterResearchTransport(),
    latestCompletedSession: createLatestCompletedUsEquitySessionResolver(calendar),
    workerId,
  })
}

await runWorkerCli({
  intervalEnv: 'RESEARCH_WORKER_POLL_MS',
  defaultIntervalMs: 1_000,
  workerIdEnv: 'RESEARCH_WORKER_ID',
  workerIdPrefix: 'research-worker',
  onceOperation: 'research_worker_once',
  startedOperation: 'research_worker_started',
  failedOperation: 'research_worker',
  errorCode: 'RESEARCH_WORKER_RUNTIME',
  startedFields: ({ intervalMs }) => ({ pollMs: intervalMs }),
  async runOnce({ db, workerId }) {
    const result = await runResearchWorkerOnce(serviceFor(db, workerId))
    return { processed: result !== null, executionStatus: result?.executionStatus ?? null }
  },
  async runLoop({ db, workerId, intervalMs, signal, logger }) {
    await runResearchWorker(serviceFor(db, workerId), { pollMs: intervalMs, signal, logger })
  },
})
