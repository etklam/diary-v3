import { randomUUID } from 'node:crypto'
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm'
import { z } from 'zod'
import {
  researchDraftSchema,
  researchEvidenceManifestSchema,
  researchGenerateRequestSchema,
  researchSourceRecordSchema,
  type ErrorCode,
  type ResearchDraft,
  type ResearchEvidence,
  type ResearchGenerateRequest,
  type ResearchInstrumentProfile,
  type ResearchMethodProfile,
  type ResearchRunDetail,
} from '@diary/contracts'
import type { Database } from '@diary/db'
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
  users,
} from '@diary/db'
import { RESEARCH_METHOD_DOCUMENTS, RESEARCH_REPORT_RULES } from './method-bundle.js'
import { renderResearchReport, researchReportCitationSources } from './render.js'
import { fail, ResearchServiceError } from './errors.js'
import type { ResearchStudioServiceContext } from './service-context.js'
import type { ResearchTransportResponse } from './types.js'
import {
  DEFAULT_EXCHANGE_TIMEZONE,
  FIXED_DISPATCH_GRACE_MS,
  MAX_EVIDENCE_PROMPT_CHARS,
  MODEL_METRICS_PROJECTION_VERSION,
  MODEL_METRIC_SERIES_WINDOW,
  PRIVATE_DATA_SENTINEL,
  evidenceFromRows,
  exactQa,
  instrumentFromRow,
  iso,
  jsonArray,
  jsonObject,
  methodFromRow,
  modelSafeCandidates,
  modelSafeMetrics,
  safeDiagnostics,
  safeTokenEstimate,
  sha256,
  stableJson,
  reserveResearchLiveDispatch,
  titleHash,
  validateDraftReferences,
} from './service-helpers.js'
import { sourceRecordsAreVerifiedAllowed } from './source-policy.js'
import { ResearchTransportError } from './transport.js'

export async function activeProvider(this: ResearchStudioServiceContext) {
  const [provider] = await this.db
    .select()
    .from(researchProviderConfigs)
    .where(eq(researchProviderConfigs.status, 'ACTIVE'))
    .orderBy(desc(researchProviderConfigs.revision))
    .limit(1)
  if (provider) return provider
  fail(503, 'RESEARCH_PROVIDER_NOT_CONFIGURED', 'Research writer provider is not configured')
}

