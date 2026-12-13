import { z } from 'zod'
import { json, jsonBody, errorResponses } from './helpers.js'
import { articleTranslationJobRequestSchema, articleTranslationStatesQuerySchema } from '../article-translation.js'
import { serializedIdSchema } from '../common.js'
import { postAdminListQuerySchema, postListQuerySchema } from '../post.js'
import type { OpenApiContext } from './types.js'

export function registerPublishingOpenApi({ registry, components, errorSchema }: OpenApiContext) {
  const errors = (statuses: number[]) => errorResponses(statuses, errorSchema)

  registry.registerPath({
    method: 'get',
    path: '/api/blog',
    tags: ['Blog'],
    operationId: 'blogPublicList',
    security: [{}],
    request: { query: postListQuerySchema.clone() },
    responses: {
      200: json(components.PostPublicListResponse, 'Published public articles'),
      ...errors([400, 401, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/blog/{slug}/metadata',
    tags: ['Blog'],
    operationId: 'blogPublicMetadata',
    security: [{}, { accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ slug: z.string().min(1).max(255) }) },
    responses: {
      200: json(components.PostPublicMetadata, 'Published article metadata without body content'),
      ...errors([401, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/blog/{slug}',
    tags: ['Blog'],
    operationId: 'blogPublicDetail',
    security: [{}, { accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ slug: z.string().min(1).max(255) }) },
    responses: { 200: json(components.PostPublicDetail, 'Published article body'), ...errors([401, 404, 500]) },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/blog/admin',
    tags: ['Blog'],
    operationId: 'blogAdminList',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { query: postAdminListQuerySchema.clone() },
    responses: { 200: json(components.PostAdminListResponse, 'Admin article list'), ...errors([400, 401, 403, 500]) },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/blog/admin/{id}',
    tags: ['Blog'],
    operationId: 'blogAdminDetail',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema }) },
    responses: { 200: json(components.PostAdminDetail, 'Admin article detail'), ...errors([400, 401, 403, 404, 500]) },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/blog',
    tags: ['Blog'],
    operationId: 'blogCreate',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { body: jsonBody(components.PostWriteRequest, 'Admin article') },
    responses: { 200: json(components.PostAdminDetail, 'Created article'), ...errors([400, 401, 403, 500]) },
  })

  registry.registerPath({
    method: 'put',
    path: '/api/blog/{id}',
    tags: ['Blog'],
    operationId: 'blogUpdate',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ id: serializedIdSchema }),
      body: jsonBody(components.PostWriteRequest, 'Admin article'),
    },
    responses: { 200: json(components.PostAdminDetail, 'Updated article'), ...errors([400, 401, 403, 404, 500]) },
  })

  registry.registerPath({
    method: 'delete',
    path: '/api/blog/{id}',
    tags: ['Blog'],
    operationId: 'blogDelete',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema }) },
    responses: { 200: json(components.PostDeleteResponse, 'Deleted article'), ...errors([400, 401, 403, 404, 500]) },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/blog/admin/{id}/publish',
    tags: ['Blog'],
    operationId: 'blogPublish',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema }) },
    responses: { 200: json(components.PostAdminDetail, 'Published article'), ...errors([400, 401, 403, 404, 500]) },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/blog/admin/{id}/archive',
    tags: ['Blog'],
    operationId: 'blogArchive',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema }) },
    responses: { 200: json(components.PostAdminDetail, 'Archived article'), ...errors([400, 401, 403, 404, 500]) },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/blog/admin/bulk-publish',
    tags: ['Blog'],
    operationId: 'blogBulkPublish',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { body: jsonBody(components.PostBulkRequest, 'Article IDs') },
    responses: { 200: json(components.PostBulkResponse, 'Published article count'), ...errors([400, 401, 403, 500]) },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/blog/admin/bulk-delete',
    tags: ['Blog'],
    operationId: 'blogBulkDelete',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { body: jsonBody(components.PostBulkRequest, 'Article IDs') },
    responses: { 200: json(components.PostBulkResponse, 'Deleted article count'), ...errors([400, 401, 403, 500]) },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/blog/admin/{id}/translations',
    tags: ['Blog translations'],
    operationId: 'blogTranslationsAdminGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema }) },
    responses: {
      200: json(components.ArticleTranslationAdminResponse, 'Translation drafts and published snapshots'),
      ...errors([400, 401, 403, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/blog/admin/{id}/translations/jobs',
    tags: ['Blog translations'],
    operationId: 'blogTranslationJobsCreate',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ id: serializedIdSchema }),
      body: jsonBody(components.ArticleTranslationJobRequest, 'Locales and explicit provider selection'),
    },
    responses: {
      200: json(components.ArticleTranslationJobResponse, 'Persistent translation job IDs'),
      ...errors([400, 401, 403, 404, 409, 500]),
    },
  })

  registry.registerPath({
    method: 'put',
    path: '/api/blog/admin/{id}/translations/{locale}',
    tags: ['Blog translations'],
    operationId: 'blogTranslationDraftEdit',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ id: serializedIdSchema, locale: z.enum(['zh-TW', 'zh-CN', 'en']) }),
      body: jsonBody(components.ArticleTranslationEditRequest, 'Manually edited translation draft'),
    },
    responses: {
      200: json(components.ArticleTranslationActionResponse, 'Saved translation draft'),
      ...errors([400, 401, 403, 404, 500]),
    },
  })

  for (const [action, operationId, description] of [
    ['review', 'blogTranslationDraftReview', 'Review the current translation draft'],
    ['publish', 'blogTranslationPublish', 'Publish a reviewed translation snapshot'],
    ['unpublish', 'blogTranslationUnpublish', 'Unpublish a translation snapshot'],
  ] as const)
    registry.registerPath({
      method: 'post',
      path: `/api/blog/admin/{id}/translations/{locale}/${action}`,
      tags: ['Blog translations'],
      operationId,
      security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
      request: { params: z.object({ id: serializedIdSchema, locale: z.enum(['zh-TW', 'zh-CN', 'en']) }) },
      responses: {
        200: json(components.ArticleTranslationActionResponse, description),
        ...errors([400, 401, 403, 404, 409, 500]),
      },
    })

  registry.registerPath({
    method: 'post',
    path: '/api/blog/admin/{id}/translations/{locale}/retranslate',
    tags: ['Blog translations'],
    operationId: 'blogTranslationRetranslate',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ id: serializedIdSchema, locale: z.enum(['zh-TW', 'zh-CN', 'en']) }),
      body: jsonBody(
        articleTranslationJobRequestSchema.pick({ provider: true }).clone(),
        'Explicit provider selection',
      ),
    },
    responses: {
      200: json(components.ArticleTranslationJobResponse, 'Persistent translation job ID'),
      ...errors([400, 401, 403, 404, 409, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/admin/article-translations/states',
    tags: ['Blog translations'],
    operationId: 'articleTranslationStatesGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { query: articleTranslationStatesQuerySchema.clone() },
    responses: {
      200: json(components.ArticleTranslationStatesResponse, 'Translation state for the requested admin articles'),
      ...errors([400, 401, 403, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/admin/article-translations/jobs',
    tags: ['Blog translations'],
    operationId: 'articleTranslationBatchJobsPost',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { body: jsonBody(components.ArticleTranslationBatchRequest, 'Queue translation for several articles') },
    responses: {
      200: json(components.ArticleTranslationBatchResponse, 'Per article and locale outcome'),
      ...errors([400, 401, 403, 429, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/admin/article-translations/ai-providers',
    tags: ['Blog translations'],
    operationId: 'articleTranslationAiProvidersGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    responses: {
      200: json(
        components.ArticleTranslationAiProvidersResponse,
        'Configured OpenAI-compatible translation providers without API keys',
      ),
      ...errors([401, 403, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/admin/article-translations/ai-providers',
    tags: ['Blog translations'],
    operationId: 'articleTranslationAiProviderCreate',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      body: jsonBody(
        components.ArticleTranslationAiProviderSave,
        'OpenAI-compatible Chat Completions provider profile',
      ),
    },
    responses: {
      200: json(components.ArticleTranslationAiProvider, 'Created provider profile without API key'),
      ...errors([400, 401, 403, 409, 500]),
    },
  })

  registry.registerPath({
    method: 'put',
    path: '/api/admin/article-translations/ai-providers/{id}',
    tags: ['Blog translations'],
    operationId: 'articleTranslationAiProviderUpdate',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ id: serializedIdSchema }),
      body: jsonBody(components.ArticleTranslationAiProviderUpdate, 'Update provider profile at the expected revision'),
    },
    responses: {
      200: json(components.ArticleTranslationAiProvider, 'Updated provider profile without API key'),
      ...errors([400, 401, 403, 404, 409, 500]),
    },
  })

  registry.registerPath({
    method: 'put',
    path: '/api/admin/article-translations/ai-providers/default',
    tags: ['Blog translations'],
    operationId: 'articleTranslationAiProviderDefaultUpdate',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      body: jsonBody(
        components.ArticleTranslationAiDefaultUpdate,
        'Set or clear the default provider used by new translation jobs',
      ),
    },
    responses: {
      200: json(components.ArticleTranslationAiProvidersResponse, 'Selected default provider'),
      ...errors([400, 401, 403, 404, 409, 500]),
    },
  })
}
