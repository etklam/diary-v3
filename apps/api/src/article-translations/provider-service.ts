import { and, asc, eq, sql } from 'drizzle-orm'
import {
  articleTranslationAiProviderSchema,
  type articleTranslationAiDefaultUpdateSchema,
  type articleTranslationAiProviderSaveSchema,
  type articleTranslationAiProviderUpdateSchema,
  type ErrorCode,
} from '@diary/contracts'
import { articleTranslationAiProfiles, articleTranslationAiSettings, type Database } from '@diary/db'
import type { z } from 'zod'
import { isUniqueViolation } from '../app-context.js'
import { validateHttpsAiBaseUrl } from '../ai-reports/outbound-policy.js'
import { encryptAiSecret } from '../infra/secrets.js'

type PostFail = (status: number, code: ErrorCode, message: string) => never

export function safeAiProfile(profile: typeof articleTranslationAiProfiles.$inferSelect) {
  return articleTranslationAiProviderSchema.parse({
    id: profile.id.toString(),
    name: profile.name,
    enabled: profile.enabled,
    baseUrl: profile.baseUrl ?? '',
    model: profile.model ?? '',
    secretConfigured: Boolean(profile.encryptedApiKey),
    revision: profile.revision,
    timeoutMs: profile.timeoutMs,
    prompt: profile.translationPrompt,
    promptVersion: profile.promptVersion,
    maxTokens: profile.maxTokens,
    maxCallsPerJob: profile.maxCallsPerJob,
    tokenBudgetPerJob: profile.tokenBudgetPerJob,
    allowMemberArticles: profile.allowMemberArticles,
  })
}

export type ArticleTranslationProviderServiceDependencies = {
  db: Database
  now: () => Date
  fail: PostFail
}