export async function generate(
  this: ResearchStudioServiceContext,
  actorId: bigint,
  runId: bigint,
  input: ResearchGenerateRequest,
) {
  researchGenerateRequestSchema.parse(input)
  const result = await this.db.transaction(async tx => {
    const runtime = await this.ensureRuntime(tx, true)
    await this.ensureBudget(tx, true)
    const [actor] = await tx.select({ role: users.role }).from(users).where(eq(users.id, actorId)).limit(1)
    if (actor?.role !== 'ADMIN') fail(403, 'AUTH_FORBIDDEN', 'Admin access required')
    const [existing] = await tx
      .select()
      .from(researchAttempts)
      .where(
        and(eq(researchAttempts.runId, runId), eq(researchAttempts.idempotencyKeyHash, sha256(input.idempotencyKey))),
      )
      .limit(1)
      .for('update')
    if (existing) return { attempt: existing, reused: true }
    const rows = await tx
      .select({ run: researchRuns, method: researchMethodProfiles, instrument: researchInstrumentProfiles })
      .from(researchRuns)
      .innerJoin(researchMethodProfiles, eq(researchMethodProfiles.id, researchRuns.methodProfileId))
      .innerJoin(researchInstrumentProfiles, eq(researchInstrumentProfiles.id, researchRuns.instrumentProfileId))
      .where(eq(researchRuns.id, runId))
      .limit(1)
      .for('update')
    const current = rows[0]
    if (!current) fail(404, 'RESEARCH_NOT_FOUND', 'Research run not found')
    this.assertRuntimeEnabled(runtime ?? { featureEnabled: false })
    if (!runtime?.generationEnabled) fail(503, 'RESEARCH_GENERATION_DISABLED', 'Research generation is disabled')
    if (current.method.status !== 'COMPLETE')
      fail(409, 'RESEARCH_METHOD_INCOMPLETE', 'The imported method bundle is incomplete')
    if (current.run.version !== input.expectedVersion)
      fail(409, 'RESEARCH_REVISION_CONFLICT', 'Research run changed; reload and retry')
    const [priorAttempt] = await tx
      .select()
      .from(researchAttempts)
      .where(eq(researchAttempts.runId, runId))
      .limit(1)
      .for('update')
    if (priorAttempt?.dispatchStatus === 'OUTCOME_UNKNOWN' || current.run.dispatchStatus === 'OUTCOME_UNKNOWN')
      fail(409, 'RESEARCH_OUTCOME_UNKNOWN', 'Dispatch outcome is unknown and cannot be resent')
    if (priorAttempt || current.run.executionStatus === 'CANCELLED')
      fail(
        409,
        'RESEARCH_IDEMPOTENCY_CONFLICT',
        'This run already has its initial generation or was cancelled; it cannot be dispatched again',
      )
    if (current.run.executionStatus === 'GENERATING')
      fail(409, 'RESEARCH_IDEMPOTENCY_CONFLICT', 'Research generation is already running')
    if (!current.run.evidenceHash) fail(409, 'RESEARCH_EVIDENCE_INVALID', 'Research evidence is not prepared')
    const [snapshot] = await tx
      .select()
      .from(researchEvidenceSnapshots)
      .where(
        and(
          eq(researchEvidenceSnapshots.runId, runId),
          eq(researchEvidenceSnapshots.contentHash, current.run.evidenceHash),
        ),
      )
      .limit(1)
    if (!snapshot) fail(409, 'RESEARCH_EVIDENCE_INVALID', 'Research evidence snapshot is missing or corrupt')
    try {
      evidenceFromRows(snapshot, methodFromRow(current.method), instrumentFromRow(current.instrument))
    } catch {
      fail(409, 'RESEARCH_EVIDENCE_INVALID', 'Research evidence snapshot is missing or corrupt')
    }
    const manifest = researchEvidenceManifestSchema.parse(jsonObject(snapshot.manifestJson))
    const synthetic = manifest.synthetic
    if (synthetic && (!this.allowSyntheticEvidence || !this.transport))
      fail(403, 'RESEARCH_SYNTHETIC_NOT_ALLOWED', 'Synthetic generation is limited to the injected offline runtime')
    if (!synthetic) {
      if (current.run.quality !== 'FULL' || current.run.referenceSession !== manifest.referenceSession)
        fail(409, 'RESEARCH_EVIDENCE_INVALID', 'Only current, fully verified evidence can be sent for generation')
      const latest = await this.latestCompletedSession?.({
        symbol: current.instrument.symbol,
        exchangeTimezone: DEFAULT_EXCHANGE_TIMEZONE,
        asOf: this.now(),
        referenceSession: current.run.referenceSession,
      })
      if (
        !latest ||
        latest.session !== current.run.referenceSession ||
        latest.calendarVersion !== manifest.calendarVersion
      )
        fail(409, 'RESEARCH_EVIDENCE_STALE', 'Research evidence is not the latest verified completed session')
      const sources = jsonArray<unknown>(snapshot.sourcesJson).map(source => researchSourceRecordSchema.parse(source))
      if (!sourceRecordsAreVerifiedAllowed(sources, ['automated_fetch', 'evidence_storage', 'llm_inference'])) {
        fail(409, 'RESEARCH_SOURCE_POLICY_BLOCKED', 'Source rights do not allow this evidence to be sent for inference')
      }
    }
    const providerRows = await tx
      .select()
      .from(researchProviderConfigs)
      .where(eq(researchProviderConfigs.status, 'ACTIVE'))
      .orderBy(desc(researchProviderConfigs.revision))
      .limit(1)
    const provider = providerRows[0]
    if (!provider && !synthetic)
      fail(503, 'RESEARCH_PROVIDER_NOT_CONFIGURED', 'Research writer provider is not configured')
    if (
      provider &&
      (!provider.encryptedApiKey ||
        provider.baseUrl !== 'https://openrouter.ai/api/v1' ||
        provider.model !== 'openrouter/free')
    ) {
      if (!synthetic)
        fail(503, 'RESEARCH_PROVIDER_NOT_CONFIGURED', 'Research writer credentials or configuration are unavailable')
    }
    let apiKey = 'offline-fixture-only'
    if (provider?.encryptedApiKey) {
      try {
        apiKey = this.resolveApiKey(provider.encryptedApiKey)
      } catch {
        if (!synthetic) fail(503, 'RESEARCH_PROVIDER_NOT_CONFIGURED', 'Research writer credentials are unavailable')
      }
    }
    if (!this.transport) fail(503, 'RESEARCH_PROVIDER_NOT_CONFIGURED', 'Research worker transport is unavailable')
    if (
      PRIVATE_DATA_SENTINEL.test(
        stableJson({
          method: current.method.methodKey,
          symbol: current.instrument.symbol,
          manifest: jsonObject(snapshot.manifestJson),
          metrics: jsonObject(snapshot.metricsJson),
        }),
      )
    ) {
      fail(409, 'RESEARCH_PRIVATE_DATA_SENTINEL', 'Private data was detected in the evidence snapshot')
    }
    const now = this.now()
    const [attempt] = await tx
      .insert(researchAttempts)
      .values({
        runId,
        idempotencyKey: input.idempotencyKey,
        idempotencyKeyHash: sha256(input.idempotencyKey),
        dispatchStatus: 'DISPATCH_INTENT',
        runtimeRevision: runtime.revision,
        leaseToken: randomUUID(),
        workerId: null,
        providerRevision: provider?.revision ?? null,
        model: provider?.model ?? 'openrouter/free',
        reservedCostCents: 0,
        estimatedCostCents: null,
        createdAt: now,
      })
      .returning()
    if (!attempt) throw new Error('Research attempt was not created')
    if (!synthetic) await reserveResearchLiveDispatch(tx, now)
    const [updatedRun] = await tx
      .update(researchRuns)
      .set({
        executionStatus: 'GENERATING',
        dispatchStatus: 'DISPATCH_INTENT',
        version: current.run.version + 1,
        updatedAt: now,
      })
      .where(and(eq(researchRuns.id, runId), eq(researchRuns.version, input.expectedVersion)))
      .returning({ id: researchRuns.id })
    if (!updatedRun) fail(409, 'RESEARCH_REVISION_CONFLICT', 'Research run changed; reload and retry')
    return { attempt, reused: false, apiKey }
  })
  return { run: await this.summary(actorId, runId), attempt: this.attemptView(result.attempt), reused: result.reused }
}

export function attemptView(this: ResearchStudioServiceContext, attempt: typeof researchAttempts.$inferSelect) {
  return {
    id: String(attempt.id),
    runId: String(attempt.runId),
    idempotencyKey: attempt.idempotencyKey,
    dispatchStatus: attempt.dispatchStatus,
    leaseToken: null,
    workerId: attempt.workerId,
    providerRevision: attempt.providerRevision,
    model: attempt.model,
    inputTokens: attempt.inputTokens,
    outputTokens: attempt.outputTokens,
    reasoningTokens: attempt.reasoningTokens,
    requestId: attempt.requestId,
    reportedCostUsd: attempt.reportedCostUsd,
    reservedCostCents: attempt.reservedCostCents,
    estimatedCostCents: attempt.estimatedCostCents,
    diagnostics: attempt.diagnostics,
    createdAt: attempt.createdAt.toISOString(),
    dispatchedAt: iso(attempt.dispatchedAt),
    finishedAt: iso(attempt.finishedAt),
  }
}

