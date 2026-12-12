import { z } from 'zod'
import type { ErrorCode } from '@diary/contracts'
import { and, eq, isNull, lt, or } from 'drizzle-orm'
import { aiReportAttempts, aiProviderConfigVersions, aiReports, aiRuntimeState, type Database } from '@diary/db'
import { generateAiAnalysis } from './deepseek-provider.js'
import { AiProviderError, type AiTransport } from './outbound-policy.js'
import { buildAiMessages } from './prompt-renderer.js'
import { decryptAiSecret } from './secrets.js'
import { validateAiAnalysis } from './output-validator.js'
import { countActiveCallSlots, lockAiGlobal, reapExpiredCallSlots } from './job-store.js'
import { consumeGlobalAiBudget, releaseGlobalAiBudget, reserveGlobalAiBudget, settleGlobalAiBudget } from './budget.js'
import { recordUserQuotaUsage, releaseUserQuota } from './quota.js'

/**
 * AI admin operations shared by the admin routes, shared-prompt routes, the
 * report service and Guru analysis. Keeping them out of `admin-routes.ts`
 * removes the route-to-route import edge and the duplicate cancellation logic.
 */

export type ReportType = 'weekly' | 'monthly'

export const syntheticContext = (reportType: ReportType) => ({
  period: {
    periodType: reportType,
    periodStart: reportType === 'monthly' ? '2026-01-01' : '2026-01-05',
    periodEndExclusive: reportType === 'monthly' ? '2026-02-01' : '2026-01-12',
    isPartialPeriod: false,
  },
  timezone: 'UTC',
  locale: 'en',
  coverage: {
    diaries: { count: 0, available: true },
    transactions: { count: 0, available: false },
    holdings: { count: 0, available: false },
    disciplines: { count: 0, available: false },
    notes: ['Synthetic capability fixture; no user content.'],
  },
  metrics: [],
  sources: [],
  diaries: [],
  transactions: [],
  disciplines: [],
})

export function mapProviderError(error: unknown): { status: number; code: ErrorCode; message: string } {
  if (error instanceof Error && error.message === 'AI_ADMIN_REVISION_CONFLICT')
    return {
      status: 409,
      code: 'AI_ADMIN_REVISION_CONFLICT',
      message: 'The settings changed; reload and retry the synthetic test',
    }
  if (error instanceof z.ZodError)
    return { status: 502, code: 'AI_OUTPUT_INVALID', message: 'The provider returned an invalid response' }
  if (error instanceof AiProviderError) {
    if (error.code === 'AI_PROVIDER_RATE_LIMITED')
      return { status: 429, code: 'AI_PROVIDER_RATE_LIMITED', message: 'The AI provider is rate limited' }
    if (error.code === 'AI_OUTPUT_INVALID')
      return { status: 502, code: 'AI_OUTPUT_INVALID', message: 'The provider returned an invalid response' }
    if (error.code === 'AI_NOT_CONFIGURED')
      return { status: 503, code: 'AI_NOT_CONFIGURED', message: 'AI provider configuration is incomplete' }
    if (error.code === 'AI_REPORT_CONTEXT_TOO_LARGE')
      return { status: 413, code: 'AI_REPORT_CONTEXT_TOO_LARGE', message: 'The synthetic test payload is too large' }
    if (error.code === 'AI_UNSAFE_ENDPOINT')
      return { status: 400, code: 'SYS_VALIDATION_ERROR', message: 'The provider endpoint is not allowed' }
  }
  return { status: 502, code: 'SYS_EXTERNAL_SERVICE_ERROR', message: 'The AI provider could not be reached' }
}

export function providerToConfig(row: typeof aiProviderConfigVersions.$inferSelect) {
  if (!row.encryptedApiKey) throw new AiProviderError('AI_NOT_CONFIGURED')
  return {
    baseUrl: row.baseUrl,
    apiKey: decryptAiSecret(row.encryptedApiKey, 'provider-api-key'),
    model: row.model,
    timeoutMs: row.timeoutMs,
    maxOutputTokens: row.maxOutputTokens,
    thinking: row.thinking,
  }
}

export function estimateCost(
  row: typeof aiProviderConfigVersions.$inferSelect,
  usage: { inputTokens?: number | null; outputTokens?: number | null } | null,
): number | null {
  if (
    !usage ||
    usage.inputTokens === null ||
    usage.inputTokens === undefined ||
    usage.outputTokens === null ||
    usage.outputTokens === undefined
  )
    return null
  if (row.inputPricePerMillionCents === null || row.outputPricePerMillionCents === null) return null
  const input = Math.ceil((usage.inputTokens * row.inputPricePerMillionCents) / 1_000_000)
  const output = Math.ceil((usage.outputTokens * row.outputPricePerMillionCents) / 1_000_000)
  return input + output
}

