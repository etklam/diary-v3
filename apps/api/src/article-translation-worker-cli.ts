import { runArticleTranslationOnce, runArticleTranslationWorker } from './article-translations/worker.js'
import { runWorkerCli } from './infra/worker-runtime.js'

await runWorkerCli({
  intervalEnv: 'ARTICLE_TRANSLATION_WORKER_POLL_MS',
  defaultIntervalMs: 1_000,
  workerIdEnv: 'ARTICLE_TRANSLATION_WORKER_ID',
  workerIdPrefix: 'article-translation-worker',
  onceOperation: 'article_translation_worker_once',
  startedOperation: 'article_translation_worker_started',
  failedOperation: 'article_translation_worker',
  errorCode: 'ARTICLE_TRANSLATION_WORKER_RUNTIME',
  startedFields: ({ intervalMs }) => ({ pollMs: intervalMs }),
  async runOnce({ db, workerId, signal }) {
    const result = await runArticleTranslationOnce({ db, workerId, signal })
    return {
      status: result.status,
      jobId: 'jobId' in result ? result.jobId.toString() : undefined,
      errorCode: 'errorCode' in result ? result.errorCode : undefined,
    }
  },
  async runLoop({ db, workerId, intervalMs, signal }) {
    await runArticleTranslationWorker({ db, workerId, signal, pollMs: intervalMs })
  },
})