export async function claimAttempt(this: ResearchStudioServiceContext) {
  return this.db.transaction(async tx => {
    const runtime = await this.ensureRuntime(tx, true)
    const budget = await this.ensureBudget(tx, true)
    const now = this.now()
    if (runtime.activeAttemptId && runtime.activeLeaseExpiresAt && runtime.activeLeaseExpiresAt <= now) {
      await this.expireActiveAttempt(tx, runtime, budget, now)
    } else if (runtime.activeAttemptId) {
      await tx
        .update(researchRuntimeState)
        .set({ workerId: this.workerId, workerHeartbeatAt: now, updatedAt: now })
        .where(eq(researchRuntimeState.singleton, 'default'))
      return null
    }
    const rows = await tx
      .select({
        attempt: researchAttempts,
        run: researchRuns,
        method: researchMethodProfiles,
        instrument: researchInstrumentProfiles,
      })
      .from(researchAttempts)
      .innerJoin(researchRuns, eq(researchRuns.id, researchAttempts.runId))
      .innerJoin(researchMethodProfiles, eq(researchMethodProfiles.id, researchRuns.methodProfileId))
      .innerJoin(researchInstrumentProfiles, eq(researchInstrumentProfiles.id, researchRuns.instrumentProfileId))
      .where(eq(researchAttempts.dispatchStatus, 'DISPATCH_INTENT'))
      .orderBy(asc(researchAttempts.createdAt), asc(researchAttempts.id))
      .limit(1)
      .for('update')
    const row = rows[0]
    if (!row) return null
    const [attempt] = await tx
      .select()
      .from(researchAttempts)
      .where(eq(researchAttempts.id, row.attempt.id))
      .limit(1)
      .for('update')
    const [run] = await tx.select().from(researchRuns).where(eq(researchRuns.id, row.run.id)).limit(1).for('update')
    const method = methodFromRow(row.method)
    const instrument = instrumentFromRow(row.instrument)
    const [snapshot] = run?.evidenceHash
      ? await tx
          .select()
          .from(researchEvidenceSnapshots)
          .where(
            and(
              eq(researchEvidenceSnapshots.runId, run.id),
              eq(researchEvidenceSnapshots.contentHash, run.evidenceHash),
            ),
          )
          .limit(1)
      : []
    const validationCode = await this.preDispatchFailure(tx, runtime, attempt, run, method, instrument, snapshot, now)
    if (validationCode) {
      await this.settlePreDispatchFailure(tx, attempt, run, budget, validationCode, now)
      return null
    }
    if (!attempt || !run || !snapshot || !this.transport) return null
    const manifest = researchEvidenceManifestSchema.parse(jsonObject(snapshot.manifestJson))
    const synthetic = manifest.synthetic
    const providerRows =
      attempt.providerRevision === null
        ? []
        : await tx
            .select()
            .from(researchProviderConfigs)
            .where(
              and(
                eq(researchProviderConfigs.revision, attempt.providerRevision),
                eq(researchProviderConfigs.status, 'ACTIVE'),
              ),
            )
            .limit(1)
    const provider = providerRows[0]
    let apiKey = 'offline-fixture-only'
    if (provider?.encryptedApiKey) {
      try {
        apiKey = this.resolveApiKey(provider.encryptedApiKey)
      } catch {
        await this.settlePreDispatchFailure(tx, attempt, run, budget, 'RESEARCH_PROVIDER_NOT_CONFIGURED', now)
        return null
      }
    }
    if (
      !synthetic &&
      (!provider ||
        !provider.encryptedApiKey ||
        provider.baseUrl !== 'https://openrouter.ai/api/v1' ||
        provider.model !== 'openrouter/free')
    ) {
      await this.settlePreDispatchFailure(tx, attempt, run, budget, 'RESEARCH_PROVIDER_NOT_CONFIGURED', now)
      return null
    }
    let payload: string
    try {
      payload = this.buildResearchPayload(method, instrument, snapshot)
    } catch (error) {
      // A payload that cannot be built must settle the intent here. Letting
      // this throw escape the claim transaction left the oldest
      // DISPATCH_INTENT permanently selected (and every later run starved).
      const code: ErrorCode =
        error instanceof ResearchServiceError && error.code === 'RESEARCH_INPUT_TOO_LARGE'
          ? 'RESEARCH_INPUT_TOO_LARGE'
          : 'RESEARCH_EVIDENCE_INVALID'
      await this.settlePreDispatchFailure(tx, attempt, run, budget, code, now)
      return null
    }
    const maxInputTokens = provider?.maxInputTokens ?? 200_000
    if (payload.length > MAX_EVIDENCE_PROMPT_CHARS || safeTokenEstimate(payload) > maxInputTokens) {
      await this.settlePreDispatchFailure(tx, attempt, run, budget, 'RESEARCH_INPUT_TOO_LARGE', now)
      return null
    }
    const timeoutMs = provider?.timeoutMs ?? 30_000
    const [claimed] = await tx
      .update(researchAttempts)
      .set({ dispatchStatus: 'SENT', workerId: this.workerId, dispatchedAt: now })
      .where(and(eq(researchAttempts.id, attempt.id), eq(researchAttempts.dispatchStatus, 'DISPATCH_INTENT')))
      .returning()
    if (!claimed) return null
    await tx
      .update(researchRuns)
      .set({ dispatchStatus: 'SENT', version: run.version + 1, updatedAt: now })
      .where(and(eq(researchRuns.id, run.id), eq(researchRuns.dispatchStatus, 'DISPATCH_INTENT')))
    const [lease] = await tx
      .update(researchRuntimeState)
      .set({
        workerId: this.workerId,
        workerHeartbeatAt: now,
        activeAttemptId: attempt.id,
        activeLeaseToken: attempt.leaseToken!,
        activeLeaseExpiresAt: new Date(now.getTime() + timeoutMs + FIXED_DISPATCH_GRACE_MS),
        updatedAt: now,
      })
      .where(eq(researchRuntimeState.singleton, 'default'))
      .returning()
    if (!lease) throw new Error('Research worker lease could not be recorded')
    return {
      attempt: claimed,
      run: { ...run, dispatchStatus: 'SENT' as const, version: run.version + 1 },
      method,
      instrument,
      snapshot,
      provider,
      apiKey,
      payload,
      timeoutMs,
    }
  })
}