export interface AdminAttemptReservation {
  id: bigint
  month: string
  reservationCostCents: number
}

function monthFor(value: Date): string {
  return `${value.toISOString().slice(0, 7)}-01`
}

/** Admit a manual test before opening a provider connection. */
export async function admitAdminAttempt(
  db: Database,
  provider: typeof aiProviderConfigVersions.$inferSelect,
  actorUserId: bigint,
  admittedAt: Date,
): Promise<AdminAttemptReservation | null> {
  const reservation = { month: monthFor(admittedAt), reservationCostCents: provider.reservationCostCents }
  return db.transaction(async tx => {
    await lockAiGlobal(tx)
    await reapExpiredCallSlots(tx, admittedAt)
    // Keep a crashed manual attempt conservative for the maximum supported
    // provider timeout. A new draft must never reap a slower call admitted by
    // an older configuration.
    const staleBefore = new Date(admittedAt.getTime() - 305_000)
    const stale = await tx
      .select({
        id: aiReportAttempts.id,
        reservationBucketMonth: aiReportAttempts.reservationBucketMonth,
        reservationCostCents: aiReportAttempts.reservationCostCents,
      })
      .from(aiReportAttempts)
      .where(
        and(
          isNull(aiReportAttempts.reportId),
          eq(aiReportAttempts.status, 'dispatched'),
          lt(aiReportAttempts.dispatchedAt, staleBefore),
        ),
      )
      .for('update')
    for (const row of stale) {
      const [expired] = await tx
        .update(aiReportAttempts)
        .set({
          status: 'unknown',
          errorCode: 'AI_PROVIDER_OUTCOME_UNKNOWN',
          finishedAt: admittedAt,
          slotReleasedAt: admittedAt,
        })
        .where(and(eq(aiReportAttempts.id, row.id), eq(aiReportAttempts.status, 'dispatched')))
        .returning({ id: aiReportAttempts.id })
      if (expired && row.reservationCostCents > 0) {
        await settleGlobalAiBudget(tx, {
          month: row.reservationBucketMonth,
          reservationCostCents: row.reservationCostCents,
          actualCostCents: null,
          inputTokens: null,
          outputTokens: null,
        })
      }
    }
    if ((await countActiveCallSlots(tx)) >= 2) return null
    const admitted = await reserveGlobalAiBudget(tx, {
      ...reservation,
      monthlyBudgetCents: provider.monthlyBudgetCents,
    })
    if (!admitted) return null
    const [attempt] = await tx
      .insert(aiReportAttempts)
      .values({
        reportId: null,
        userId: actorUserId,
        status: 'dispatched',
        providerConfigVersionId: provider.id,
        model: provider.model,
        pricingVersion: provider.pricingVersion,
        pricingCurrency: provider.pricingCurrency,
        reservationBucketMonth: reservation.month,
        reservationCostCents: reservation.reservationCostCents,
        slotExpiresAt: new Date(admittedAt.getTime() + provider.timeoutMs + 5_000),
        estimatedCostCents: provider.reservationCostCents,
        reservedAt: admittedAt,
        dispatchedAt: admittedAt,
      })
      .returning({ id: aiReportAttempts.id })
    if (!attempt) throw new Error('AI_ATTEMPT_NOT_RECORDED')
    // Consume the conservative bound before the outbound call. If the
    // process crashes after this commit, the bound is still accounted for.
    await consumeGlobalAiBudget(tx, reservation)
    return { id: attempt.id, ...reservation }
  })
}

export async function settleAdminAttempt(
  db: Database,
  input: {
    reservation: AdminAttemptReservation
    status: 'succeeded' | 'failed' | 'unknown'
    finishedAt: Date
    actualCostCents: number | null
    inputTokens: number | null
    outputTokens: number | null
    providerRequestId?: string | null
    latencyMs?: number | null
    errorCode?: string | null
  },
): Promise<boolean> {
  return db.transaction(async tx => {
    await lockAiGlobal(tx)
    const update: Partial<typeof aiReportAttempts.$inferInsert> = {
      status: input.status,
      providerRequestId: input.providerRequestId ?? null,
      inputTokens: input.inputTokens,
      outputTokens: input.outputTokens,
      estimatedCostCents: input.actualCostCents ?? undefined,
      latencyMs: input.latencyMs ?? null,
      errorCode: input.errorCode ?? null,
      finishedAt: input.finishedAt,
      slotReleasedAt: input.finishedAt,
    }
    const [attempt] = await tx
      .update(aiReportAttempts)
      .set(update)
      .where(and(eq(aiReportAttempts.id, input.reservation.id), eq(aiReportAttempts.status, 'dispatched')))
      .returning({ id: aiReportAttempts.id })
    if (!attempt) return false
    await settleGlobalAiBudget(tx, {
      month: input.reservation.month,
      reservationCostCents: input.reservation.reservationCostCents,
      actualCostCents: input.actualCostCents,
      inputTokens: input.inputTokens,
      outputTokens: input.outputTokens,
    })
    return true
  })
}

