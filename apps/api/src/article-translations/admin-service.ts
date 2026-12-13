import { and, desc, eq, inArray } from 'drizzle-orm'
import { articleLocaleSchema, type ArticleLocale, type ErrorCode } from '@diary/contracts'
import { articleTranslationJobs, articleTranslationRuntime, postTranslations, posts, type Database } from '@diary/db'
import { assertAdminInTx } from '../infra/auth-guards.js'
import {
  lockResearchMutation,
  researchPublicationIssue,
  type ResearchTransaction,
} from '../research-studio/publication.js'
import type { ResearchLatestCompletedSession } from '../research-studio/types.js'
import { resolveTranslationProvider } from './admission.js'
import { assertMarkdownTranslationPreservesSource } from './markdown.js'
import { currentPublishedTranslation } from './reader.js'
import { enqueueArticleTranslationJob } from './store.js'
import { TranslationProviderError } from './types.js'

type PostFail = (
  status: number,
  code: ErrorCode,
  message: string,
  details?: { field?: string; message?: string }[] | null,
) => never

export const ARTICLE_TRANSLATION_LOCALES = ['zh-TW', 'zh-CN', 'en'] as const

export function instant(value: Date | null): string | null {
  return value?.toISOString() ?? null
}

export function publicTranslationIsCurrent(
  post: typeof posts.$inferSelect,
  translation: typeof postTranslations.$inferSelect | undefined,
): boolean {
  return currentPublishedTranslation(post, translation)
}

export function jobStatus(value: (typeof articleTranslationJobs.$inferSelect)['status']) {
  return value.toUpperCase() as 'QUEUED' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'STALE' | 'CANCELLED'
}

export function adminTranslationStatus(
  post: typeof posts.$inferSelect,
  translation: typeof postTranslations.$inferSelect | undefined,
  latestJob: typeof articleTranslationJobs.$inferSelect | undefined,
) {
  if (translation?.status === 'unpublished') return 'UNPUBLISHED' as const
  if (latestJob?.status === 'queued') return 'QUEUED' as const
  if (latestJob?.status === 'running') return 'TRANSLATING' as const
  const draftIsCurrent = Boolean(
    translation &&
    translation.draftVersion > 0 &&
    translation.draftSourceRevision === post.sourceRevision &&
    translation.draftSourceHash === post.sourceHash,
  )
  if (draftIsCurrent && translation) {
    if (translation.reviewedDraftVersion !== translation.draftVersion) return 'NEEDS_REVIEW' as const
    if (publicTranslationIsCurrent(post, translation)) return 'PUBLISHED' as const
    return 'READY' as const
  }
  if (
    latestJob?.status === 'failed' &&
    latestJob.sourceRevision === post.sourceRevision &&
    latestJob.sourceHash === post.sourceHash
  )
    return 'FAILED' as const
  if (!translation) return 'MISSING' as const
  if (translation.status === 'stale') return 'STALE' as const
  if (publicTranslationIsCurrent(post, translation)) return 'PUBLISHED' as const
  if (
    translation.publishedVersion > 0 &&
    (translation.publishedSourceRevision !== post.sourceRevision || translation.publishedSourceHash !== post.sourceHash)
  )
    return 'STALE' as const
  return 'MISSING' as const
}

export function adminTranslationRow(
  post: typeof posts.$inferSelect,
  targetLocale: ArticleLocale,
  translation: typeof postTranslations.$inferSelect | undefined,
  latestJob: typeof articleTranslationJobs.$inferSelect | undefined,
) {
  const current = publicTranslationIsCurrent(post, translation)
  return {
    locale: targetLocale,
    status: adminTranslationStatus(post, translation, latestJob),
    draftTitle: translation?.draftTitle ?? null,
    draftExcerpt: translation?.draftExcerpt ?? null,
    draftContent: translation?.draftContent ?? null,
    draftSourceRevision: translation?.draftSourceRevision ?? null,
    draftSourceHash: translation?.draftSourceHash ?? null,
    draftProvider: translation?.draftProvider ?? null,
    draftModel: translation?.draftModel ?? null,
    draftPromptVersion: translation?.draftPromptVersion ?? null,
    publishedTitle: translation?.publishedTitle ?? null,
    publishedExcerpt: translation?.publishedExcerpt ?? null,
    publishedContent: translation?.publishedContent ?? null,
    publishedVersion: translation?.publishedVersion || null,
    publishedSourceRevision: translation?.publishedSourceRevision ?? null,
    publishedSourceHash: translation?.publishedSourceHash ?? null,
    reviewedBy: translation?.reviewedBy?.toString() ?? null,
    reviewedAt: instant(translation?.reviewedAt ?? null),
    publishedAt: instant(translation?.publishedAt ?? null),
    draftIsCurrent: Boolean(
      translation &&
      translation.draftVersion > 0 &&
      translation.draftSourceRevision === post.sourceRevision &&
      translation.draftSourceHash === post.sourceHash,
    ),
    isCurrent: current,
    latestJob: latestJob
      ? {
          id: latestJob.id.toString(),
          provider: latestJob.provider as 'edge' | 'ai',
          providerProfileName: latestJob.providerProfileName,
          status: jobStatus(latestJob.status),
          progress: latestJob.progress,
          error: latestJob.error,
          retryCount: latestJob.retryCount,
        }
      : null,
  }
}