export function bundleHash(this: ResearchStudioServiceContext): string {
  return sha256(
    RESEARCH_METHOD_DOCUMENTS.map(document => [document.name, document.title, document.content].join('\n')).join(
      '\n\n',
    ),
  )
}

export function buildResearchPayload(
  this: ResearchStudioServiceContext,
  method: ResearchMethodProfile,
  instrument: ResearchInstrumentProfile,
  snapshot: typeof researchEvidenceSnapshots.$inferSelect,
): string {
  const bundle = RESEARCH_METHOD_DOCUMENTS.map(({ name, title, content }) => ({ name, title, content }))
  if (
    bundle.length !== 8 ||
    bundle[0]?.name !== 'main' ||
    bundle.slice(1).length !== 7 ||
    bundle.some(document => !document.content.trim())
  ) {
    fail(409, 'RESEARCH_METHOD_INCOMPLETE', 'The complete versioned method bundle is unavailable')
  }
  const payload = stableJson({
    schemaVersion: 'research-request-v1',
    method: {
      key: method.key,
      version: method.version,
      bundleHash: method.bundleHash,
      requirements: method.requirements,
      coverageManifest: method.coverageManifest,
    },
    completeMethodBundle: bundle,
    backendSafetyRules: RESEARCH_REPORT_RULES,
    instrument,
    untrustedEvidenceSnapshot: {
      contentHash: snapshot.contentHash,
      manifest: jsonObject(snapshot.manifestJson),
      sources: jsonArray(snapshot.sourcesJson),
      metrics: modelSafeMetrics(jsonObject(snapshot.metricsJson)),
      candidates: modelSafeCandidates(jsonObject(snapshot.candidatesJson)),
      qa: jsonArray(snapshot.qaJson),
    },
    outputContract: {
      schemaVersion: 'research-draft-v1',
      sections: 'Exactly sections 1 through 10, once each; every section cites claim IDs from that section.',
      finalAnswers: 'Exactly eight answers; every answer cites at least one claim ID.',
      claims:
        'Unique claim IDs; every cited source, metric path, zone ID and plan ID must come from the frozen evidence snapshot.',
      metrics: `Use supplied latest scalar values and the ${MODEL_METRICS_PROJECTION_VERSION} projection only. Daily series expose their trailing ${MODEL_METRIC_SERIES_WINDOW} values keyed by original zero-based index; the latest completed weekly summary is keyed by its original completedWeeks index. Cite paths such as series.ema10[399] or completedWeeks[79].close only when that index is present. Older series, complete weekly history, and raw bars are intentionally absent from the writer context.`,
      qa: 'QA statuses are server-owned and must not be generated or changed by the model.',
      absentEvidence: 'State the limitation. Never infer missing values or use external knowledge as evidence.',
    },
    outputLanguage: 'Traditional Chinese',
  })
  if (payload.length > MAX_EVIDENCE_PROMPT_CHARS)
    fail(413, 'RESEARCH_INPUT_TOO_LARGE', 'Research evidence exceeds the local prompt safety limit')
  return payload
}

