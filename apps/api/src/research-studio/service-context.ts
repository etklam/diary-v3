import type {
  ErrorCode,
  ResearchDraft,
  ResearchGenerateRequest,
  ResearchHandoffRequest,
  ResearchInstrumentProfile,
  ResearchMethodProfile,
  ResearchRevisionRequest,
  ResearchRunDetail,
} from '@diary/contracts'
import {
  researchAttempts,
  researchBudgetSessions,
  researchEvidenceSnapshots,
  researchInstrumentProfiles,
  researchMethodProfiles,
  researchProviderConfigs,
  researchRevisions,
  researchRuns,
  researchRuntimeState,
  type Database,
} from '@diary/db'
import type { z } from 'zod'
import type {
  ResearchEvidence,
  researchGenerateResponseSchema,
  researchHandoffResponseSchema,
  researchProviderSettingsSchema,
  researchRevisionSchema,
  researchRunListQuerySchema,
  researchRunListResponseSchema,
  researchRunSummarySchema,
  researchRuntimeResponseSchema,
  researchRuntimeUpdateSchema,
  researchSettingsResponseSchema,
} from '@diary/contracts'
import type { ResearchSourcePolicy } from './source-policy.js'
import type {
  ResearchEvidenceProvider,
  ResearchLatestCompletedSession,
  ResearchTransport,
  ResearchTransportResponse,
} from './types.js'

export type ResearchTransaction = Parameters<Parameters<Database['transaction']>[0]>[0]
export type ResearchRuntimeRow = typeof researchRuntimeState.$inferSelect
export type ResearchAttemptRow = typeof researchAttempts.$inferSelect

type ResearchBudgetRow = typeof researchBudgetSessions.$inferSelect
type ResearchRunRow = typeof researchRuns.$inferSelect
type ResearchMethodRow = typeof researchMethodProfiles.$inferSelect
type ResearchInstrumentRow = typeof researchInstrumentProfiles.$inferSelect
type ResearchSnapshotRow = typeof researchEvidenceSnapshots.$inferSelect
type ResearchRevisionRow = typeof researchRevisions.$inferSelect
type ResearchProviderRow = typeof researchProviderConfigs.$inferSelect

export type ResearchRunRowType = ResearchRunRow
export type ResearchAttemptView = z.infer<typeof researchGenerateResponseSchema>['attempt']

export type ResearchClaimedAttempt = {
  attempt: ResearchAttemptRow
  run: ResearchRunRow & { dispatchStatus: 'SENT'; version: number }
  method: ResearchMethodProfile
  instrument: ResearchInstrumentProfile
  snapshot: ResearchSnapshotRow
  provider: ResearchProviderRow | undefined
  apiKey: string
  payload: string
  timeoutMs: number
}

export type ResearchReviewContext = {
  run: ResearchRunRow
  method: ResearchMethodRow
  instrument: ResearchInstrumentRow
  snapshot: ResearchSnapshotRow
  evidence: ResearchEvidence
}

export interface ResearchServiceOptions {
  db: Database
  now?: () => Date
  transport?: ResearchTransport
  evidenceProvider?: ResearchEvidenceProvider
  latestCompletedSession?: ResearchLatestCompletedSession
  allowSyntheticEvidence?: boolean
  officialSourcePolicies?: readonly ResearchSourcePolicy[]
  resolveApiKey?: (envelope: string) => string
  workerId?: string
}

/**
 * The surface that the decomposed service modules share. Each method group
 * lives in its own module and is attached to the class prototype by the
 * coordinator; the interface is the only type those modules depend on, which
 * keeps the module graph acyclic.
 */
export interface ResearchStudioServiceContext {
  readonly db: Database
  readonly now: () => Date
  readonly transport?: ResearchTransport
  readonly evidenceProvider?: ResearchEvidenceProvider
  readonly latestCompletedSession?: ResearchLatestCompletedSession
  readonly allowSyntheticEvidence: boolean
  readonly officialSourcePolicies: readonly ResearchSourcePolicy[]
  readonly resolveApiKey: (envelope: string) => string
  readonly workerId: string

  ensureRuntime(tx: Database | ResearchTransaction, lock?: boolean): Promise<ResearchRuntimeRow>
  ensureBudget(tx: Database | ResearchTransaction, lock?: boolean): Promise<ResearchBudgetRow>
  assertRuntimeEnabled(runtime: Pick<ResearchRuntimeRow, 'featureEnabled'>): void

  methods(): Promise<ResearchMethodProfile[]>
  instruments(methodProfileId?: bigint): Promise<ResearchInstrumentProfile[]>
  settings(): Promise<z.infer<typeof researchSettingsResponseSchema>>
  updateRuntime(
    input: z.infer<typeof researchRuntimeUpdateSchema>,
    actorId: bigint,
  ): Promise<z.infer<typeof researchRuntimeResponseSchema>>
  updateProvider(
    input: {
      expectedRevision: number
      baseUrl: string
      model: 'openrouter/free'
      maxInputTokens: number
      maxOutputTokens: number
      timeoutMs: number
      apiKey?: string
    },
    actorId: bigint,
  ): Promise<z.infer<typeof researchProviderSettingsSchema>>

