import { createHash } from 'node:crypto'
import { and, eq, sql } from 'drizzle-orm'
import {
  researchEvidenceManifestSchema,
  researchEvidenceSchema,
  researchInstrumentProfileSchema,
  researchMethodProfileSchema,
  researchQaGateSchema,
  researchSourceAvailabilitySchema,
  researchSourceRecordSchema,
  type ResearchDraft,
  type ResearchEvidence,
  type ResearchInstrumentProfile,
  type ResearchMethodProfile,
  type ResearchQaGate,
} from '@diary/contracts'
import {
  researchBudgetSessions,
  researchEvidenceSnapshots,
  researchInstrumentProfiles,
  researchMethodProfiles,
  researchProviderConfigs,
  researchRevisions,
} from '@diary/db'
import { z } from 'zod'
import { fail, ResearchServiceError } from './errors.js'
import { researchOutputEvidenceIssue } from './output-validation.js'
import { sourceRecordsAreVerifiedAllowed, sourceUseFromPolicy, type ResearchSourcePolicy } from './source-policy.js'
import { ResearchTransportError } from './transport.js'
import type { ResearchEvidencePreparation } from './types.js'

export const DEFAULT_EXCHANGE_TIMEZONE = 'America/New_York'
export const DEFAULT_DISPLAY_TIMEZONE = 'Asia/Hong_Kong'
export const DEFAULT_BUDGET_KEY = 'live-test'
export const FIXED_DISPATCH_GRACE_MS = 15_000
export const MAX_EVIDENCE_PROMPT_CHARS = 1_800_000
export const MODEL_METRIC_SERIES_WINDOW = 21
export const MODEL_METRICS_PROJECTION_VERSION = 'research-writer-metrics-v1'
export const PRIVATE_DATA_SENTINEL = /(?:PRIVATE[_ -](?:DATA|DIARY|PORTFOLIO|SENTINEL)|QZK9X7M2)/i
export const NO_OFFICIAL_SOURCE_POLICY: ResearchSourcePolicy = {
  sourceId: 'OFFICIAL_SOURCE_REGISTRY',
  provider: 'Configured official research sources',
  scope: 'Fixed HTTPS sources with source-specific metadata extractors.',
  decisions: {
    automated_fetch: 'unknown',
    evidence_storage: 'unknown',
    llm_inference: 'unknown',
    publication_of_analysis_and_excerpts: 'unknown',
    raw_data_redistribution: 'unknown',
  },
  conditions: ['No official source adapters are configured; direct retrieval is disabled.'],
  basisUrl: null,
  checkedAt: '2026-09-25T00:00:00.000Z',
}

export function jsonObject(
  value: string | null | undefined,
  fallback: Record<string, unknown> = {},
): Record<string, unknown> {
  if (!value) return fallback
  try {
    const parsed: unknown = JSON.parse(value)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : fallback
  } catch {
    return fallback
  }
}

export function jsonArray<T>(value: string | null | undefined, fallback: T[] = []): T[] {
  if (!value) return fallback
  try {
    const parsed: unknown = JSON.parse(value)
    return Array.isArray(parsed) ? (parsed as T[]) : fallback
  } catch {
    return fallback
  }
}