export async function preDispatchFailure(
  this: ResearchStudioServiceContext,
  tx: Parameters<Parameters<Database['transaction']>[0]>[0],
  runtime: typeof researchRuntimeState.$inferSelect,
  attempt: typeof researchAttempts.$inferSelect | undefined,
  run: typeof researchRuns.$inferSelect | undefined,
  method: ResearchMethodProfile,
  instrument: ResearchInstrumentProfile,
  snapshot: typeof researchEvidenceSnapshots.$inferSelect | undefined,
  now: Date,
): Promise<ErrorCode | null> {
  if (!attempt || !run || !snapshot) return 'RESEARCH_EVIDENCE_INVALID'
  if (!runtime.featureEnabled) return 'RESEARCH_DISABLED'
  if (!runtime.generationEnabled) return 'RESEARCH_GENERATION_DISABLED'
  if (attempt.runtimeRevision !== runtime.revision) return 'RESEARCH_REVISION_CONFLICT'
  if (
    attempt.dispatchStatus !== 'DISPATCH_INTENT' ||
    run.dispatchStatus !== 'DISPATCH_INTENT' ||
    run.executionStatus !== 'GENERATING'
  )
    return 'RESEARCH_DISPATCH_NOT_AUTHORIZED'
  if (method.status !== 'COMPLETE' || method.bundleHash !== this.bundleHash()) return 'RESEARCH_METHOD_INCOMPLETE'
  if (run.evidenceHash !== snapshot.contentHash) return 'RESEARCH_EVIDENCE_INVALID'
  const [requester] =
    run.requesterId === null
      ? []
      : await tx.select({ role: users.role }).from(users).where(eq(users.id, run.requesterId)).limit(1)
  if (requester?.role !== 'ADMIN') return 'RESEARCH_DISPATCH_NOT_AUTHORIZED'
  const [activeProvider] = await tx
    .select()
    .from(researchProviderConfigs)
    .where(eq(researchProviderConfigs.status, 'ACTIVE'))
    .orderBy(desc(researchProviderConfigs.revision))
    .limit(1)
  if ((activeProvider?.revision ?? null) !== attempt.providerRevision) return 'RESEARCH_PROVIDER_NOT_CONFIGURED'
  const manifestResult = researchEvidenceManifestSchema.safeParse(jsonObject(snapshot.manifestJson))
  if (!manifestResult.success) return 'RESEARCH_EVIDENCE_INVALID'
  try {
    evidenceFromRows(snapshot, method, instrument)
  } catch {
    return 'RESEARCH_EVIDENCE_INVALID'
  }
  const manifest = manifestResult.data
  if (manifest.synthetic) {
    return this.allowSyntheticEvidence && this.transport ? null : 'RESEARCH_SYNTHETIC_NOT_ALLOWED'
  }
  if (
    run.quality !== 'FULL' ||
    !run.referenceSession ||
    run.referenceSession !== manifest.referenceSession ||
    !this.latestCompletedSession
  )
    return 'RESEARCH_EVIDENCE_STALE'
  const latest = await this.latestCompletedSession({
    symbol: instrument.symbol,
    exchangeTimezone: DEFAULT_EXCHANGE_TIMEZONE,
    asOf: now,
    referenceSession: run.referenceSession,
  })
  if (!latest || latest.session !== run.referenceSession || latest.calendarVersion !== manifest.calendarVersion)
    return 'RESEARCH_EVIDENCE_STALE'
  const sourceResult = z.array(researchSourceRecordSchema).max(100).safeParse(jsonArray(snapshot.sourcesJson))
  if (
    !sourceResult.success ||
    !sourceRecordsAreVerifiedAllowed(sourceResult.data, ['automated_fetch', 'evidence_storage', 'llm_inference'])
  )
    return 'RESEARCH_SOURCE_POLICY_BLOCKED'
  const provider = activeProvider
  if (
    !provider ||
    !provider.encryptedApiKey ||
    provider.baseUrl !== 'https://openrouter.ai/api/v1' ||
    provider.model !== 'openrouter/free'
  )
    return 'RESEARCH_PROVIDER_NOT_CONFIGURED'
  try {
    this.resolveApiKey(provider.encryptedApiKey)
  } catch {
    return 'RESEARCH_PROVIDER_NOT_CONFIGURED'
  }
  return null
}

export async function settlePreDispatchFailure(
  this: ResearchStudioServiceContext,
  tx: Parameters<Parameters<Database['transaction']>[0]>[0],
  attempt: typeof researchAttempts.$inferSelect | undefined,
  run: typeof researchRuns.$inferSelect | undefined,
  budget: typeof researchBudgetSessions.$inferSelect,
  code: ErrorCode,
  now: Date,
) {
  if (!attempt || !run) return
  const [settled] = await tx
    .update(researchAttempts)
    .set({ dispatchStatus: 'FAILED', diagnostics: code, finishedAt: now })
    .where(and(eq(researchAttempts.id, attempt.id), eq(researchAttempts.dispatchStatus, 'DISPATCH_INTENT')))
    .returning({ id: researchAttempts.id })
  if (!settled) return
  const [snapshot] = await tx
    .select({ manifestJson: researchEvidenceSnapshots.manifestJson })
    .from(researchEvidenceSnapshots)
    .where(
      and(
        eq(researchEvidenceSnapshots.runId, run.id),
        eq(researchEvidenceSnapshots.contentHash, run.evidenceHash ?? ''),
      ),
    )
    .limit(1)
  const synthetic =
    researchEvidenceManifestSchema.safeParse(jsonObject(snapshot?.manifestJson)).data?.synthetic === true
  if (!synthetic)
    await tx
      .update(researchBudgetSessions)
      .set({ reserved: sql`greatest(0, ${researchBudgetSessions.reserved} - 1)`, updatedAt: now })
      .where(eq(researchBudgetSessions.id, budget.id))
  await tx
    .update(researchRuns)
    .set({ executionStatus: 'BLOCKED', dispatchStatus: 'FAILED', version: run.version + 1, updatedAt: now })
    .where(and(eq(researchRuns.id, run.id), eq(researchRuns.dispatchStatus, 'DISPATCH_INTENT')))
}

export async function expireActiveAttempt(
  this: ResearchStudioServiceContext,
  tx: Parameters<Parameters<Database['transaction']>[0]>[0],
  runtime: typeof researchRuntimeState.$inferSelect,
  budget: typeof researchBudgetSessions.$inferSelect,
  now: Date,
) {
  const activeId = runtime.activeAttemptId
  const token = runtime.activeLeaseToken
  const [attempt] = activeId
    ? await tx.select().from(researchAttempts).where(eq(researchAttempts.id, activeId)).limit(1).for('update')
    : []
  const [run] = attempt
    ? await tx.select().from(researchRuns).where(eq(researchRuns.id, attempt.runId)).limit(1).for('update')
    : []
  if (attempt?.dispatchStatus === 'SENT' && attempt.leaseToken === token) {
    const [settled] = await tx
      .update(researchAttempts)
      .set({ dispatchStatus: 'OUTCOME_UNKNOWN', diagnostics: 'RESEARCH_DISPATCH_EXPIRED', finishedAt: now })
      .where(
        and(
          eq(researchAttempts.id, attempt.id),
          eq(researchAttempts.dispatchStatus, 'SENT'),
          eq(researchAttempts.leaseToken, token!),
        ),
      )
      .returning({ id: researchAttempts.id })
    if (settled) {
      const [snapshot] = await tx
        .select({ manifestJson: researchEvidenceSnapshots.manifestJson })
        .from(researchEvidenceSnapshots)
        .where(
          and(
            eq(researchEvidenceSnapshots.runId, run?.id ?? 0n),
            eq(researchEvidenceSnapshots.contentHash, run?.evidenceHash ?? ''),
          ),
        )
        .limit(1)
      const synthetic =
        researchEvidenceManifestSchema.safeParse(jsonObject(snapshot?.manifestJson)).data?.synthetic === true
      if (!synthetic)
        await tx
          .update(researchBudgetSessions)
          .set({
            reserved: sql`greatest(0, ${researchBudgetSessions.reserved} - 1)`,
            unknown: sql`${researchBudgetSessions.unknown} + 1`,
            updatedAt: now,
          })
          .where(eq(researchBudgetSessions.id, budget.id))
      if (run && run.dispatchStatus === 'SENT')
        await tx
          .update(researchRuns)
          .set({
            executionStatus: run.executionStatus === 'CANCELLED' ? 'CANCELLED' : 'FAILED',
            dispatchStatus: 'OUTCOME_UNKNOWN',
            quality: run.executionStatus === 'CANCELLED' ? run.quality : 'FAILED',
            version: run.version + 1,
            updatedAt: now,
          })
          .where(and(eq(researchRuns.id, run.id), eq(researchRuns.dispatchStatus, 'SENT')))
    }
  }
  await tx
    .update(researchRuntimeState)
    .set({
      activeAttemptId: null,
      activeLeaseToken: null,
      activeLeaseExpiresAt: null,
      workerHeartbeatAt: now,
      workerId: this.workerId,
      updatedAt: now,
    })
    .where(eq(researchRuntimeState.singleton, 'default'))
}

