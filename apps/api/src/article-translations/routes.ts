import type { Context, Hono } from 'hono'
import type { z } from 'zod'
import {
  articleLocaleSchema,
  articleTranslationActionResponseSchema,
  articleTranslationAdminResponseSchema,
  articleTranslationBatchRequestSchema,
  articleTranslationBatchResponseSchema,
  articleTranslationStatesQuerySchema,
  articleTranslationStatesResponseSchema,
  ARTICLE_TRANSLATION_BATCH_LIMIT,
  articleTranslationAiDefaultUpdateSchema,
  articleTranslationAiProviderSaveSchema,
  articleTranslationAiProvidersResponseSchema,
  articleTranslationAiProviderUpdateSchema,
  articleTranslationJobRequestSchema,
  articleTranslationJobResponseSchema,
  articleTranslationEditRequestSchema,
  serializedIdSchema,
  type ArticleLocale,
  type ErrorCode,
} from '@diary/contracts'
import type { Database } from '@diary/db'
import type { AppEnv } from '../app-context.js'
import { requireAdminFresh } from '../infra/auth-guards.js'
import { fail as apiFail, validationError as apiValidationError, parseJson as apiParseJson } from '../app-context.js'
import { RATE_LIMIT_POLICIES } from '../rate-limit/policies.js'
import type { RateLimitPolicy } from '../rate-limit/types.js'
import type { ResearchLatestCompletedSession } from '../research-studio/types.js'
import { createArticleTranslationAdminService, jobStatus } from './admin-service.js'
import { createArticleTranslationProviderService } from './provider-service.js'

type PostFail = (
  status: number,
  code: ErrorCode,
  message: string,
  details?: { field?: string; message?: string }[] | null,
) => never

function postId(value: string | undefined, validationError: (error: z.ZodError) => never): bigint {
  const result = serializedIdSchema.safeParse(value)
  if (!result.success) return validationError(result.error)
  return BigInt(result.data)
}

function aiProfileId(value: string | undefined, validationError: (error: z.ZodError) => never): bigint {
  const result = serializedIdSchema.safeParse(value)
  if (!result.success) return validationError(result.error)
  return BigInt(result.data)
}

function locale(value: string | undefined, validationError: (error: z.ZodError) => never): ArticleLocale {
  const result = articleLocaleSchema.safeParse(value)
  if (!result.success) return validationError(result.error)
  return result.data
}