  readProfile(
    methodProfileId: bigint | undefined,
    instrumentProfileId: bigint | undefined,
    symbol: string | undefined,
  ): Promise<{ method: ResearchMethodRow; instrument: ResearchInstrumentRow }>
  prepare(
    actorId: bigint,
    input: {
      instrumentProfileId?: string
      symbol?: string
      methodProfileId?: string
      asOf?: string
      displayTimezone?: string
      synthetic: boolean
    },
  ): Promise<ResearchRunDetail>
  readRun(
    actorId: bigint,
    runId: bigint,
    lock?: boolean,
  ): Promise<{ run: ResearchRunRow; method: ResearchMethodRow; instrument: ResearchInstrumentRow } | undefined>
  summary(actorId: bigint, runId: bigint): Promise<z.infer<typeof researchRunSummarySchema>>
  list(
    actorId: bigint,
    input: z.infer<typeof researchRunListQuerySchema>,
  ): Promise<z.infer<typeof researchRunListResponseSchema>>
  detail(actorId: bigint, runId: bigint, options?: { includeHistory?: boolean }): Promise<ResearchRunDetail>

  activeProvider(): Promise<ResearchProviderRow>
  generate(
    actorId: bigint,
    runId: bigint,
    input: ResearchGenerateRequest,
  ): Promise<z.infer<typeof researchGenerateResponseSchema>>
  attemptView(attempt: ResearchAttemptRow): ResearchAttemptView
  claimAttempt(): Promise<ResearchClaimedAttempt | null>
  bundleHash(): string
  buildResearchPayload(
    method: ResearchMethodProfile,
    instrument: ResearchInstrumentProfile,
    snapshot: ResearchSnapshotRow,
  ): string
  preDispatchFailure(
    tx: ResearchTransaction,
    runtime: ResearchRuntimeRow,
    attempt: ResearchAttemptRow | undefined,
    run: ResearchRunRow | undefined,
    method: ResearchMethodProfile,
    instrument: ResearchInstrumentProfile,
    snapshot: ResearchSnapshotRow | undefined,
    now: Date,
  ): Promise<ErrorCode | null>
  settlePreDispatchFailure(
    tx: ResearchTransaction,
    attempt: ResearchAttemptRow | undefined,
    run: ResearchRunRow | undefined,
    budget: ResearchBudgetRow,
    code: ErrorCode,
    now: Date,
  ): Promise<void>
  expireActiveAttempt(
    tx: ResearchTransaction,
    runtime: ResearchRuntimeRow,
    budget: ResearchBudgetRow,
    now: Date,
  ): Promise<void>
  finishSuccessfulAttempt(
    attemptId: bigint,
    runId: bigint,
    leaseToken: string,
    draft: ResearchDraft,
    method: ResearchMethodProfile,
    content: string,
    bodyHash: string,
    response: ResearchTransportResponse,
  ): Promise<void>
  finishAttempt(
    attemptId: bigint,
    runId: bigint,
    leaseToken: string,
    status: 'FAILED' | 'OUTCOME_UNKNOWN',
    diagnostics: string,
    response: ResearchTransportResponse | null,
  ): Promise<void>
  settleLockedAttempt(
    tx: ResearchTransaction,
    attempt: ResearchAttemptRow,
    run: ResearchRunRow | undefined,
    runtime: ResearchRuntimeRow,
    budget: ResearchBudgetRow,
    status: 'SUCCEEDED' | 'FAILED' | 'OUTCOME_UNKNOWN',
    diagnostics: string | null,
    response: ResearchTransportResponse | null,
    now: Date,
    success?: { revisionNumber: number },
  ): Promise<void>
  runOnce(): Promise<ResearchRunDetail | null>
  cancel(actorId: bigint, runId: bigint): Promise<ResearchRunDetail>

  reviewContext(
    tx: ResearchTransaction,
    actorId: bigint,
    runId: bigint,
    expectedVersion: number,
  ): Promise<ResearchReviewContext>
  createRevision(
    actorId: bigint,
    runId: bigint,
    input: ResearchRevisionRequest,
  ): Promise<z.infer<typeof researchRevisionSchema>>
  importArticleRevision(
    actorId: bigint,
    runId: bigint,
    input: { expectedVersion: number },
  ): Promise<z.infer<typeof researchRevisionSchema>>
  approve(
    actorId: bigint,
    runId: bigint,
    input: { expectedVersion: number; revision: number; bodyHash: string },
  ): Promise<ResearchRunDetail>
  handoff(
    actorId: bigint,
    runId: bigint,
    input: ResearchHandoffRequest,
  ): Promise<z.infer<typeof researchHandoffResponseSchema>>
}

/** Unused alias retained for modules that need the raw revision row type. */
export type ResearchRevisionRowType = ResearchRevisionRow