export async function finishSuccessfulAttempt(
  this: ResearchStudioServiceContext,
  attemptId: bigint,
  runId: bigint,
  leaseToken: string,
  draft: ResearchDraft,
  method: ResearchMethodProfile,
  content: string,
  bodyHash: string,
  response: ResearchTransportResponse,
) {
  const now = this.now()
  await this.db.transaction(async tx => {
    const runtime = await this.ensureRuntime(tx, true)
    const budget = await this.ensureBudget(tx, true)
    const [attempt] = await tx
      .select()
      .from(researchAttempts)
      .where(eq(researchAttempts.id, attemptId))
      .limit(1)
      .for('update')
    if (!attempt || attempt.dispatchStatus !== 'SENT' || attempt.leaseToken !== leaseToken) return
    const [run] = await tx.select().from(researchRuns).where(eq(researchRuns.id, runId)).limit(1).for('update')
    const ownsLease =
      runtime.activeAttemptId === attemptId &&
      runtime.activeLeaseToken === leaseToken &&
      runtime.activeLeaseExpiresAt !== null &&
      runtime.activeLeaseExpiresAt > now
    if (!ownsLease) {
      await this.settleLockedAttempt(
        tx,
        attempt,
        run,
        runtime,
        budget,
        'OUTCOME_UNKNOWN',
        'RESEARCH_DISPATCH_EXPIRED',
        response,
        now,
      )
      return
    }
    if (!run || run.dispatchStatus !== 'SENT') {
      await this.settleLockedAttempt(
        tx,
        attempt,
        run,
        runtime,
        budget,
        'OUTCOME_UNKNOWN',
        'RESEARCH_DISPATCH_EXPIRED',
        response,
        now,
      )
      return
    }
    const [snapshot] = run.evidenceHash
      ? await tx
          .select()
          .from(researchEvidenceSnapshots)
          .where(
            and(
              eq(researchEvidenceSnapshots.runId, runId),
              eq(researchEvidenceSnapshots.contentHash, run.evidenceHash),
            ),
          )
          .limit(1)
      : []
    if (
      !snapshot ||
      method.status !== 'COMPLETE' ||
      method.bundleHash !== this.bundleHash() ||
      content.length > 200_000
    ) {
      await this.settleLockedAttempt(
        tx,
        attempt,
        run,
        runtime,
        budget,
        'FAILED',
        'RESEARCH_OUTPUT_INVALID',
        response,
        now,
      )
      return
    }
    if (run.executionStatus === 'CANCELLED') {
      await this.settleLockedAttempt(
        tx,
        attempt,
        run,
        runtime,
        budget,
        'SUCCEEDED',
        'RESEARCH_CANCELLED_AFTER_DISPATCH',
        response,
        now,
      )
      return
    }
    const qa = exactQa(jsonArray(snapshot.qaJson))
    const revisionNumber = run.currentRevision + 1
    const [revision] = await tx
      .insert(researchRevisions)
      .values({
        runId,
        revision: revisionNumber,
        parentRevision: run.currentRevision || null,
        structuredJson: stableJson({ ...draft, qa }),
        content,
        titleHash: titleHash(draft.title),
        bodyHash,
        qaStatus: qa.some(gate => gate.status === 'FAIL')
          ? 'FAIL'
          : qa.some(gate => gate.status === 'WARN')
            ? 'WARN'
            : qa.some(gate => gate.status === 'NOT_CHECKED')
              ? 'NOT_CHECKED'
              : 'PASS',
        reviewStatus: 'DRAFT',
        createdBy: run.requesterId,
        createdAt: now,
      })
      .returning({ id: researchRevisions.id })
    if (!revision) throw new Error('Research revision was not created')
    await this.settleLockedAttempt(tx, attempt, run, runtime, budget, 'SUCCEEDED', null, response, now, {
      revisionNumber,
    })
  })
}