export type QueueRefusal = {
  outcome: 'SKIPPED_SOURCE_LOCALE' | 'NOT_FOUND' | 'PRIVACY_RESTRICTED' | 'PROVIDER_DISABLED'
  message: string
}

export type ArticleTranslationAdminDependencies = {
  db: Database
  now: () => Date
  fail: PostFail
  latestCompletedSession?: ResearchLatestCompletedSession
}

/** Transactional and read-side article-translation administration. */
export function createArticleTranslationAdminService(dependencies: ArticleTranslationAdminDependencies) {
  const { db, now, fail } = dependencies

  const readPost = async (id: bigint) => {
    const [post] = await db.select().from(posts).where(eq(posts.id, id)).limit(1)
    return post
  }

  const readTranslation = async (postIdValue: bigint, targetLocale: ArticleLocale) => {
    const [translation] = await db
      .select()
      .from(postTranslations)
      .where(and(eq(postTranslations.postId, postIdValue), eq(postTranslations.locale, targetLocale)))
      .limit(1)
    return translation
  }

  const validateDraft = (
    post: typeof posts.$inferSelect,
    draft: { title: string; excerpt: string | null; content: string },
  ) => {
    try {
      assertMarkdownTranslationPreservesSource(post.title, draft.title)
      assertMarkdownTranslationPreservesSource(post.content, draft.content)
      if (post.excerpt === null && draft.excerpt !== null)
        throw new TranslationProviderError('TRANSLATION_OUTPUT_INVALID')
      if (post.excerpt !== null && draft.excerpt !== null)
        assertMarkdownTranslationPreservesSource(post.excerpt, draft.excerpt)
    } catch (error) {
      if (error instanceof TranslationProviderError && error.code === 'TRANSLATION_OUTPUT_INVALID') {
        return fail(
          400,
          'SYS_VALIDATION_ERROR',
          'Translation must preserve the source Markdown structure and immutable values',
        )
      }
      throw error
    }
  }

  const lockActor = async (tx: ResearchTransaction, actorId: bigint) => {
    await lockResearchMutation(tx)
    await assertAdminInTx(tx, actorId)
  }

  const readAdminTranslation = async (post: typeof posts.$inferSelect, targetLocale: ArticleLocale) => {
    const translation = await readTranslation(post.id, targetLocale)
    const [latestJob] = await db
      .select()
      .from(articleTranslationJobs)
      .where(and(eq(articleTranslationJobs.postId, post.id), eq(articleTranslationJobs.targetLocale, targetLocale)))
      .orderBy(desc(articleTranslationJobs.createdAt), desc(articleTranslationJobs.id))
      .limit(1)
    return adminTranslationRow(post, targetLocale, translation, latestJob)
  }

  /**
   * The queue policy, resolved without throwing: the single-article route maps a
   * refusal to the HTTP failure it has always returned, and the batch route maps
   * the same refusal to that item's own outcome.
   */
  const resolveQueue = async (options: {
    postId: bigint
    targetLocale: ArticleLocale
    provider: 'edge' | 'ai'
    actorId: bigint | null
  }): Promise<{ job: Awaited<ReturnType<typeof enqueueArticleTranslationJob>> } | QueueRefusal> => {
    const post = await readPost(options.postId)
    if (!post) return { outcome: 'NOT_FOUND', message: 'Post not found' }
    if (post.sourceLocale === options.targetLocale)
      return { outcome: 'SKIPPED_SOURCE_LOCALE', message: 'The source locale cannot be a translation target' }
    if (options.provider === 'edge' && post.access !== 'PUBLIC')
      return { outcome: 'PRIVACY_RESTRICTED', message: 'Microsoft Edge Translate can only process PUBLIC articles' }
    const decision = await resolveTranslationProvider({
      db,
      now,
      provider: options.provider,
      postAccess: post.access,
    })
    if (!decision.ok)
      return {
        outcome: decision.reason === 'privacy_restricted' ? 'PRIVACY_RESTRICTED' : 'PROVIDER_DISABLED',
        message: decision.message,
      }
    try {
      return {
        job: await enqueueArticleTranslationJob(db, {
          postId: options.postId,
          targetLocale: options.targetLocale,
          provider: options.provider,
          requestedBy: options.actorId,
          aiProfileId: decision.aiProfile?.id ?? null,
          aiProfileName: decision.aiProfile?.name ?? null,
          configRevision: decision.aiProfile?.revision ?? null,
          now: now(),
        }),
      }
    } catch (error) {
      if (error instanceof Error && error.message === 'BLOG_NOT_FOUND')
        return { outcome: 'NOT_FOUND', message: 'Post not found' }
      if (error instanceof Error && error.message === 'ARTICLE_TRANSLATION_TARGET_IS_SOURCE')
        return { outcome: 'SKIPPED_SOURCE_LOCALE', message: 'The source locale cannot be a translation target' }
      if (error instanceof Error && error.message === 'ARTICLE_TRANSLATION_PROVIDER_DISABLED')
        return { outcome: 'PROVIDER_DISABLED', message: 'Select an enabled AI provider before translating' }
      throw error
    }
  }

  const refusalStatus = {
    NOT_FOUND: [404, 'BLOG_NOT_FOUND'],
    SKIPPED_SOURCE_LOCALE: [400, 'SYS_VALIDATION_ERROR'],
    PRIVACY_RESTRICTED: [409, 'ARTICLE_TRANSLATION_PRIVACY_RESTRICTED'],
    PROVIDER_DISABLED: [409, 'ARTICLE_TRANSLATION_PROVIDER_DISABLED'],
  } as const

  const queueOne = async (options: {
    postId: bigint
    targetLocale: ArticleLocale
    provider: 'edge' | 'ai'
    actorId: bigint | null
  }) => {
    const resolved = await resolveQueue(options)
    if ('job' in resolved) return resolved.job
    const [status, code] = refusalStatus[resolved.outcome]
    return fail(status, code, resolved.message)
  }

  const overview = async (id: bigint) => {
    const post = await readPost(id)
    if (!post) return undefined
    const [translations, jobs, runtime] = await Promise.all([
      db.select().from(postTranslations).where(eq(postTranslations.postId, id)),
      db
        .select()
        .from(articleTranslationJobs)
        .where(eq(articleTranslationJobs.postId, id))
        .orderBy(desc(articleTranslationJobs.createdAt), desc(articleTranslationJobs.id)),
      db.select().from(articleTranslationRuntime).where(eq(articleTranslationRuntime.singleton, 'default')).limit(1),
    ])
    const rows = ARTICLE_TRANSLATION_LOCALES.filter(item => item !== post.sourceLocale).map(targetLocale => {
      const translation = translations.find(item => item.locale === targetLocale)
      const latestJob = jobs.find(item => item.targetLocale === targetLocale)
      return adminTranslationRow(post, targetLocale, translation, latestJob)
    })
    return {
      articleId: id.toString(),
      sourceLocale: post.sourceLocale,
      sourceRevision: post.sourceRevision,
      sourceHash: post.sourceHash,
      edgeEnabled: !runtime[0]?.edgeDisabledUntil || runtime[0].edgeDisabledUntil <= now(),
      edgeDisabledUntil: runtime[0]?.edgeDisabledUntil?.toISOString() ?? null,
      warning: 'Article text will be sent to a third-party translation service.',
      translations: rows,
    }
  }

  const queueJobs = async (options: {
    postId: bigint
    targetLocales: readonly ArticleLocale[]
    provider: 'edge' | 'ai'
    actorId: bigint | null
  }) => {
    const post = await readPost(options.postId)
    if (!post) fail(404, 'BLOG_NOT_FOUND', 'Post not found')
    const jobs = []
    for (const targetLocale of options.targetLocales) {
      const job = await queueOne({
        postId: options.postId,
        targetLocale,
        provider: options.provider,
        actorId: options.actorId,
      })
      jobs.push({ id: job.id.toString(), locale: targetLocale, status: jobStatus(job.status) })
    }
    return { jobs }
  }

  const edit = async (options: {
    actorId: bigint
    postId: bigint
    targetLocale: ArticleLocale
    input: { title: string; excerpt: string | null; content: string }
  }) => {
    await db.transaction(async tx => {
      await lockActor(tx, options.actorId)
      const [post] = await tx.select().from(posts).where(eq(posts.id, options.postId)).for('update')
      if (!post) return fail(404, 'BLOG_NOT_FOUND', 'Post not found')
      if (options.targetLocale === post.sourceLocale)
        return fail(400, 'SYS_VALIDATION_ERROR', 'The original article cannot be edited as a translation')
      validateDraft(post, options.input)
      const [existing] = await tx
        .select()
        .from(postTranslations)
        .where(and(eq(postTranslations.postId, options.postId), eq(postTranslations.locale, options.targetLocale)))
        .for('update')
      const timestamp = now()
      const keepUnpublished = existing?.status === 'unpublished'
      const values = {
        draftTitle: options.input.title,
        draftExcerpt: options.input.excerpt,
        draftContent: options.input.content,
        draftVersion: (existing?.draftVersion ?? 0) + 1,
        draftSourceRevision: post.sourceRevision,
        draftSourceHash: post.sourceHash,
        draftProvider: 'manual' as const,
        draftModel: null,
        draftPromptVersion: null,
        reviewedBy: null,
        reviewedAt: null,
        reviewedDraftVersion: null,
        status: keepUnpublished ? ('unpublished' as const) : ('pending_review' as const),
        updatedAt: timestamp,
      }
      if (existing) {
        await tx.update(postTranslations).set(values).where(eq(postTranslations.id, existing.id))
      } else {
        await tx
          .insert(postTranslations)
          .values({ postId: options.postId, locale: options.targetLocale, ...values, createdAt: timestamp })
      }
    })
  }

  const markStaleAndFail = async (
    tx: ResearchTransaction,
    translation: typeof postTranslations.$inferSelect,
    message: string,
  ) => {
    await tx
      .update(postTranslations)
      .set({ status: 'stale', updatedAt: now() })
      .where(eq(postTranslations.id, translation.id))
    return fail(409, 'ARTICLE_TRANSLATION_SOURCE_STALE', message)
  }

  const review = async (options: { actorId: bigint; postId: bigint; targetLocale: ArticleLocale }) => {
    await db.transaction(async tx => {
      await lockActor(tx, options.actorId)
      const [post] = await tx.select().from(posts).where(eq(posts.id, options.postId)).for('update')
      if (!post) return fail(404, 'BLOG_NOT_FOUND', 'Post not found')
      const [translation] = await tx
        .select()
        .from(postTranslations)
        .where(and(eq(postTranslations.postId, options.postId), eq(postTranslations.locale, options.targetLocale)))
        .for('update')
      if (!translation || translation.draftVersion === 0 || !translation.draftTitle || !translation.draftContent)
        return fail(404, 'ARTICLE_TRANSLATION_NOT_FOUND', 'Translation draft not found')
      if (translation.draftSourceRevision !== post.sourceRevision || translation.draftSourceHash !== post.sourceHash) {
        return markStaleAndFail(
          tx,
          translation,
          'The original article changed. Create a new translation draft before reviewing.',
        )
      }
      validateDraft(post, {
        title: translation.draftTitle,
        excerpt: translation.draftExcerpt,
        content: translation.draftContent,
      })
      await tx
        .update(postTranslations)
        .set({
          status: translation.status === 'unpublished' ? 'unpublished' : 'draft',
          reviewedBy: options.actorId,
          reviewedAt: now(),
          reviewedDraftVersion: translation.draftVersion,
          updatedAt: now(),
        })
        .where(eq(postTranslations.id, translation.id))
    })
  }

  const publish = async (options: { actorId: bigint; postId: bigint; targetLocale: ArticleLocale }) => {
    await db.transaction(async tx => {
      await lockActor(tx, options.actorId)
      const [post] = await tx.select().from(posts).where(eq(posts.id, options.postId)).for('update')
      if (!post) return fail(404, 'BLOG_NOT_FOUND', 'Post not found')
      if (post.status !== 'PUBLISHED' || !post.publishedAt)
        return fail(
          409,
          'ARTICLE_TRANSLATION_NOT_PUBLISHED',
          'Publish the original article before publishing its translation',
        )
      const [translation] = await tx
        .select()
        .from(postTranslations)
        .where(and(eq(postTranslations.postId, options.postId), eq(postTranslations.locale, options.targetLocale)))
        .for('update')
      if (!translation || translation.draftVersion === 0 || !translation.draftTitle || !translation.draftContent)
        return fail(404, 'ARTICLE_TRANSLATION_NOT_FOUND', 'Translation draft not found')
      if (translation.draftSourceRevision !== post.sourceRevision || translation.draftSourceHash !== post.sourceHash) {
        return markStaleAndFail(
          tx,
          translation,
          'The original article changed. Create a new translation draft before publishing.',
        )
      }
      validateDraft(post, {
        title: translation.draftTitle,
        excerpt: translation.draftExcerpt,
        content: translation.draftContent,
      })
      if (translation.reviewedDraftVersion !== translation.draftVersion || !translation.reviewedAt)
        return fail(
          409,
          'ARTICLE_TRANSLATION_REVIEW_REQUIRED',
          'Review and approve this translation draft before publishing',
        )
      const issue = await researchPublicationIssue({
        db: tx,
        postId: options.postId,
        now: now(),
        latestCompletedSession: dependencies.latestCompletedSession,
      })
      if (issue) return fail(409, issue.code, issue.message)
      const timestamp = now()
      await tx
        .update(postTranslations)
        .set({
          status: 'published',
          publishedTitle: translation.draftTitle,
          publishedExcerpt: translation.draftExcerpt,
          publishedContent: translation.draftContent,
          publishedVersion: translation.publishedVersion + 1,
          publishedSourceRevision: post.sourceRevision,
          publishedSourceHash: post.sourceHash,
          publishedProvider: translation.draftProvider,
          publishedModel: translation.draftModel,
          publishedPromptVersion: translation.draftPromptVersion,
          publishedAt: timestamp,
          updatedAt: timestamp,
        })
        .where(eq(postTranslations.id, translation.id))
    })
  }

  const unpublish = async (options: { actorId: bigint; postId: bigint; targetLocale: ArticleLocale }) => {
    await db.transaction(async tx => {
      await lockActor(tx, options.actorId)
      const [translation] = await tx
        .select()
        .from(postTranslations)
        .where(and(eq(postTranslations.postId, options.postId), eq(postTranslations.locale, options.targetLocale)))
        .for('update')
      if (!translation || translation.publishedVersion === 0)
        return fail(404, 'ARTICLE_TRANSLATION_NOT_FOUND', 'Published translation not found')
      await tx
        .update(postTranslations)
        .set({ status: 'unpublished', updatedAt: now() })
        .where(eq(postTranslations.id, translation.id))
    })
  }

  const states = async (ids: readonly bigint[]) => {
    if (!ids.length) return { articles: [] }
    const [rows, translations, jobs] = await Promise.all([
      db.select().from(posts).where(inArray(posts.id, ids)),
      db.select().from(postTranslations).where(inArray(postTranslations.postId, ids)),
      db
        .select()
        .from(articleTranslationJobs)
        .where(inArray(articleTranslationJobs.postId, ids))
        .orderBy(desc(articleTranslationJobs.createdAt), desc(articleTranslationJobs.id)),
    ])
    const articles = ids.flatMap(id => {
      const post = rows.find(row => row.id === id)
      if (!post) return []
      return [
        {
          articleId: post.id.toString(),
          title: post.title,
          access: post.access,
          sourceLocale: post.sourceLocale,
          locales: ARTICLE_TRANSLATION_LOCALES.filter(item => item !== post.sourceLocale).map(targetLocale => ({
            locale: targetLocale,
            status: adminTranslationStatus(
              post,
              translations.find(item => item.postId === id && item.locale === targetLocale),
              jobs.find(item => item.postId === id && item.targetLocale === targetLocale),
            ),
          })),
        },
      ]
    })
    return { articles }
  }

  const batchJobs = async (options: {
    articleIds: readonly string[]
    targetLocales: readonly ArticleLocale[]
    provider: 'edge' | 'ai'
    actorId: bigint
  }) => {
    const results = []
    for (const articleId of options.articleIds) {
      for (const targetLocale of options.targetLocales) {
        const resolved = await resolveQueue({
          postId: BigInt(articleId),
          targetLocale,
          provider: options.provider,
          actorId: options.actorId,
        })
        if ('job' in resolved) {
          results.push({
            articleId,
            locale: targetLocale,
            outcome: resolved.job.deduplicated ? 'ALREADY_ACTIVE' : 'QUEUED',
            jobId: resolved.job.id.toString(),
            status: jobStatus(resolved.job.status),
            message: null,
          })
        } else {
          results.push({
            articleId,
            locale: targetLocale,
            outcome: resolved.outcome,
            jobId: null,
            status: null,
            message: resolved.message,
          })
        }
      }
    }
    return { results }
  }

  return {
    readPost,
    readTranslation,
    readAdminTranslation,
    queueOne,
    queueJobs,
    overview,
    edit,
    review,
    publish,
    unpublish,
    states,
    batchJobs,
  }
}

export { articleLocaleSchema }
