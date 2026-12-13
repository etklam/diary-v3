import { randomUUID } from 'node:crypto'
import type { Database } from '@diary/db'
import { decryptAiSecret } from '../infra/secrets.js'
import * as preparationService from './preparation-service.js'
import * as revisionPublication from './revision-publication.js'
import type { ResearchServiceOptions, ResearchStudioServiceContext } from './service-context.js'
import * as settingsService from './settings-service.js'
import type { ResearchEvidenceProvider, ResearchLatestCompletedSession, ResearchTransport } from './types.js'
import * as workerExecution from './worker-execution.js'

export { ResearchServiceError } from './errors.js'
export type {
  ResearchEvidencePreparation,
  ResearchEvidenceProvider,
  ResearchLatestCompletedSession,
  ResearchTransport,
  ResearchTransportRequest,
  ResearchTransportResponse,
} from './types.js'
export type { ResearchServiceOptions } from './service-context.js'

/**
 * Research Studio facade.
 *
 * The service body is split into cohesive prototype modules (settings,
 * preparation, worker execution and revision/publication) so each file owns
 * one concern. This class keeps the single constructed identity and all
 * exported behaviour that routes, the worker CLI and integration tests use.
 */
class ResearchStudioServiceImpl {
  readonly db: Database
  readonly now: () => Date
  readonly transport?: ResearchTransport
  readonly evidenceProvider?: ResearchEvidenceProvider
  readonly latestCompletedSession?: ResearchLatestCompletedSession
  readonly allowSyntheticEvidence: boolean
  readonly officialSourcePolicies: ResearchStudioServiceContext['officialSourcePolicies']
  readonly resolveApiKey: (envelope: string) => string
  readonly workerId: string

  constructor(options: ResearchServiceOptions) {
    this.db = options.db
    this.now = options.now ?? (() => new Date())
    this.transport = options.transport
    this.evidenceProvider = options.evidenceProvider
    this.latestCompletedSession = options.latestCompletedSession
    this.allowSyntheticEvidence = options.allowSyntheticEvidence === true
    this.officialSourcePolicies = options.officialSourcePolicies ?? []
    this.resolveApiKey = options.resolveApiKey ?? (envelope => decryptAiSecret(envelope, 'research-openrouter'))
    this.workerId = options.workerId ?? `research-worker-${randomUUID()}`
  }
}

Object.assign(
  ResearchStudioServiceImpl.prototype,
  settingsService,
  preparationService,
  workerExecution,
  revisionPublication,
)

/**
 * The service surface combines the constructed identity with the prototype
 * method modules. The cast is the single boundary where the dynamically
 * attached modules become the public type.
 */
export type ResearchStudioService = ResearchStudioServiceImpl & ResearchStudioServiceContext

export const ResearchStudioService = ResearchStudioServiceImpl as unknown as new (
  options: ResearchServiceOptions,
) => ResearchStudioService

export async function runResearchOnce(service: ResearchStudioService) {
  return service.runOnce()
}

export function createResearchStudioService(options: ResearchServiceOptions): ResearchStudioService {
  return new ResearchStudioService(options)
}

export async function runResearchWorkerOnce(service: ResearchStudioService) {
  return service.runOnce()
}

export { reserveResearchLiveDispatch } from './service-helpers.js'