/**
 * Cancel a user's queued/running report work inside a caller-owned transaction
 * and release its reservations. Used both when admin access is revoked and when
 * the user withdraws consent; only the recorded error code differs.
 */
export async function cancelOwnerJobsInTransaction(
  tx: Pick<Database, 'select' | 'update' | 'execute'>,
  userId: bigint,
  now: Date,
  errorCode = 'AI_ACCESS_DENIED',
) {
  const rows = await tx
    .select({
      id: aiReports.id,
      createdAt: aiReports.createdAt,
      dispatchedAt: aiReports.dispatchedAt,
      reservationBucketMonth: aiReports.reservationBucketMonth,
      reservationCostCents: aiReports.reservationCostCents,
    })
    .from(aiReports)
    .where(
      and(
        eq(aiReports.userId, userId),
        or(eq(aiReports.status, 'queued'), eq(aiReports.status, 'running')),
        isNull(aiReports.deletedAt),
      ),
    )
    .for('update')
  for (const row of rows) {
    await tx
      .update(aiReports)
      .set({
        status: 'cancelled',
        errorCode,
        finishedAt: now,
        leaseToken: null,
        workerId: null,
        leaseExpiresAt: null,
        heartbeatAt: null,
        updatedAt: now,
      })
      .where(and(eq(aiReports.id, row.id), or(eq(aiReports.status, 'queued'), eq(aiReports.status, 'running'))))
    if (!row.dispatchedAt) {
      await releaseUserQuota(tx, {
        userId,
        bucketMonth: `${row.createdAt.toISOString().slice(0, 7)}-01`,
        reservationCostCents: 0,
      })
      if (row.reservationCostCents > 0)
        await releaseGlobalAiBudget(tx, {
          month: row.reservationBucketMonth,
          reservationCostCents: row.reservationCostCents,
        })
    } else {
      const [attempt] = await tx
        .update(aiReportAttempts)
        .set({ status: 'cancelled', errorCode, finishedAt: now })
        .where(and(eq(aiReportAttempts.reportId, row.id), eq(aiReportAttempts.status, 'dispatched')))
        .returning({ id: aiReportAttempts.id })
      if (attempt) {
        if (row.reservationCostCents > 0)
          await settleGlobalAiBudget(tx, {
            month: row.reservationBucketMonth,
            reservationCostCents: row.reservationCostCents,
            actualCostCents: null,
            inputTokens: null,
            outputTokens: null,
          })
        await recordUserQuotaUsage(
          tx,
          { userId, bucketMonth: `${row.createdAt.toISOString().slice(0, 7)}-01`, reservationCostCents: 0 },
          { unknown: true },
        )
      }
    }
  }
}

export async function currentProvider(db: Database) {
  const [runtime] = await db
    .select({ activeProviderConfigId: aiRuntimeState.activeProviderConfigId })
    .from(aiRuntimeState)
    .where(eq(aiRuntimeState.singleton, 'default'))
    .limit(1)
  if (!runtime?.activeProviderConfigId) return null
  // Match report generation: a draft revision selected in runtime state is not
  // usable until it is published.
  const [row] = await db
    .select()
    .from(aiProviderConfigVersions)
    .where(
      and(
        eq(aiProviderConfigVersions.id, runtime.activeProviderConfigId),
        eq(aiProviderConfigVersions.status, 'published'),
      ),
    )
    .limit(1)
  return row ?? null
}

export async function runSyntheticTest(
  provider: typeof aiProviderConfigVersions.$inferSelect,
  template: string,
  reportType: ReportType,
  transport: AiTransport | undefined,
) {
  const config = providerToConfig(provider)
  const context = syntheticContext(reportType)
  const result = await generateAiAnalysis(
    {
      ...config,
      messages: buildAiMessages({
        template,
        locale: 'en',
        periodLabel: 'Synthetic capability test',
        periodStart: context.period.periodStart,
        periodEnd: context.period.periodEndExclusive,
        context,
      }),
    },
    transport,
  )
  return { result, analysis: validateAiAnalysis(result.analysis, context) }
}