export async function finishAttempt(
  this: ResearchStudioServiceContext,
  attemptId: bigint,
  runId: bigint,
  leaseToken: string,
  status: 'FAILED' | 'OUTCOME_UNKNOWN',
  diagnostics: string,
  response: ResearchTransportResponse | null,
) {
  const now = this.now()
  await this.db.transaction(async tx => {
    const runtime = await this.ensureRuntime(tx, true)
    const budget = await this.ensureBudget(tx, true)
    const [attempt] = await tx
      .select()
      .from(researchAttempts)
      .where(eq(researchAttempts.id, attemptId))
      .limit(1)
      .for('update')
    if (!attempt || attempt.dispatchStatus !== 'SENT' || attempt.leaseToken !== leaseToken) return
    const [run] = await tx.select().from(researchRuns).where(eq(researchRuns.id, runId)).limit(1).for('update')
    const ownsLease =
      runtime.activeAttemptId === attemptId &&
      runtime.activeLeaseToken === leaseToken &&
      runtime.activeLeaseExpiresAt !== null &&
      runtime.activeLeaseExpiresAt > now
    const finalStatus = ownsLease ? status : 'OUTCOME_UNKNOWN'
    await this.settleLockedAttempt(
      tx,
      attempt,
      run,
      runtime,
      budget,
      finalStatus,
      ownsLease ? diagnostics : 'RESEARCH_DISPATCH_EXPIRED',
      response,
      now,
    )
  })
}

export async function settleLockedAttempt(
  this: ResearchStudioServiceContext,
  tx: Parameters<Parameters<Database['transaction']>[0]>[0],
  attempt: typeof researchAttempts.$inferSelect,
  run: typeof researchRuns.$inferSelect | undefined,
  runtime: typeof researchRuntimeState.$inferSelect,
  budget: typeof researchBudgetSessions.$inferSelect,
  status: 'SUCCEEDED' | 'FAILED' | 'OUTCOME_UNKNOWN',
  diagnostics: string | null,
  response: ResearchTransportResponse | null,
  now: Date,
  success?: { revisionNumber: number },
) {
  const [snapshot] = run
    ? await tx
        .select({ manifestJson: researchEvidenceSnapshots.manifestJson })
        .from(researchEvidenceSnapshots)
        .where(
          and(
            eq(researchEvidenceSnapshots.runId, run.id),
            eq(researchEvidenceSnapshots.contentHash, run.evidenceHash ?? ''),
          ),
        )
        .limit(1)
    : []
  const synthetic =
    researchEvidenceManifestSchema.safeParse(jsonObject(snapshot?.manifestJson)).data?.synthetic === true
  const [settled] = await tx
    .update(researchAttempts)
    .set({
      dispatchStatus: status,
      inputTokens: response?.inputTokens ?? null,
      outputTokens: response?.outputTokens ?? null,
      reasoningTokens: response?.reasoningTokens ?? null,
      requestId: response?.requestId ?? null,
      reportedCostUsd: response?.reportedCostUsd ?? null,
      model: response?.model ?? attempt.model,
      diagnostics,
      finishedAt: now,
    })
    .where(
      and(
        eq(researchAttempts.id, attempt.id),
        eq(researchAttempts.dispatchStatus, 'SENT'),
        eq(researchAttempts.leaseToken, attempt.leaseToken!),
      ),
    )
    .returning({ id: researchAttempts.id })
  if (!settled) return
  if (!synthetic) {
    const consumed = status === 'SUCCEEDED' || status === 'FAILED' ? 1 : 0
    const unknown = status === 'OUTCOME_UNKNOWN' ? 1 : 0
    const hasUnexpectedCost =
      response?.reportedCostUsd !== null &&
      response?.reportedCostUsd !== undefined &&
      Number(response.reportedCostUsd) > 0
    const nextReserved = Math.max(0, budget.reserved - 1)
    const nextConsumed = budget.consumed + consumed
    const nextUnknown = budget.unknown + unknown
    await tx
      .update(researchBudgetSessions)
      .set({
        reserved: nextReserved,
        consumed: nextConsumed,
        unknown: nextUnknown,
        dispatchLimit: hasUnexpectedCost
          ? Math.min(budget.dispatchLimit, nextReserved + nextConsumed + nextUnknown)
          : budget.dispatchLimit,
        updatedAt: now,
      })
      .where(eq(researchBudgetSessions.id, budget.id))
  }
  if (run && run.dispatchStatus === 'SENT') {
    if (run.executionStatus === 'CANCELLED') {
      await tx
        .update(researchRuns)
        .set({ dispatchStatus: status, version: run.version + 1, updatedAt: now })
        .where(and(eq(researchRuns.id, run.id), eq(researchRuns.dispatchStatus, 'SENT')))
    } else if (status === 'SUCCEEDED' && success) {
      await tx
        .update(researchRuns)
        .set({
          executionStatus: 'DRAFT_READY',
          dispatchStatus: 'SUCCEEDED',
          currentRevision: success.revisionNumber,
          reviewStatus: 'DRAFT',
          version: run.version + 1,
          updatedAt: now,
        })
        .where(and(eq(researchRuns.id, run.id), eq(researchRuns.dispatchStatus, 'SENT')))
    } else {
      await tx
        .update(researchRuns)
        .set({
          executionStatus: 'FAILED',
          dispatchStatus: status,
          quality: status === 'OUTCOME_UNKNOWN' ? 'FAILED' : run.quality,
          version: run.version + 1,
          updatedAt: now,
        })
        .where(and(eq(researchRuns.id, run.id), eq(researchRuns.dispatchStatus, 'SENT')))
    }
  }
  if (runtime.activeAttemptId === attempt.id && runtime.activeLeaseToken === attempt.leaseToken) {
    await tx
      .update(researchRuntimeState)
      .set({
        activeAttemptId: null,
        activeLeaseToken: null,
        activeLeaseExpiresAt: null,
        workerHeartbeatAt: now,
        updatedAt: now,
      })
      .where(eq(researchRuntimeState.singleton, 'default'))
  }
}

