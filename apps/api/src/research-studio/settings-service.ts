import { and, asc, desc, eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import { researchRuntimeSchema, researchRuntimeUpdateSchema, researchSearchAvailabilitySchema } from '@diary/contracts'
import type { Database } from '@diary/db'
import {
  researchBudgetSessions,
  researchInstrumentProfiles,
  researchMethodProfiles,
  researchProviderConfigs,
  researchRuntimeState,
  researchSearchBudgets,
  users,
} from '@diary/db'
import { encryptAiSecret } from '../infra/secrets.js'
import { fail } from './errors.js'
import type { ResearchStudioServiceContext } from './service-context.js'
import { TAVILY_SEARCH_POLICY, YAHOO_RESEARCH_POLICY } from './source-policy.js'
import {
  DEFAULT_BUDGET_KEY,
  NO_OFFICIAL_SOURCE_POLICY,
  instrumentFromRow,
  iso,
  methodFromRow,
  providerView,
  sourceAvailability,
} from './service-helpers.js'

export async function ensureRuntime(
  this: ResearchStudioServiceContext,
  tx: Database | Parameters<Parameters<Database['transaction']>[0]>[0],
  lock = false,
) {
  const [state] = await tx
    .select()
    .from(researchRuntimeState)
    .where(eq(researchRuntimeState.singleton, 'default'))
    .limit(1)
  if (state) {
    if (!lock) return state
    const [locked] = await tx
      .select()
      .from(researchRuntimeState)
      .where(eq(researchRuntimeState.singleton, 'default'))
      .limit(1)
      .for('update')
    return locked ?? state
  }
  await tx.insert(researchRuntimeState).values({ singleton: 'default' }).onConflictDoNothing()
  const [created] = await tx
    .select()
    .from(researchRuntimeState)
    .where(eq(researchRuntimeState.singleton, 'default'))
    .limit(1)
  if (!created) fail(503, 'RESEARCH_DISABLED', 'Research runtime state is unavailable')
  return created
}

export async function ensureBudget(
  this: ResearchStudioServiceContext,
  tx: Database | Parameters<Parameters<Database['transaction']>[0]>[0],
  lock = false,
) {
  const [budget] = await tx
    .select()
    .from(researchBudgetSessions)
    .where(eq(researchBudgetSessions.budgetKey, DEFAULT_BUDGET_KEY))
    .limit(1)
  if (!budget) fail(503, 'RESEARCH_BUDGET_EXCEEDED', 'Durable research dispatch budget is unavailable')
  if (!lock) return budget
  const [locked] = await tx
    .select()
    .from(researchBudgetSessions)
    .where(eq(researchBudgetSessions.id, budget.id))
    .limit(1)
    .for('update')
  if (!locked) fail(503, 'RESEARCH_BUDGET_EXCEEDED', 'Durable research dispatch budget is unavailable')
  return locked
}

export function assertRuntimeEnabled(
  this: ResearchStudioServiceContext,
  runtime: Pick<typeof researchRuntimeState.$inferSelect, 'featureEnabled'>,
) {
  if (!runtime.featureEnabled) fail(503, 'RESEARCH_DISABLED', 'Research Studio is disabled')
}

export async function methods(this: ResearchStudioServiceContext) {
  const rows = await this.db
    .select()
    .from(researchMethodProfiles)
    .orderBy(asc(researchMethodProfiles.methodKey), desc(researchMethodProfiles.version))
  return rows.map(methodFromRow)
}

export async function instruments(this: ResearchStudioServiceContext, methodProfileId?: bigint) {
  const rows = await this.db
    .select()
    .from(researchInstrumentProfiles)
    .where(
      methodProfileId === undefined
        ? eq(researchInstrumentProfiles.enabled, true)
        : and(
            eq(researchInstrumentProfiles.methodProfileId, methodProfileId),
            eq(researchInstrumentProfiles.enabled, true),
          ),
    )
    .orderBy(asc(researchInstrumentProfiles.symbol))
  return rows.map(instrumentFromRow)
}

export async function settings(this: ResearchStudioServiceContext) {
  const [runtime, provider, budget, searchBudgets] = await Promise.all([
    this.db.select().from(researchRuntimeState).where(eq(researchRuntimeState.singleton, 'default')).limit(1),
    this.db
      .select()
      .from(researchProviderConfigs)
      .where(eq(researchProviderConfigs.status, 'ACTIVE'))
      .orderBy(desc(researchProviderConfigs.revision))
      .limit(1),
    this.db
      .select()
      .from(researchBudgetSessions)
      .where(eq(researchBudgetSessions.budgetKey, DEFAULT_BUDGET_KEY))
      .limit(1),
    this.db.select().from(researchSearchBudgets).where(eq(researchSearchBudgets.singleton, 'default')).limit(1),
  ])
  const state = runtime[0] ?? {
    revision: 1,
    featureEnabled: false,
    generationEnabled: false,
    workerId: null,
    workerHeartbeatAt: null,
  }
  const currentBudget = budget[0]
  const searchBudget = searchBudgets[0]
  const tavilyConfigured = Boolean(process.env.TAVILY_API_KEY?.trim())
  const searchStatus = !tavilyConfigured
    ? 'SEARCH_NOT_CONFIGURED'
    : !searchBudget?.enabled || searchBudget.callLimit <= 0
      ? 'SEARCH_BUDGET_NOT_CONFIGURED'
      : searchBudget.reserved + searchBudget.consumed + searchBudget.unknown >= searchBudget.callLimit
        ? 'SEARCH_QUOTA_EXCEEDED'
        : 'READY'
  return {
    runtime: researchRuntimeSchema.parse({
      revision: state.revision,
      featureEnabled: state.featureEnabled,
      generationEnabled: state.generationEnabled,
      workerAvailable: Boolean(
        state.workerHeartbeatAt && this.now().getTime() - state.workerHeartbeatAt.getTime() < 120_000,
      ),
      workerId: state.workerId,
      workerHeartbeatAt: iso(state.workerHeartbeatAt),
      budget: {
        sessionId: currentBudget ? String(currentBudget.id) : null,
        limit: currentBudget?.dispatchLimit ?? 0,
        reserved: currentBudget?.reserved ?? 0,
        consumed: currentBudget?.consumed ?? 0,
        unknown: currentBudget?.unknown ?? 0,
      },
    }),
    provider: provider[0] ? providerView(provider[0]) : null,
    sources: [
      sourceAvailability(YAHOO_RESEARCH_POLICY, Boolean(this.evidenceProvider)),
      sourceAvailability(TAVILY_SEARCH_POLICY, tavilyConfigured && searchStatus === 'READY'),
      ...(this.officialSourcePolicies.length > 0
        ? this.officialSourcePolicies.map(policy => sourceAvailability(policy, true))
        : [sourceAvailability(NO_OFFICIAL_SOURCE_POLICY, false)]),
    ],
    search: researchSearchAvailabilitySchema.parse({
      status: searchStatus,
      configured: tavilyConfigured,
      budget: {
        limit: searchBudget?.enabled ? searchBudget.callLimit : null,
        reserved: searchBudget?.reserved ?? 0,
        consumed: searchBudget?.consumed ?? 0,
        unknown: searchBudget?.unknown ?? 0,
      },
    }),
  }
}

export async function updateRuntime(
  this: ResearchStudioServiceContext,
  input: z.infer<typeof researchRuntimeUpdateSchema>,
  actorId: bigint,
) {
  researchRuntimeUpdateSchema.parse(input)
  await this.db.transaction(async tx => {
    const current = await this.ensureRuntime(tx, true)
    await this.ensureBudget(tx, true)
    if (current.revision !== input.expectedRevision)
      fail(409, 'RESEARCH_REVISION_CONFLICT', 'Research runtime settings changed; reload and retry')
    const [actor] = await tx.select({ role: users.role }).from(users).where(eq(users.id, actorId)).limit(1)
    if (actor?.role !== 'ADMIN') fail(403, 'AUTH_FORBIDDEN', 'Admin access required')
    const [next] = await tx
      .update(researchRuntimeState)
      .set({
        featureEnabled: input.featureEnabled ?? current.featureEnabled,
        generationEnabled: input.generationEnabled ?? current.generationEnabled,
        revision: current.revision + 1,
        updatedAt: this.now(),
      })
      .where(eq(researchRuntimeState.singleton, 'default'))
      .returning()
    if (!next) fail(409, 'RESEARCH_REVISION_CONFLICT', 'Research runtime settings changed; reload and retry')
  })
  return (await this.settings()).runtime
}

export async function updateProvider(
  this: ResearchStudioServiceContext,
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
) {
  if (input.model !== 'openrouter/free')
    fail(400, 'SYS_VALIDATION_ERROR', 'Only openrouter/free is allowed for Research Studio')
  const created = await this.db.transaction(async tx => {
    await this.ensureRuntime(tx, true)
    await this.ensureBudget(tx, true)
    const [actor] = await tx.select({ role: users.role }).from(users).where(eq(users.id, actorId)).limit(1)
    if (actor?.role !== 'ADMIN') fail(403, 'AUTH_FORBIDDEN', 'Admin access required')
    const currentRows = await tx
      .select()
      .from(researchProviderConfigs)
      .orderBy(desc(researchProviderConfigs.revision))
      .limit(1)
      .for('update')
    const current = currentRows[0]
    const currentRevision = current?.revision ?? 0
    if (input.expectedRevision !== currentRevision)
      fail(409, 'RESEARCH_REVISION_CONFLICT', 'Research provider settings changed; reload and retry')
    let encryptedApiKey = current?.encryptedApiKey ?? null
    if (input.apiKey) {
      try {
        encryptedApiKey = encryptAiSecret(input.apiKey, 'research-openrouter')
      } catch {
        fail(503, 'RESEARCH_PROVIDER_NOT_CONFIGURED', 'Server encryption for provider credentials is unavailable')
      }
    }
    const [saved] = await tx
      .insert(researchProviderConfigs)
      .values({
        revision: currentRevision + 1,
        status: 'ACTIVE',
        provider: 'openrouter',
        protocol: 'chat_completions',
        baseUrl: input.baseUrl,
        model: input.model,
        maxInputTokens: input.maxInputTokens,
        maxOutputTokens: input.maxOutputTokens,
        timeoutMs: input.timeoutMs,
        encryptedApiKey,
        createdBy: actorId,
        createdAt: this.now(),
        updatedAt: this.now(),
      })
      .returning()
    if (!saved) throw new Error('Research provider was not saved')
    await tx
      .update(researchProviderConfigs)
      .set({ status: 'RETIRED', updatedAt: this.now() })
      .where(and(eq(researchProviderConfigs.status, 'ACTIVE'), sql`${researchProviderConfigs.id} <> ${saved.id}`))
    return saved
  })
  return providerView(created)
}
