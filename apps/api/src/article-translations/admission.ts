import { eq } from 'drizzle-orm'
import { articleLocaleSchema, type AutomaticTranslationAdmission } from '@diary/contracts'
import {
  articleTranslationAiProfiles,
  articleTranslationAiSettings,
  articleTranslationRuntime,
  posts,
  type Database,
} from '@diary/db'
import { safeErrorContext } from '../diagnostics.js'
import { enqueueArticleTranslationJob } from './store.js'

type AiProfileRow = typeof articleTranslationAiProfiles.$inferSelect

export type TranslationProviderDecision =
  | { ok: true; aiProfile: AiProfileRow | undefined }
  | {
      ok: false
      reason: 'provider_unavailable' | 'privacy_restricted' | 'circuit_open'
      message: string
      resumeAt: Date | null
    }

/**
 * Resolve whether the configured automatic-translation provider can accept a
 * job. Both the publication admission path (`queueAutomaticTranslations`) and
 * the admin queue routes share this policy so the two entry points cannot
 * drift on provider configuration or privacy rules.
 */
export async function resolveTranslationProvider(options: {
  db: Database
  now: () => Date
  provider: 'edge' | 'ai'
  postAccess: (typeof posts.$inferSelect)['access']
}): Promise<TranslationProviderDecision> {
  const { db, provider } = options
  if (provider === 'edge') {
    const [runtime] = await db
      .select({ edgeDisabledUntil: articleTranslationRuntime.edgeDisabledUntil })
      .from(articleTranslationRuntime)
      .where(eq(articleTranslationRuntime.singleton, 'default'))
      .limit(1)
    if (runtime?.edgeDisabledUntil && runtime.edgeDisabledUntil > options.now())
      return {
        ok: false,
        reason: 'circuit_open',
        message: 'Microsoft Edge Translate is temporarily disabled after repeated provider failures',
        resumeAt: runtime.edgeDisabledUntil,
      }
    return { ok: true, aiProfile: undefined }
  }
  const [settings] = await db
    .select()
    .from(articleTranslationAiSettings)
    .where(eq(articleTranslationAiSettings.singleton, 'default'))
    .limit(1)
  if (!settings?.defaultProfileId)
    return {
      ok: false,
      reason: 'provider_unavailable',
      message: 'Select an enabled AI provider before translating',
      resumeAt: null,
    }
  const [profile] = await db
    .select()
    .from(articleTranslationAiProfiles)
    .where(eq(articleTranslationAiProfiles.id, settings.defaultProfileId))
    .limit(1)
  if (!profile?.enabled || !profile.baseUrl || !profile.model || !profile.encryptedApiKey)
    return {
      ok: false,
      reason: 'provider_unavailable',
      message: 'The selected AI provider is not configured or enabled',
      resumeAt: null,
    }
  if (options.postAccess === 'MEMBER' && !profile.allowMemberArticles)
    return {
      ok: false,
      reason: 'privacy_restricted',
      message: 'AI translation is not permitted for MEMBER articles by the current translation policy',
      resumeAt: null,
    }
  return { ok: true, aiProfile: profile }
}

export type AutomaticTranslationDependencies = {
  db: Database
  now: () => Date
  logger?: { error(message: string, context: Record<string, unknown>): void }
}

/**
 * Queue the enabled automatic translations for a freshly published post.
 * The admission policy is shared with the admin queue routes; publication only
 * maps a refusal to the non-throwing `AutomaticTranslationAdmission` shape.
 */
export async function queueAutomaticTranslations(
  dependencies: AutomaticTranslationDependencies,
  post: typeof posts.$inferSelect,
  requestedBy: bigint,
  requestId?: string,
): Promise<AutomaticTranslationAdmission | null> {
  if (post.status !== 'PUBLISHED' || !post.publishedAt || !post.autoTranslateEnabled) return null
  const provider = post.autoTranslateProvider
  if (provider !== 'edge' && provider !== 'ai')
    return {
      status: 'not_queued',
      reason: 'provider_unavailable',
      resumeAt: null,
    }
  if (provider === 'edge' && post.access !== 'PUBLIC')
    return {
      status: 'not_queued',
      reason: 'provider_unavailable',
      resumeAt: null,
    }
  const targets = articleLocaleSchema.array().safeParse(post.autoTranslateLocales)
  if (!targets.success)
    return {
      status: 'not_queued',
      reason: 'provider_unavailable',
      resumeAt: null,
    }
  const { db, now } = dependencies
  const logger = dependencies.logger ?? console
  try {
    const decision = await resolveTranslationProvider({
      db,
      now,
      provider,
      postAccess: post.access,
    })
    if (!decision.ok)
      return {
        status: 'not_queued',
        reason: decision.reason === 'circuit_open' ? 'provider_circuit_open' : 'provider_unavailable',
        resumeAt: decision.resumeAt?.toISOString() ?? null,
      }
    const aiProfile = decision.aiProfile
    let queued = 0
    let failed = 0
    for (const targetLocale of targets.data) {
      if (targetLocale === post.sourceLocale) continue
      try {
        await enqueueArticleTranslationJob(db, {
          postId: post.id,
          targetLocale,
          provider,
          requestedBy,
          aiProfileId: aiProfile?.id ?? null,
          aiProfileName: aiProfile?.name ?? null,
          configRevision: aiProfile?.revision ?? null,
          now: now(),
        })
        queued += 1
      } catch (error) {
        failed += 1
        logger.error('Automatic article translation enqueue failed', {
          operation: 'article_translation_enqueue',
          stage: 'enqueue',
          requestId,
          postId: post.id.toString(),
          targetLocale,
          provider,
          ...safeErrorContext(error),
        })
      }
    }
    if (failed > 0)
      return {
        status: queued > 0 ? 'partial' : 'not_queued',
        reason: 'queue_unavailable',
        resumeAt: null,
      }
    return queued > 0
      ? { status: 'queued', reason: null, resumeAt: null }
      : {
          status: 'not_queued',
          reason: 'provider_unavailable',
          resumeAt: null,
        }
  } catch (error) {
    logger.error('Automatic article translation admission failed', {
      operation: 'article_translation_enqueue',
      stage: 'admission',
      requestId,
      postId: post.id.toString(),
      provider,
      ...safeErrorContext(error),
    })
    return {
      status: 'not_queued',
      reason: 'settings_unavailable',
      resumeAt: null,
    }
  }
}
