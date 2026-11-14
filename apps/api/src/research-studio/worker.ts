import { setTimeout as delay } from 'node:timers/promises'
import type { ResearchStudioService } from './service.js'

export type ResearchWorkerOptions = {
  pollMs?: number
  signal?: AbortSignal
  logger?: { error?(message: string, context: Record<string, unknown>): void }
}

export async function runResearchWorker(
  service: ResearchStudioService,
  options: ResearchWorkerOptions = {},
): Promise<void> {
  const pollMs = options.pollMs ?? 1_000
  if (!Number.isInteger(pollMs) || pollMs < 250 || pollMs > 60_000)
    throw new RangeError('Research worker poll interval must be 250–60000 ms')
  while (!options.signal?.aborted) {
    try {
      await service.runOnce()
    } catch (error) {
      // A transient database fault must not end the loop: the next poll
      // re-claims the same work instead of waiting for a supervisor restart.
      options.logger?.error?.('Research worker cycle failed', {
        operation: 'research_worker',
        errorName: error instanceof Error ? error.name : 'Error',
      })
    }
    if (options.signal?.aborted) break
    try {
      await delay(pollMs, undefined, { signal: options.signal })
    } catch (error) {
      if (options.signal?.aborted) break
      throw error
    }
  }
}