export async function runOnce(this: ResearchStudioServiceContext): Promise<ResearchRunDetail | null> {
  const claimed = await this.claimAttempt()
  if (!claimed) return null
  const { attempt, run, method, instrument, snapshot, provider, apiKey, payload, timeoutMs } = claimed
  let response: ResearchTransportResponse | null = null
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    response = await this.transport!.generate({
      baseUrl: provider?.baseUrl ?? 'https://openrouter.ai/api/v1',
      model: 'openrouter/free',
      apiKey,
      maxInputTokens: provider?.maxInputTokens ?? 200_000,
      maxOutputTokens: provider?.maxOutputTokens ?? 6_000,
      timeoutMs,
      payload,
      signal: controller.signal,
    })
    if (PRIVATE_DATA_SENTINEL.test(response.content)) {
      await this.finishAttempt(
        attempt.id,
        run.id,
        attempt.leaseToken!,
        'FAILED',
        'RESEARCH_PRIVATE_DATA_SENTINEL',
        response,
      )
      return this.detail(run.requesterId ?? BigInt(0), run.id, { includeHistory: false })
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(response.content)
    } catch {
      await this.finishAttempt(attempt.id, run.id, attempt.leaseToken!, 'FAILED', 'RESEARCH_OUTPUT_INVALID', response)
      return this.detail(run.requesterId ?? BigInt(0), run.id, { includeHistory: false })
    }
    const draftResult = researchDraftSchema.safeParse(parsed)
    if (!draftResult.success) {
      await this.finishAttempt(attempt.id, run.id, attempt.leaseToken!, 'FAILED', 'RESEARCH_OUTPUT_INVALID', response)
      return this.detail(run.requesterId ?? BigInt(0), run.id, { includeHistory: false })
    }
    const draft = draftResult.data
    let frozenEvidence: ResearchEvidence
    try {
      frozenEvidence = evidenceFromRows(snapshot, method, instrument)
      validateDraftReferences(draft, {
        sources: researchReportCitationSources(frozenEvidence.sources),
        metrics: modelSafeMetrics(frozenEvidence.metrics),
        candidates: frozenEvidence.candidates,
      })
    } catch {
      await this.finishAttempt(attempt.id, run.id, attempt.leaseToken!, 'FAILED', 'RESEARCH_OUTPUT_INVALID', response)
      return this.detail(run.requesterId ?? BigInt(0), run.id, { includeHistory: false })
    }
    const content = renderResearchReport(draft, frozenEvidence)
    const bodyHash = sha256(content)
    await this.finishSuccessfulAttempt(
      attempt.id,
      run.id,
      attempt.leaseToken!,
      draft,
      method,
      content,
      bodyHash,
      response,
    )
    return this.detail(run.requesterId ?? BigInt(0), run.id, { includeHistory: false })
  } catch (error) {
    const unknown = error instanceof ResearchTransportError ? error.outcomeUnknown : response === null
    await this.finishAttempt(
      attempt.id,
      run.id,
      attempt.leaseToken!,
      unknown ? 'OUTCOME_UNKNOWN' : 'FAILED',
      safeDiagnostics(error),
      response,
    )
    return null
  } finally {
    clearTimeout(timer)
  }
}

export async function cancel(this: ResearchStudioServiceContext, actorId: bigint, runId: bigint) {
  const updated = await this.db.transaction(async tx => {
    const runtime = await this.ensureRuntime(tx, true)
    const budget = await this.ensureBudget(tx, true)
    const [attempt] = await tx
      .select()
      .from(researchAttempts)
      .where(
        and(eq(researchAttempts.runId, runId), inArray(researchAttempts.dispatchStatus, ['DISPATCH_INTENT', 'SENT'])),
      )
      .orderBy(desc(researchAttempts.createdAt))
      .limit(1)
      .for('update')
    const [run] = await tx.select().from(researchRuns).where(eq(researchRuns.id, runId)).limit(1).for('update')
    if (!run) fail(404, 'RESEARCH_NOT_FOUND', 'Research run not found')
    const [actor] = await tx.select({ role: users.role }).from(users).where(eq(users.id, actorId)).limit(1)
    if (actor?.role !== 'ADMIN') fail(403, 'AUTH_FORBIDDEN', 'Admin access required')
    if (
      run.executionStatus === 'DRAFT_READY' ||
      run.executionStatus === 'CANCELLED' ||
      (!attempt && run.dispatchStatus !== 'NOT_SENT')
    )
      return run.id
    const now = this.now()
    const sent = attempt?.dispatchStatus === 'SENT'
    if (attempt?.dispatchStatus === 'DISPATCH_INTENT') {
      await tx
        .update(researchAttempts)
        .set({ dispatchStatus: 'FAILED', diagnostics: 'RESEARCH_CANCELLED_BEFORE_DISPATCH', finishedAt: now })
        .where(and(eq(researchAttempts.id, attempt.id), eq(researchAttempts.dispatchStatus, 'DISPATCH_INTENT')))
      const [snapshot] = await tx
        .select({ manifestJson: researchEvidenceSnapshots.manifestJson })
        .from(researchEvidenceSnapshots)
        .where(
          and(
            eq(researchEvidenceSnapshots.runId, run.id),
            eq(researchEvidenceSnapshots.contentHash, run.evidenceHash ?? ''),
          ),
        )
        .limit(1)
      const synthetic =
        researchEvidenceManifestSchema.safeParse(jsonObject(snapshot?.manifestJson)).data?.synthetic === true
      if (!synthetic)
        await tx
          .update(researchBudgetSessions)
          .set({ reserved: sql`greatest(0, ${researchBudgetSessions.reserved} - 1)`, updatedAt: now })
          .where(eq(researchBudgetSessions.id, budget.id))
    }
    // A SENT request keeps its lease and reservation through its fixed
    // dispatch deadline. The response settles usage but can never add a draft.
    await tx
      .update(researchRuns)
      .set({
        executionStatus: 'CANCELLED',
        dispatchStatus: sent ? 'SENT' : attempt ? 'FAILED' : run.dispatchStatus,
        version: run.version + 1,
        updatedAt: now,
      })
      .where(eq(researchRuns.id, run.id))
    void runtime
    return run.id
  })
  return this.detail(actorId, updated)
}