/** AI provider CRUD for article translations, including secret encryption and URL policy. */
export function createArticleTranslationProviderService({
  db,
  now,
  fail,
}: ArticleTranslationProviderServiceDependencies) {
  const readAiProviders = async () => {
    const [[settings], providers] = await Promise.all([
      db
        .select()
        .from(articleTranslationAiSettings)
        .where(eq(articleTranslationAiSettings.singleton, 'default'))
        .limit(1),
      db
        .select()
        .from(articleTranslationAiProfiles)
        .orderBy(asc(articleTranslationAiProfiles.name), asc(articleTranslationAiProfiles.id)),
    ])
    return {
      providers: providers.map(safeAiProfile),
      defaultProviderId: settings?.defaultProfileId?.toString() ?? null,
    }
  }

  const profileValues = (
    input: z.infer<typeof articleTranslationAiProviderSaveSchema>,
    encryptedApiKey: string | null,
    actorId: bigint,
    revision: number,
  ) => ({
    name: input.name,
    enabled: input.enabled,
    baseUrl: validateHttpsAiBaseUrl(input.baseUrl).href.replace(/\/$/, ''),
    model: input.model,
    encryptedApiKey,
    timeoutMs: input.timeoutMs,
    translationPrompt: input.prompt,
    promptVersion: input.promptVersion,
    maxTokens: input.maxTokens,
    maxCallsPerJob: input.maxCallsPerJob,
    tokenBudgetPerJob: input.tokenBudgetPerJob,
    allowMemberArticles: input.allowMemberArticles,
    revision,
    updatedBy: actorId,
    updatedAt: now(),
  })

  const create = async (input: z.infer<typeof articleTranslationAiProviderSaveSchema>, actorId: bigint) => {
    try {
      validateHttpsAiBaseUrl(input.baseUrl)
    } catch {
      return fail(400, 'AI_UNSAFE_ENDPOINT', 'Provider endpoint must be a safe HTTPS base URL')
    }
    const encryptedApiKey = input.apiKey ? encryptAiSecret(input.apiKey, 'article-translation-api-key') : null
    if (input.enabled && !encryptedApiKey)
      return fail(400, 'AI_NOT_CONFIGURED', 'Add an API key before enabling this provider')
    const [duplicate] = await db
      .select({ id: articleTranslationAiProfiles.id })
      .from(articleTranslationAiProfiles)
      .where(sql`lower(${articleTranslationAiProfiles.name}) = lower(${input.name})`)
      .limit(1)
    if (duplicate) return fail(409, 'AI_ADMIN_REVISION_CONFLICT', 'A provider with this name already exists')
    try {
      const [created] = await db
        .insert(articleTranslationAiProfiles)
        .values(profileValues(input, encryptedApiKey, actorId, 1))
        .returning()
      if (!created) return fail(500, 'SYS_INTERNAL_ERROR', 'Provider profile could not be created')
      return safeAiProfile(created)
    } catch (error) {
      if (isUniqueViolation(error))
        return fail(409, 'AI_ADMIN_REVISION_CONFLICT', 'A provider with this name already exists')
      throw error
    }
  }

  const setDefault = async (input: z.infer<typeof articleTranslationAiDefaultUpdateSchema>, actorId: bigint) => {
    const requestedId = input.providerId === null ? null : BigInt(input.providerId)
    await db.transaction(async tx => {
      await tx
        .insert(articleTranslationAiSettings)
        .values({ singleton: 'default', updatedAt: now() })
        .onConflictDoNothing()
      if (requestedId !== null) {
        const [profile] = await tx
          .select()
          .from(articleTranslationAiProfiles)
          .where(eq(articleTranslationAiProfiles.id, requestedId))
          .for('update')
        if (!profile) return fail(404, 'ARTICLE_TRANSLATION_PROVIDER_DISABLED', 'AI provider not found')
        if (!profile.enabled || !profile.baseUrl || !profile.model || !profile.encryptedApiKey) {
          return fail(
            409,
            'ARTICLE_TRANSLATION_PROVIDER_DISABLED',
            'Enable and configure this provider before selecting it',
          )
        }
      }
      const [settings] = await tx
        .select()
        .from(articleTranslationAiSettings)
        .where(eq(articleTranslationAiSettings.singleton, 'default'))
        .for('update')
      if (!settings) return fail(500, 'SYS_INTERNAL_ERROR', 'AI provider settings are unavailable')
      await tx
        .update(articleTranslationAiSettings)
        .set({
          defaultProfileId: requestedId,
          revision: settings.revision + 1,
          updatedBy: actorId,
          updatedAt: now(),
        })
        .where(eq(articleTranslationAiSettings.singleton, 'default'))
    })
    return readAiProviders()
  }

  const update = async (
    id: bigint,
    input: z.infer<typeof articleTranslationAiProviderUpdateSchema>,
    actorId: bigint,
  ) => {
    try {
      validateHttpsAiBaseUrl(input.baseUrl)
    } catch {
      return fail(400, 'AI_UNSAFE_ENDPOINT', 'Provider endpoint must be a safe HTTPS base URL')
    }
    const encryptedApiKey = input.apiKey ? encryptAiSecret(input.apiKey, 'article-translation-api-key') : null
    let result: typeof articleTranslationAiProfiles.$inferSelect
    try {
      result = await db.transaction(async tx => {
        const [existing] = await tx
          .select()
          .from(articleTranslationAiProfiles)
          .where(eq(articleTranslationAiProfiles.id, id))
          .for('update')
        if (!existing) return fail(404, 'ARTICLE_TRANSLATION_PROVIDER_DISABLED', 'AI provider not found')
        if (existing.revision !== input.expectedRevision)
          return fail(409, 'AI_ADMIN_REVISION_CONFLICT', 'Provider settings changed; reload and retry')
        const [duplicate] = await tx
          .select({ id: articleTranslationAiProfiles.id })
          .from(articleTranslationAiProfiles)
          .where(
            and(
              sql`lower(${articleTranslationAiProfiles.name}) = lower(${input.name})`,
              sql`${articleTranslationAiProfiles.id} <> ${id}`,
            ),
          )
          .limit(1)
        if (duplicate) return fail(409, 'AI_ADMIN_REVISION_CONFLICT', 'A provider with this name already exists')
        const [settings] = await tx
          .select()
          .from(articleTranslationAiSettings)
          .where(eq(articleTranslationAiSettings.singleton, 'default'))
          .for('update')
        if (settings?.defaultProfileId === id && !input.enabled)
          return fail(
            409,
            'ARTICLE_TRANSLATION_PROVIDER_DISABLED',
            'Select another default provider before disabling this one',
          )
        const nextSecret = encryptedApiKey ?? existing.encryptedApiKey
        if (input.enabled && !nextSecret)
          return fail(400, 'AI_NOT_CONFIGURED', 'Add an API key before enabling this provider')
        const [updated] = await tx
          .update(articleTranslationAiProfiles)
          .set({
            ...profileValues(input, nextSecret, actorId, existing.revision + 1),
          })
          .where(
            and(
              eq(articleTranslationAiProfiles.id, id),
              eq(articleTranslationAiProfiles.revision, input.expectedRevision),
            ),
          )
          .returning()
        if (!updated) return fail(409, 'AI_ADMIN_REVISION_CONFLICT', 'Provider settings changed; reload and retry')
        return updated
      })
    } catch (error) {
      if (isUniqueViolation(error))
        return fail(409, 'AI_ADMIN_REVISION_CONFLICT', 'A provider with this name already exists')
      throw error
    }
    return safeAiProfile(result)
  }

  return { readAiProviders, create, setDefault, update }
}