export function stableJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  return `{${Object.entries(value as Record<string, unknown>)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`)
    .join(',')}}`
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

export function iso(value: Date | null | undefined): string | null {
  return value?.toISOString() ?? null
}

export function safeDiagnostics(value: unknown): string {
  // Persist only a bounded, server-owned code. Provider messages can contain
  // credentials, URLs, prompts, or source text and are never audit-safe.
  if (value instanceof ResearchTransportError) return value.code
  if (value instanceof ResearchServiceError) return value.code
  return 'RESEARCH_PROVIDER_ERROR'
}

export function methodFromRow(row: typeof researchMethodProfiles.$inferSelect): ResearchMethodProfile {
  return researchMethodProfileSchema.parse({
    id: String(row.id),
    key: row.methodKey,
    version: row.version,
    title: row.title,
    status: row.status,
    sourceUri: row.sourceUri,
    bundleHash: row.bundleHash,
    requirements: jsonObject(row.requirementsJson),
    coverageManifest: jsonObject(row.coverageManifestJson),
    createdAt: row.createdAt.toISOString(),
  })
}

export function instrumentFromRow(row: typeof researchInstrumentProfiles.$inferSelect): ResearchInstrumentProfile {
  return researchInstrumentProfileSchema.parse({
    id: String(row.id),
    methodProfileId: String(row.methodProfileId),
    symbol: row.symbol,
    name: row.name,
    exchange: row.exchange,
    currency: row.currency,
    assetType: row.assetType,
    benchmarks: jsonArray<string>(row.benchmarksJson),
    peers: jsonArray<string>(row.peersJson),
    enabled: row.enabled,
    configHash: row.configHash,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  })
}

export function defaultQa(method: ResearchMethodProfile, synthetic: boolean): ResearchQaGate[] {
  const status: ResearchQaGate['status'] = method.status === 'COMPLETE' ? 'NOT_CHECKED' : 'WARN'
  const reason = synthetic
    ? 'Synthetic evidence is for offline engineering tests only.'
    : 'No approved source adapter is configured.'
  return Array.from({ length: 10 }, (_, index) => ({
    gateId: `G${String(index + 1).padStart(2, '0')}`,
    severity: 'CORE' as const,
    status,
    evidence: [],
    reason,
    remediation: 'Import approved source evidence and complete human QA.',
    reviewerId: null,
    reviewedAt: null,
  }))
}

export const RESEARCH_GATE_IDS = Array.from({ length: 10 }, (_, index) => `G${String(index + 1).padStart(2, '0')}`)
export const RESEARCH_COMPUTED_GATE_IDS = new Set(RESEARCH_GATE_IDS.slice(0, 6))

export function exactQa(value: unknown): ResearchQaGate[] {
  const parsed = z.array(researchQaGateSchema).length(10).safeParse(value)
  if (!parsed.success) fail(400, 'RESEARCH_QA_FAILED', 'Exactly ten QA gates are required')
  const seen = new Set(parsed.data.map(gate => gate.gateId))
  if (seen.size !== RESEARCH_GATE_IDS.length || RESEARCH_GATE_IDS.some(id => !seen.has(id))) {
    fail(400, 'RESEARCH_QA_FAILED', 'QA gates must contain each of G01 through G10 exactly once')
  }
  for (const gate of parsed.data) {
    if (gate.severity !== 'CORE') fail(400, 'RESEARCH_QA_FAILED', `QA severity for ${gate.gateId} is server-defined`)
  }
  return parsed.data
}

export function qaById(gates: readonly ResearchQaGate[]): Map<string, ResearchQaGate> {
  return new Map(gates.map(gate => [gate.gateId, gate]))
}

export function sourceAvailability(policy: ResearchSourcePolicy, configured: boolean) {
  const use = sourceUseFromPolicy(policy)
  const required = [use.automatedFetch, use.evidenceStorage, use.llmInference]
  const status = required.some(item => item.status === 'restricted')
    ? 'POLICY_RESTRICTED'
    : required.some(item => item.status === 'unknown')
      ? 'POLICY_UNKNOWN'
      : configured
        ? 'READY'
        : 'NOT_CONFIGURED'
  return researchSourceAvailabilitySchema.parse({
    sourceId: policy.sourceId,
    provider: policy.provider,
    configured,
    status,
    use,
  })
}

export function prepareReviewedQa(input: {
  submitted: readonly ResearchQaGate[]
  baseline: readonly ResearchQaGate[]
  actorId: bigint
  now: Date
}): ResearchQaGate[] {
  const submitted = qaById(input.submitted)
  const baseline = qaById(input.baseline)
  const reviewedAt = input.now.toISOString()
  return RESEARCH_GATE_IDS.map((gateId, index) => {
    const received = submitted.get(gateId)
    const frozen = baseline.get(gateId)
    if (!received || !frozen || received.severity !== 'CORE' || frozen.severity !== 'CORE') {
      fail(409, 'RESEARCH_QA_FAILED', `Gate ${gateId} is missing or has invalid server-owned severity`)
    }
    if (received.reviewerId !== null || received.reviewedAt !== null) {
      fail(400, 'RESEARCH_QA_FAILED', `Reviewer identity and time for ${gateId} are assigned by the server`)
    }
    if (index < 6) {
      if (
        received.status !== frozen.status ||
        received.evidence.join('|') !== frozen.evidence.join('|') ||
        received.reason !== frozen.reason ||
        received.remediation !== frozen.remediation
      ) {
        fail(409, 'RESEARCH_QA_FAILED', `Computed gate ${gateId} must match frozen evidence`)
      }
      return frozen
    }
    if (frozen.status === 'FAIL' && received.status !== 'FAIL') {
      fail(409, 'RESEARCH_QA_FAILED', `Frozen FAIL for ${gateId} cannot be cleared`)
    }
    if (received.status === 'N_A' && gateId !== 'G07' && gateId !== 'G08') {
      fail(409, 'RESEARCH_QA_FAILED', `${gateId} cannot be marked N_A`)
    }
    const reviewed = received.status === 'PASS' || received.status === 'FAIL' || received.status === 'N_A'
    if (reviewed && !received.evidence.some(note => note.trim())) {
      fail(409, 'RESEARCH_QA_FAILED', `${gateId} review requires an evidence note`)
    }
    if (reviewed && received.evidence.every(note => frozen.evidence.includes(note))) {
      fail(409, 'RESEARCH_QA_FAILED', `${gateId} requires a reviewer-authored note for this revision`)
    }
    if (received.status === 'N_A' && !received.reason?.trim()) {
      fail(409, 'RESEARCH_QA_FAILED', `${gateId} N_A requires an explicit limitation`)
    }
    return reviewed
      ? { ...received, reviewerId: String(input.actorId), reviewedAt }
      : { ...received, reviewerId: null, reviewedAt: null }
  })
}

export function pathExists(root: unknown, path: string): boolean {
  if (!path || path.length > 120) return false
  const parts = path
    .replace(/\[(\d+)\]/gu, '.$1')
    .split('.')
    .filter(Boolean)
  let value: unknown = root
  for (const part of parts) {
    if (value === null || typeof value !== 'object' || !Object.hasOwn(value, part)) return false
    value = (value as Record<string, unknown>)[part]
  }
  return value !== null && value !== undefined
}

export function collectNamedIds(value: unknown, key: string, into = new Set<string>()): Set<string> {
  if (Array.isArray(value)) {
    for (const item of value) collectNamedIds(item, key, into)
  } else if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    if (typeof record[key] === 'string') into.add(record[key] as string)
    for (const item of Object.values(record)) collectNamedIds(item, key, into)
  }
  return into
}

export function validateDraftReferences(
  draft: ResearchDraft,
  evidence: {
    sources: z.infer<typeof researchSourceRecordSchema>[]
    metrics: Record<string, unknown>
    candidates: Record<string, unknown>
  },
) {
  const sectionIds = new Set(draft.sections.map(section => section.section))
  if (sectionIds.size !== 10 || RESEARCH_GATE_IDS.some((_id, index) => !sectionIds.has(index + 1))) {
    fail(409, 'RESEARCH_OUTPUT_INVALID', 'The report must contain each section from 1 through 10 exactly once')
  }
  const claims = new Map<string, ResearchDraft['claims'][number]>()
  for (const claim of draft.claims) {
    if (claims.has(claim.claimId)) fail(409, 'RESEARCH_OUTPUT_INVALID', 'Claim identifiers must be unique')
    claims.set(claim.claimId, claim)
  }
  const sourceIds = new Set(evidence.sources.map(source => source.sourceId))
  const zoneIds = collectNamedIds(evidence.candidates, 'zoneId')
  const planIds = collectNamedIds(evidence.candidates, 'planId')
  for (const section of draft.sections) {
    if (section.claimIds.length === 0 || section.claimIds.some(id => claims.get(id)?.section !== section.section)) {
      fail(409, 'RESEARCH_OUTPUT_INVALID', 'Every report section must reference valid claims from that section')
    }
  }
  for (const answer of draft.finalAnswers) {
    if (answer.claimIds.length === 0 || answer.claimIds.some(id => !claims.has(id))) {
      fail(409, 'RESEARCH_OUTPUT_INVALID', 'Every final answer must reference valid claims')
    }
  }
  for (const claim of draft.claims) {
    if (
      claim.sourceIds.some(id => !sourceIds.has(id)) ||
      claim.metricPaths.some(path => !pathExists(evidence.metrics, path)) ||
      claim.zoneIds.some(id => !zoneIds.has(id)) ||
      claim.planIds.some(id => !planIds.has(id))
    ) {
      fail(
        409,
        'RESEARCH_OUTPUT_INVALID',
        'A claim contains a source or evidence identifier outside the frozen snapshot',
      )
    }
    if (
      claim.status === 'SUPPORTED' &&
      claim.sourceIds.length + claim.metricPaths.length + claim.zoneIds.length + claim.planIds.length === 0
    ) {
      fail(409, 'RESEARCH_OUTPUT_INVALID', 'A supported claim must cite at least one frozen evidence path')
    }
  }
  const outputIssue = researchOutputEvidenceIssue(draft, evidence)
  if (outputIssue) fail(409, 'RESEARCH_OUTPUT_INVALID', outputIssue)
}

export function titleHash(title: string): string {
  return sha256(title)
}

export function safeTokenEstimate(value: string): number {
  // This deliberately overestimates mixed CJK/ASCII text. The provider's own
  // token counts remain authoritative after a completed response.
  return Math.ceil(value.length / 2)
}

export function defaultEvidence(
  method: ResearchMethodProfile,
  instrument: ResearchInstrumentProfile,
  asOf: Date,
  displayTimezone: string,
  synthetic: boolean,
): ResearchEvidencePreparation {
  const manifest = researchEvidenceManifestSchema.parse({
    // A timestamp is not proof that the exchange session has completed.
    referenceSession: null,
    asOf: asOf.toISOString(),
    displayTimezone,
    exchangeTimezone: DEFAULT_EXCHANGE_TIMEZONE,
    calendarVersion: null,
    normalizationVersion: 'research-evidence-v1',
    targetSessions: Number(method.requirements.targetSessions ?? 400),
    rowCount: 0,
    completeOhlcRows: 0,
    closeRows: 0,
    volumeRows: 0,
    missingSessions: [],
    warnings: [
      synthetic ? 'Synthetic evidence is not publishable.' : 'No approved source adapter is configured.',
      `Instrument ${instrument.symbol} is prepared without private account data.`,
    ],
    sourceIds: [],
    synthetic,
  })
  return {
    manifest,
    bars: [],
    sources: [],
    metrics: {},
    candidates: { search: { status: 'SEARCH_NOT_CONFIGURED' } },
    qa: defaultQa(method, synthetic),
  }
}

export function deriveQuality(
  method: ResearchMethodProfile,
  evidence: ResearchEvidence,
): 'FULL' | 'LIMITED' | 'STALE' | 'FAILED' {
  const manifest = evidence.manifest
  const required = Number(method.requirements.minimumCloses ?? 260)
  const complete = Number(method.requirements.minimumCompleteOhlc ?? 150)
  const volume = Number(method.requirements.minimumVolumeRows ?? 21)
  const coreQa = evidence.qa.filter(gate => RESEARCH_COMPUTED_GATE_IDS.has(gate.gateId))
  const sourceRights = sourceRecordsAreVerifiedAllowed(evidence.sources, [
    'automated_fetch',
    'evidence_storage',
    'llm_inference',
  ])
  if (method.status !== 'COMPLETE' || manifest.synthetic || !manifest.referenceSession) return 'LIMITED'
  if (manifest.closeRows < required || manifest.completeOhlcRows < complete || manifest.volumeRows < volume)
    return 'LIMITED'
  if (
    !sourceRights ||
    coreQa.some(gate => gate.status === 'FAIL' || gate.status === 'NOT_CHECKED' || gate.status === 'WARN')
  )
    return 'LIMITED'
  if (coreQa.length !== 6 || coreQa.some(gate => gate.status !== 'PASS')) return 'LIMITED'
  return 'FULL'
}

export function evidenceFromRows(
  row: typeof researchEvidenceSnapshots.$inferSelect,
  method: ResearchMethodProfile,
  _instrument: ResearchInstrumentProfile,
): ResearchEvidence {
  const manifest = researchEvidenceManifestSchema.parse(jsonObject(row.manifestJson))
  const evidence = researchEvidenceSchema.parse({
    id: String(row.id),
    runId: String(row.runId),
    version: row.version,
    manifest,
    bars: jsonArray(row.barsJson),
    sources: jsonArray(row.sourcesJson),
    metrics: jsonObject(row.metricsJson),
    candidates: jsonObject(row.candidatesJson),
    qa: jsonArray(row.qaJson),
    quality: row.quality,
    hash: row.contentHash,
    createdAt: row.createdAt.toISOString(),
  })
  // Re-evaluate quality from server-owned method requirements and rights. The
  // client cannot promote a LIMITED snapshot to FULL by editing its payload.
  const quality = deriveQuality(method, evidence)
  const hashable = {
    manifest: evidence.manifest,
    bars: evidence.bars,
    sources: evidence.sources,
    metrics: evidence.metrics,
    candidates: evidence.candidates,
    qa: evidence.qa,
    quality: row.quality,
  }
  if (sha256(stableJson(hashable)) !== row.contentHash)
    fail(409, 'RESEARCH_EVIDENCE_INVALID', 'Stored evidence hash does not match its immutable snapshot')
  return { ...evidence, quality }
}

export function revisionView(row: typeof researchRevisions.$inferSelect) {
  return {
    id: String(row.id),
    runId: String(row.runId),
    revision: row.revision,
    parentRevision: row.parentRevision,
    structured: jsonObject(row.structuredJson),
    content: row.content,
    titleHash: row.titleHash,
    bodyHash: row.bodyHash,
    qaStatus: row.qaStatus,
    reviewStatus: row.reviewStatus,
    approvedBy: row.approvedBySnapshot === null ? null : String(row.approvedBySnapshot),
    approvedAt: iso(row.approvedAt),
    createdBy: row.createdBy === null ? null : String(row.createdBy),
    createdAt: row.createdAt.toISOString(),
  }
}

export function providerView(row: typeof researchProviderConfigs.$inferSelect) {
  return {
    id: String(row.id),
    revision: row.revision,
    status: row.status,
    provider: 'openrouter' as const,
    protocol: 'chat_completions' as const,
    baseUrl: row.baseUrl,
    model: 'openrouter/free' as const,
    maxInputTokens: row.maxInputTokens,
    maxOutputTokens: row.maxOutputTokens,
    timeoutMs: row.timeoutMs,
    hasSecret: Boolean(row.encryptedApiKey),
    updatedAt: row.updatedAt.toISOString(),
  }
}

export function modelSafeCandidates(value: Record<string, unknown>): Record<string, unknown> {
  const candidates = { ...value }
  const search = candidates.search
  if (!search || typeof search !== 'object' || Array.isArray(search)) return candidates
  const status = search as Record<string, unknown>
  if (!Array.isArray(status.results)) return candidates
  candidates.search = {
    ...status,
    results: status.results.map(result => {
      if (!result || typeof result !== 'object' || Array.isArray(result)) return result
      const discoveryLead = { ...(result as Record<string, unknown>) }
      delete discoveryLead.snippet
      return discoveryLead
    }),
  }
  return candidates
}

/** Project bulky canonical metrics for the writer while keeping the full snapshot immutable. */
export function modelSafeMetrics(value: Record<string, unknown>): Record<string, unknown> {
  const metrics = { ...value }
  const sourceSeries = metrics.series
  let maxSeriesLength = 0
  if (sourceSeries && typeof sourceSeries === 'object' && !Array.isArray(sourceSeries)) {
    const boundedSeries: Record<string, Record<string, unknown>> = {}
    for (const [key, series] of Object.entries(sourceSeries as Record<string, unknown>)) {
      if (!Array.isArray(series)) continue
      maxSeriesLength = Math.max(maxSeriesLength, series.length)
      const fromIndex = Math.max(0, series.length - MODEL_METRIC_SERIES_WINDOW)
      boundedSeries[key] = Object.fromEntries(
        series.slice(fromIndex).map((entry, offset) => [String(fromIndex + offset), entry]),
      )
    }
    metrics.series = boundedSeries
  }

  if (Array.isArray(metrics.completedWeeks)) {
    metrics.completedWeekCount = metrics.completedWeeks.length
    const latestWeekIndex = metrics.completedWeeks.length - 1
    const latestWeek = metrics.completedWeeks.at(-1)
    metrics.completedWeeks = latestWeek === undefined ? {} : { [String(latestWeekIndex)]: latestWeek }
  }
  // These fields are never part of the authored report context. Full bars and
  // series remain available in the immutable evidence snapshot and reviewer UI.
  delete metrics.bars
  delete metrics.closes
  delete metrics.indicatorOhlc
  metrics.writerProjection = {
    version: MODEL_METRICS_PROJECTION_VERSION,
    dailySeriesWindow: MODEL_METRIC_SERIES_WINDOW,
    sourceSeriesLength: maxSeriesLength,
    indexSemantics:
      'series.<name>[n] and completedWeeks[n] retain original zero-based source indices; cite only indices present in the supplied objects.',
    omitted: ['older indicator-series values', 'full completed-week history', 'raw OHLC bars'],
  }
  return metrics
}

/** Fixed-key atomic reservation; caller keeps attempt creation in this same transaction. */
export async function reserveResearchLiveDispatch(
  tx: Parameters<Parameters<import('@diary/db').Database['transaction']>[0]>[0],
  now: Date,
): Promise<void> {
  const [reserved] = await tx
    .update(researchBudgetSessions)
    .set({ reserved: sql`${researchBudgetSessions.reserved} + 1`, updatedAt: now })
    .where(
      and(
        eq(researchBudgetSessions.budgetKey, DEFAULT_BUDGET_KEY),
        sql`${researchBudgetSessions.reserved} + ${researchBudgetSessions.consumed} + ${researchBudgetSessions.unknown} < ${researchBudgetSessions.dispatchLimit}`,
      ),
    )
    .returning({ id: researchBudgetSessions.id })
  if (!reserved) fail(429, 'RESEARCH_BUDGET_EXCEEDED', 'Research live-test budget has been exhausted or is unavailable')
}