export function registerArticleTranslationRoutes(
  app: Hono<AppEnv>,
  dependencies: {
    db: Database
    now: () => Date
    latestCompletedSession?: ResearchLatestCompletedSession
    consume: (context: Context<AppEnv>, policy: RateLimitPolicy, scope: string, identity: string) => Promise<void>
    fail?: PostFail
    validationError?: (error: z.ZodError) => never
    parseJson?: <T>(context: Context<AppEnv>, schema: z.ZodType<T>) => Promise<T>
  },
) {
  const {
    db,
    now,
    fail = apiFail,
    validationError = apiValidationError,
    parseJson = apiParseJson,
    consume,
  } = dependencies
  const admin = (c: Context<AppEnv>) => {
    c.header('Cache-Control', 'no-store')
    return requireAdminFresh(c, db)
  }
  const service = createArticleTranslationAdminService({
    db,
    now,
    fail,
    latestCompletedSession: dependencies.latestCompletedSession,
  })
  const providerService = createArticleTranslationProviderService({ db, now, fail })

  app.get('/api/blog/admin/:id/translations', async c => {
    await admin(c)
    const id = postId(c.req.param('id'), validationError)
    const data = await service.overview(id)
    if (!data) return fail(404, 'BLOG_NOT_FOUND', 'Post not found')
    return c.json(articleTranslationAdminResponseSchema.parse(data))
  })

  app.post('/api/blog/admin/:id/translations/jobs', async c => {
    const actorId = await admin(c)
    const id = postId(c.req.param('id'), validationError)
    const input = await parseJson(c, articleTranslationJobRequestSchema)
    await consume(c, RATE_LIMIT_POLICIES.articleTranslationQueue, 'user', actorId.toString())
    const data = await service.queueJobs({
      postId: id,
      targetLocales: input.targetLocales,
      provider: input.provider,
      actorId,
    })
    return c.json(articleTranslationJobResponseSchema.parse(data))
  })

  const actionResponse = async (id: bigint, targetLocale: ArticleLocale) => {
    const post = await service.readPost(id)
    if (!post) return fail(404, 'BLOG_NOT_FOUND', 'Post not found')
    return articleTranslationActionResponseSchema.parse({
      translation: await service.readAdminTranslation(post, targetLocale),
    })
  }

  app.put('/api/blog/admin/:id/translations/:locale', async c => {
    const actorId = await admin(c)
    const id = postId(c.req.param('id'), validationError)
    const targetLocale = locale(c.req.param('locale'), validationError)
    const input = await parseJson(c, articleTranslationEditRequestSchema)
    await service.edit({ actorId, postId: id, targetLocale, input })
    return c.json(await actionResponse(id, targetLocale))
  })

  app.post('/api/blog/admin/:id/translations/:locale/review', async c => {
    const actorId = await admin(c)
    const id = postId(c.req.param('id'), validationError)
    const targetLocale = locale(c.req.param('locale'), validationError)
    await service.review({ actorId, postId: id, targetLocale })
    return c.json(await actionResponse(id, targetLocale))
  })

  app.post('/api/blog/admin/:id/translations/:locale/publish', async c => {
    const actorId = await admin(c)
    const id = postId(c.req.param('id'), validationError)
    const targetLocale = locale(c.req.param('locale'), validationError)
    await service.publish({ actorId, postId: id, targetLocale })
    return c.json(await actionResponse(id, targetLocale))
  })

  app.post('/api/blog/admin/:id/translations/:locale/unpublish', async c => {
    const actorId = await admin(c)
    const id = postId(c.req.param('id'), validationError)
    const targetLocale = locale(c.req.param('locale'), validationError)
    await service.unpublish({ actorId, postId: id, targetLocale })
    return c.json(await actionResponse(id, targetLocale))
  })

  app.post('/api/blog/admin/:id/translations/:locale/retranslate', async c => {
    const actorId = await admin(c)
    const id = postId(c.req.param('id'), validationError)
    const targetLocale = locale(c.req.param('locale'), validationError)
    const input = await parseJson(c, articleTranslationJobRequestSchema.pick({ provider: true }))
    await consume(c, RATE_LIMIT_POLICIES.articleTranslationQueue, 'user', actorId.toString())
    const job = await service.queueOne({ postId: id, targetLocale, provider: input.provider, actorId })
    return c.json(
      articleTranslationJobResponseSchema.parse({
        jobs: [{ id: job.id.toString(), locale: targetLocale, status: jobStatus(job.status) }],
      }),
    )
  })

  /**
   * Batch translation state for the Admin article list: the same status the
   * editor shows, for several articles at once, so a group can be managed
   * without opening each one.
   */
  app.get('/api/admin/article-translations/states', async c => {
    await admin(c)
    const query = articleTranslationStatesQuerySchema.safeParse(c.req.query())
    if (!query.success) validationError(query.error)
    const ids = [
      ...new Set(
        (query.data?.ids ?? '')
          .split(',')
          .map(value => value.trim())
          .filter(Boolean),
      ),
    ].slice(0, ARTICLE_TRANSLATION_BATCH_LIMIT)
    const parsedIds = ids.flatMap(value => {
      const parsed = serializedIdSchema.safeParse(value)
      return parsed.success ? [BigInt(parsed.data)] : []
    })
    return c.json(articleTranslationStatesResponseSchema.parse(await service.states(parsedIds)))
  })

  /**
   * Dispatch translation for several articles at once. Every item reports its
   * own outcome — queued, already active, skipped or refused — so a partial
   * result can never read as "all queued". Nothing here approves, publishes or
   * replaces a translation: this only enqueues the same reviewed job the
   * per-article route enqueues.
   */
  app.post('/api/admin/article-translations/jobs', async c => {
    const actorId = await admin(c)
    const input = await parseJson(c, articleTranslationBatchRequestSchema)
    await consume(c, RATE_LIMIT_POLICIES.articleTranslationQueue, 'user', actorId.toString())
    const data = await service.batchJobs({
      articleIds: input.articleIds,
      targetLocales: input.targetLocales,
      provider: input.provider,
      actorId,
    })
    return c.json(articleTranslationBatchResponseSchema.parse(data))
  })

  app.get('/api/admin/article-translations/ai-providers', async c => {
    await admin(c)
    return c.json(articleTranslationAiProvidersResponseSchema.parse(await providerService.readAiProviders()))
  })

  app.post('/api/admin/article-translations/ai-providers', async c => {
    const actorId = await admin(c)
    const input = await parseJson(c, articleTranslationAiProviderSaveSchema)
    return c.json(await providerService.create(input, actorId))
  })

  app.put('/api/admin/article-translations/ai-providers/default', async c => {
    const actorId = await admin(c)
    const input = await parseJson(c, articleTranslationAiDefaultUpdateSchema)
    return c.json(articleTranslationAiProvidersResponseSchema.parse(await providerService.setDefault(input, actorId)))
  })

  app.put('/api/admin/article-translations/ai-providers/:id', async c => {
    const actorId = await admin(c)
    const id = aiProfileId(c.req.param('id'), validationError)
    const input = await parseJson(c, articleTranslationAiProviderUpdateSchema)
    return c.json(await providerService.update(id, input, actorId))
  })
}
