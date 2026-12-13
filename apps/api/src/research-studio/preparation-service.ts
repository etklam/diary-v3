import { and, desc, eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import {
  researchEvidenceManifestSchema,
  researchEvidenceSchema,
  researchRunDetailSchema,
  researchRunListQuerySchema,
  researchRunSummarySchema,
  researchSourceRecordSchema,
  type ResearchRunDetail,
} from '@diary/contracts'
import {
  researchAttempts,
  researchEvidenceSnapshots,
  researchInstrumentProfiles,
  researchMethodProfiles,
  researchRevisions,
  researchRuns,
  researchRuntimeState,
  users,
} from '@diary/db'
import { fail } from './errors.js'
import type { ResearchStudioServiceContext } from './service-context.js'
import {
  defaultEvidence,
  defaultQa,
  deriveQuality,
  evidenceFromRows,
  exactQa,
  instrumentFromRow,
  iso,
  jsonArray,
  jsonObject,
  methodFromRow,
  sha256,
  stableJson,
  DEFAULT_DISPLAY_TIMEZONE,
  DEFAULT_EXCHANGE_TIMEZONE,
} from './service-helpers.js'

export async function readProfile(
  this: ResearchStudioServiceContext,
  methodProfileId: bigint | undefined,
  instrumentProfileId: bigint | undefined,
  symbol: string | undefined,
) {
  let instrument: typeof researchInstrumentProfiles.$inferSelect | undefined
  if (instrumentProfileId !== undefined) {
    const rows = await this.db
      .select()
      .from(researchInstrumentProfiles)
      .where(
        and(
          eq(researchInstrumentProfiles.id, instrumentProfileId),
          eq(researchInstrumentProfiles.enabled, true),
          methodProfileId === undefined ? undefined : eq(researchInstrumentProfiles.methodProfileId, methodProfileId),
        ),
      )
      .limit(1)
    instrument = rows[0]
  } else if (symbol) {
    const rows = await this.db
      .select()
      .from(researchInstrumentProfiles)
      .where(
        and(
          eq(researchInstrumentProfiles.symbol, symbol),
          eq(researchInstrumentProfiles.enabled, true),
          methodProfileId === undefined ? undefined : eq(researchInstrumentProfiles.methodProfileId, methodProfileId),
        ),
      )
      .limit(1)
    instrument = rows[0]
  }
  if (!instrument) fail(404, 'RESEARCH_UNSUPPORTED_INSTRUMENT', 'Configured research instrument was not found')
  const methods = await this.db
    .select()
    .from(researchMethodProfiles)
    .where(eq(researchMethodProfiles.id, methodProfileId ?? instrument.methodProfileId))
    .limit(1)
  const method = methods[0]
  if (!method) fail(404, 'RESEARCH_METHOD_INCOMPLETE', 'Research method profile was not found')
  return { method, instrument }
}

export async function prepare(
  this: ResearchStudioServiceContext,
  actorId: bigint,
  input: {
    instrumentProfileId?: string
    symbol?: string
    methodProfileId?: string
    asOf?: string
    displayTimezone?: string
    synthetic: boolean
  },
) {
  if (input.synthetic && !this.allowSyntheticEvidence)
    fail(403, 'RESEARCH_SYNTHETIC_NOT_ALLOWED', 'Synthetic evidence is disabled for this runtime')
  const runtime = await this.db
    .select()
    .from(researchRuntimeState)
    .where(eq(researchRuntimeState.singleton, 'default'))
    .limit(1)
  this.assertRuntimeEnabled(runtime[0] ?? { featureEnabled: false })
  const [requester] = await this.db
    .select({ role: users.role, timezone: users.timezone })
    .from(users)
    .where(eq(users.id, actorId))
    .limit(1)
  if (requester?.role !== 'ADMIN') fail(403, 'AUTH_FORBIDDEN', 'Admin access required')
  const { method, instrument } = await this.readProfile(
    input.methodProfileId ? BigInt(input.methodProfileId) : undefined,
    input.instrumentProfileId ? BigInt(input.instrumentProfileId) : undefined,
    input.symbol?.toUpperCase(),
  )
  const methodView = methodFromRow(method)
  const instrumentView = instrumentFromRow(instrument)
  if (input.asOf && !input.synthetic) fail(400, 'SYS_VALIDATION_ERROR', 'Real research runs use the server clock')
  const asOf = input.synthetic && input.asOf ? new Date(input.asOf) : this.now()
  if (Number.isNaN(asOf.getTime())) fail(400, 'SYS_VALIDATION_ERROR', 'Invalid asOf instant')
  const displayTimezone = requester.timezone?.trim() || DEFAULT_DISPLAY_TIMEZONE
  const prepared = this.evidenceProvider
    ? await this.evidenceProvider({
        method: methodView,
        instrument: instrumentView,
        asOf,
        displayTimezone,
        synthetic: input.synthetic,
      })
    : defaultEvidence(methodView, instrumentView, asOf, displayTimezone, input.synthetic)
  if (prepared.manifest.synthetic !== input.synthetic)
    fail(400, 'RESEARCH_EVIDENCE_INVALID', 'Evidence provenance must match the server-authorized run mode')
  const evidence = {
    manifest: researchEvidenceManifestSchema.parse(prepared.manifest),
    bars: prepared.bars ?? [],
    sources: (prepared.sources ?? []).map(source => researchSourceRecordSchema.parse(source)),
    metrics: prepared.metrics ?? {},
    candidates: { search: { status: 'SEARCH_NOT_CONFIGURED' }, ...(prepared.candidates ?? {}) },
    qa: exactQa(prepared.qa ?? defaultQa(methodView, input.synthetic)),
    quality: 'LIMITED' as const,
  }
  const parsedEvidence = researchEvidenceSchema
    .omit({ id: true, runId: true, version: true, hash: true, createdAt: true })
    .parse(evidence)
  let quality = deriveQuality(methodView, {
    ...parsedEvidence,
    id: '1',
    runId: '1',
    version: 1,
    hash: '0'.repeat(64),
    createdAt: asOf.toISOString(),
  })
  if (!input.synthetic && quality === 'FULL') {
    const latest = await this.latestCompletedSession?.({
      symbol: instrument.symbol,
      exchangeTimezone: DEFAULT_EXCHANGE_TIMEZONE,
      asOf,
    })
    if (
      !latest ||
      latest.session !== parsedEvidence.manifest.referenceSession ||
      latest.calendarVersion !== parsedEvidence.manifest.calendarVersion
    ) {
      quality =
        latest && parsedEvidence.manifest.referenceSession && latest.session > parsedEvidence.manifest.referenceSession
          ? 'STALE'
          : 'LIMITED'
    }
  }
  const immutableEvidence = { ...parsedEvidence, quality }
  const evidenceHash = sha256(stableJson(immutableEvidence))
  const executionStatus = method.status === 'COMPLETE' && quality === 'FULL' ? 'DATA_READY' : 'BLOCKED'
  const now = this.now()
  const result = await this.db.transaction(async tx => {
    const [created] = await tx
      .insert(researchRuns)
      .values({
        requesterId: actorId,
        methodProfileId: method.id,
        instrumentProfileId: instrument.id,
        executionStatus,
        dispatchStatus: 'NOT_SENT',
        quality,
        reviewStatus: 'DRAFT',
        referenceSession: prepared.manifest.referenceSession,
        asOf,
        displayTimezone,
        exchangeTimezone: DEFAULT_EXCHANGE_TIMEZONE,
        profileSnapshotJson: stableJson({ method: methodView, instrument: instrumentView }),
        evidenceHash,
        currentRevision: 0,
        version: 1,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
    if (!created) throw new Error('Research run was not created')
    const [snapshot] = await tx
      .insert(researchEvidenceSnapshots)
      .values({
        runId: created.id,
        version: 1,
        manifestJson: stableJson(immutableEvidence.manifest),
        barsJson: stableJson(immutableEvidence.bars),
        sourcesJson: stableJson(immutableEvidence.sources),
        metricsJson: stableJson(immutableEvidence.metrics),
        candidatesJson: stableJson(immutableEvidence.candidates),
        qaJson: stableJson(immutableEvidence.qa),
        quality,
        contentHash: evidenceHash,
        createdAt: now,
      })
      .returning()
    if (!snapshot) throw new Error('Research evidence was not created')
    return created.id
  })
  return this.detail(actorId, result)
}

export async function readRun(this: ResearchStudioServiceContext, actorId: bigint, runId: bigint, lock = false) {
  const query = this.db
    .select({ run: researchRuns, method: researchMethodProfiles, instrument: researchInstrumentProfiles })
    .from(researchRuns)
    .innerJoin(researchMethodProfiles, eq(researchMethodProfiles.id, researchRuns.methodProfileId))
    .innerJoin(researchInstrumentProfiles, eq(researchInstrumentProfiles.id, researchRuns.instrumentProfileId))
    .where(eq(researchRuns.id, runId))
    .limit(1)
  const rows = lock ? await query.for('update') : await query
  return rows[0]
}

export async function summary(this: ResearchStudioServiceContext, actorId: bigint, runId: bigint) {
  const row = await this.readRun(actorId, runId)
  if (!row) fail(404, 'RESEARCH_NOT_FOUND', 'Research run not found')
  return researchRunSummarySchema.parse({
    id: String(row.run.id),
    requesterId: row.run.requesterId === null ? null : String(row.run.requesterId),
    method: methodFromRow(row.method),
    instrument: instrumentFromRow(row.instrument),
    executionStatus: row.run.executionStatus,
    dispatchStatus: row.run.dispatchStatus,
    quality: row.run.quality,
    reviewStatus: row.run.reviewStatus,
    referenceSession: row.run.referenceSession,
    asOf: iso(row.run.asOf),
    displayTimezone: row.run.displayTimezone,
    evidenceHash: row.run.evidenceHash,
    currentRevision: row.run.currentRevision,
    version: row.run.version,
    linkedPostId: row.run.linkedPostId ? String(row.run.linkedPostId) : null,
    createdAt: row.run.createdAt.toISOString(),
    updatedAt: row.run.updatedAt.toISOString(),
  })
}

export async function list(
  this: ResearchStudioServiceContext,
  actorId: bigint,
  input: z.infer<typeof researchRunListQuerySchema>,
) {
  const clauses = [
    input.symbol ? eq(researchInstrumentProfiles.symbol, input.symbol) : undefined,
    input.executionStatus ? eq(researchRuns.executionStatus, input.executionStatus) : undefined,
    input.quality ? eq(researchRuns.quality, input.quality) : undefined,
    input.reviewStatus ? eq(researchRuns.reviewStatus, input.reviewStatus) : undefined,
  ]
  const rows = await this.db
    .select({ run: researchRuns, method: researchMethodProfiles, instrument: researchInstrumentProfiles })
    .from(researchRuns)
    .innerJoin(researchMethodProfiles, eq(researchMethodProfiles.id, researchRuns.methodProfileId))
    .innerJoin(researchInstrumentProfiles, eq(researchInstrumentProfiles.id, researchRuns.instrumentProfileId))
    .where(and(...clauses))
    .orderBy(desc(researchRuns.createdAt), desc(researchRuns.id))
    .limit(input.limit)
    .offset((input.page - 1) * input.limit)
  const [total] = await this.db
    .select({ total: sql<number>`count(*)` })
    .from(researchRuns)
    .innerJoin(researchInstrumentProfiles, eq(researchInstrumentProfiles.id, researchRuns.instrumentProfileId))
    .where(and(...clauses))
  return {
    data: rows.map(row =>
      researchRunSummarySchema.parse({
        id: String(row.run.id),
        requesterId: row.run.requesterId === null ? null : String(row.run.requesterId),
        method: methodFromRow(row.method),
        instrument: instrumentFromRow(row.instrument),
        executionStatus: row.run.executionStatus,
        dispatchStatus: row.run.dispatchStatus,
        quality: row.run.quality,
        reviewStatus: row.run.reviewStatus,
        referenceSession: row.run.referenceSession,
        asOf: iso(row.run.asOf),
        displayTimezone: row.run.displayTimezone,
        evidenceHash: row.run.evidenceHash,
        currentRevision: row.run.currentRevision,
        version: row.run.version,
        linkedPostId: row.run.linkedPostId ? String(row.run.linkedPostId) : null,
        createdAt: row.run.createdAt.toISOString(),
        updatedAt: row.run.updatedAt.toISOString(),
      }),
    ),
    pagination: {
      page: input.page,
      limit: input.limit,
      total: Number(total?.total ?? 0),
      totalPages: Math.ceil(Number(total?.total ?? 0) / input.limit),
    },
  }
}

export async function detail(
  this: ResearchStudioServiceContext,
  actorId: bigint,
  runId: bigint,
  options: { includeHistory?: boolean } = {},
): Promise<ResearchRunDetail> {
  const row = await this.readRun(actorId, runId)
  if (!row) fail(404, 'RESEARCH_NOT_FOUND', 'Research run not found')
  const includeHistory = options.includeHistory !== false
  // The worker only needs a status projection. Loading up to 1,000 full
  // revisions and their structured JSON after every attempt could buffer
  // hundreds of MB in the same process that runs generation.
  const [snapshot] = includeHistory
    ? await this.db
        .select()
        .from(researchEvidenceSnapshots)
        .where(eq(researchEvidenceSnapshots.runId, runId))
        .orderBy(desc(researchEvidenceSnapshots.version))
        .limit(1)
    : []
  const revisions = includeHistory
    ? await this.db
        .select()
        .from(researchRevisions)
        .where(eq(researchRevisions.runId, runId))
        .orderBy(desc(researchRevisions.revision))
        .limit(200)
    : []
  const attempts = includeHistory
    ? await this.db
        .select()
        .from(researchAttempts)
        .where(eq(researchAttempts.runId, runId))
        .orderBy(desc(researchAttempts.createdAt), desc(researchAttempts.id))
        .limit(100)
    : []
  const summary = await this.summary(actorId, runId)
  return researchRunDetailSchema.parse({
    ...summary,
    evidence: snapshot
      ? evidenceFromRows(snapshot, methodFromRow(row.method), instrumentFromRow(row.instrument))
      : null,
    revisions: revisions.map(revision => ({
      id: String(revision.id),
      runId: String(revision.runId),
      revision: revision.revision,
      parentRevision: revision.parentRevision,
      structured: jsonObject(revision.structuredJson),
      content: revision.content,
      titleHash: revision.titleHash,
      bodyHash: revision.bodyHash,
      qaStatus: revision.qaStatus,
      reviewStatus: revision.reviewStatus,
      approvedBy: revision.approvedBySnapshot ? String(revision.approvedBySnapshot) : null,
      approvedAt: iso(revision.approvedAt),
      createdBy: revision.createdBy === null ? null : String(revision.createdBy),
      createdAt: revision.createdAt.toISOString(),
    })),
    attempts: attempts.map(attempt => ({
      id: String(attempt.id),
      runId: String(attempt.runId),
      idempotencyKey: attempt.idempotencyKey,
      dispatchStatus: attempt.dispatchStatus,
      leaseToken: attempt.leaseToken,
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
    })),
    latestQa: snapshot ? jsonArray(snapshot.qaJson) : [],
  })
}
