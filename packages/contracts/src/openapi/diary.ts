import { z } from 'zod'
import { json, jsonBody, errorResponses } from './helpers.js'
import {
  achievementListSchema,
  achievementResponseSchema,
  deleteAchievementResponseSchema,
  writeAchievementSchema,
} from '../achievements.js'
import { activityTimelineQuerySchema } from '../activity-timeline.js'
import {
  alertCreateRequestWireOpenApiSchema,
  alertListResponseSchema,
  alertResponseSchema,
  alertSnoozeRequestSchema,
} from '../alerts.js'
import { serializedIdSchema } from '../common.js'
import { diaryActivityQuerySchema } from '../diary-activity.js'
import { diaryListQuerySchema } from '../diary-list.js'
import { diarySavedViewCreateRequestSchema, diarySavedViewUpdateRequestSchema } from '../diary-saved-view.js'
import { diaryByDateQuerySchema } from '../diary.js'
import {
  exportDisciplineQuerySchema,
  exportDisciplineResponseSchema,
  importDisciplineRequestSchema,
  importDisciplineResponseSchema,
} from '../discipline-share.js'
import {
  disciplineListSchema,
  disciplineResponseSchema,
  randomDisciplineSchema,
  reorderDisciplinesSchema,
  writeDisciplineSchema,
} from '../discipline.js'
import { diaryExportQuerySchema } from '../export-import.js'
import { deleteGoalResponseSchema, goalListSchema, goalResponseSchema, writeGoalSchema } from '../goals.js'
import {
  completeThesisReviewRequestSchema,
  investmentThesisMutationResponseSchema,
  investmentThesisResponseSchema,
  saveInvestmentThesisRequestSchema,
  thesisReviewListParamsSchema,
  thesisReviewResponseSchema,
  thesisScheduleInputSchema,
} from '../investment-thesis.js'
import { reviewGroupsResponseSchema, reviewQueueQuerySchema } from '../review-queue.js'
import {
  diaryReviewScheduleInputSchema,
  diaryReviewWorkflowInputSchema,
  diaryReviewWorkflowResponseSchema,
} from '../review.js'
import {
  tradePlanExecutionBaselineCreateSchema,
  tradePlanExecutionBaselineHistoryQuerySchema,
  tradePlanExecutionCandidatesQuerySchema,
  tradePlanExecutionUpdateSchema,
} from '../trade-plan-execution.js'
import { tradePlanListQuerySchema } from '../trade-plan.js'
import { stockSymbolSchema } from '../watchlist.js'
import type { OpenApiContext } from './types.js'

export function registerDiaryOpenApi({ registry, components, errorSchema }: OpenApiContext) {
  const errors = (statuses: number[]) => errorResponses(statuses, errorSchema)

  registry.registerPath({
    method: 'post',
    path: '/api/diaries',
    tags: ['Diaries'],
    operationId: 'diariesCreate',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { body: { required: true, content: { 'application/json': { schema: components.CreateDiaryRequest } } } },
    responses: {
      201: json(components.DiaryResponse, 'Diary created or appended'),
      ...errors([400, 401, 403, 409, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/diaries/by-date',
    tags: ['Diaries'],
    operationId: 'diariesByDate',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { query: diaryByDateQuerySchema },
    responses: { 200: json(components.DiaryByDateResponse, 'Diary for the date, or null'), ...errors([400, 401, 500]) },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/diaries/{id}',
    tags: ['Diaries'],
    operationId: 'diariesGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema }) },
    responses: { 200: json(components.DiaryResponse, 'Diary detail'), ...errors([400, 401, 404, 500]) },
  })

  registry.registerPath({
    method: 'put',
    path: '/api/diaries/{id}',
    tags: ['Diaries'],
    operationId: 'diariesUpdate',
    description:
      'Compatibility operation. expectedRevision is optional; when omitted this preserves legacy last-writer replacement semantics. New clients should use the versioned operation.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ id: serializedIdSchema }),
      body: { required: true, content: { 'application/json': { schema: components.UpdateDiaryRequest } } },
    },
    responses: {
      200: json(
        components.DiaryResponse,
        'Diary updated. Revision is optional for compatibility; when present it is checked.',
      ),
      ...errors([400, 401, 403, 404, 409, 500]),
    },
  })

  registry.registerPath({
    method: 'put',
    path: '/api/v2/diaries/{id}',
    tags: ['Diaries'],
    operationId: 'diariesUpdateV2',
    description:
      'Versioned full replacement. expectedRevision is required; stale revisions are rejected without mutation.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ id: serializedIdSchema }),
      body: { required: true, content: { 'application/json': { schema: components.UpdateDiaryV2Request } } },
    },
    responses: {
      200: json(components.DiaryResponse, 'Diary updated with optimistic concurrency'),
      ...errors([400, 401, 403, 404, 409, 500]),
    },
  })

  registry.registerPath({
    method: 'delete',
    path: '/api/diaries/{id}',
    tags: ['Diaries'],
    operationId: 'diariesDelete',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema }) },
    responses: { 200: json(components.DeleteDiaryResponse, 'Diary deleted'), ...errors([400, 401, 403, 404, 500]) },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/diaries',
    tags: ['Diaries'],
    operationId: 'diariesList',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { query: diaryListQuerySchema.clone() },
    responses: {
      200: json(components.DiaryListResponse, 'Owner-scoped filtered diary page'),
      ...errors([400, 401, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/diaries/export',
    tags: ['Diaries'],
    operationId: 'diariesExportGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { query: diaryExportQuerySchema.clone() },
    responses: {
      200: {
        description: 'Owner diary export in JSON or Markdown format',
        content: {
          'application/json': { schema: z.unknown() },
          'text/markdown': { schema: z.string() },
        },
      },
      ...errors([400, 401, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/diaries/summary',
    tags: ['Diaries'],
    operationId: 'diariesSummaryList',
    description:
      'Bounded discovery feed: server-generated excerpt, display-bounded tags and symbols, plus transaction/alert counts. Full content, graphs and private Review text never appear.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { query: diaryListQuerySchema.clone(), headers: components.DiarySearchSnippetHeaders },
    responses: {
      200: json(components.DiarySummaryListResponse, 'Owner-scoped bounded diary summary page'),
      ...errors([400, 401, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/diaries/saved-views',
    tags: ['Diaries'],
    operationId: 'diarySavedViewsList',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    responses: { 200: json(components.DiarySavedViewListResponse, 'Owner saved diary views'), ...errors([401, 500]) },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/diaries/saved-views',
    tags: ['Diaries'],
    operationId: 'diarySavedViewCreate',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { body: jsonBody(diarySavedViewCreateRequestSchema.clone(), 'Create a named diary view') },
    responses: {
      201: json(components.DiarySavedView, 'Created owner saved diary view'),
      ...errors([400, 401, 409, 500]),
    },
  })

  registry.registerPath({
    method: 'patch',
    path: '/api/diaries/saved-views/{id}',
    tags: ['Diaries'],
    operationId: 'diarySavedViewUpdate',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ id: serializedIdSchema }),
      body: jsonBody(diarySavedViewUpdateRequestSchema.clone(), 'Rename or update a saved diary view'),
    },
    responses: {
      200: json(components.DiarySavedView, 'Updated owner saved diary view'),
      ...errors([400, 401, 404, 409, 500]),
    },
  })

  registry.registerPath({
    method: 'delete',
    path: '/api/diaries/saved-views/{id}',
    tags: ['Diaries'],
    operationId: 'diarySavedViewDelete',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema }) },
    responses: {
      200: json(components.DiarySavedViewDeleteResponse, 'Deleted owner saved diary view'),
      ...errors([400, 401, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/diaries/recent-tags',
    tags: ['Diaries'],
    operationId: 'diariesRecentTagsGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    responses: {
      200: json(components.RecentDiaryTagsResponse, 'Tags most recently used by the signed-in account'),
      ...errors([401, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/diaries/activity',
    tags: ['Diaries'],
    operationId: 'diariesActivityGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { query: diaryActivityQuerySchema.clone() },
    responses: {
      200: json(components.DiaryActivityResponse, 'Civil-date activity for an inclusive range of at most 371 days'),
      ...errors([400, 401, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/timeline',
    tags: ['Diaries'],
    operationId: 'activityTimelineGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { query: activityTimelineQuerySchema.clone() },
    responses: {
      200: json(
        components.ActivityTimelineResponse,
        'Merged diary, trade and review events newest first; private reflection text is excluded by construction',
      ),
      ...errors([400, 401, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/holidays',
    tags: ['Calendar'],
    operationId: 'holidaysGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      query: z
        .object({ year: z.coerce.number().int().min(1900).max(2100), countryCode: z.string().regex(/^[A-Za-z]{2}$/) })
        .strict(),
    },
    responses: {
      200: json(components.HolidayResponse, 'Public holidays in the requested country/year'),
      ...errors([400, 401, 502, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/diaries/{id}/review',
    tags: ['Reviews'],
    operationId: 'diaryReviewGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema }) },
    responses: {
      200: json(components.DiaryReviewResponse, 'Owner review with original reasoning'),
      ...errors([400, 401, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'patch',
    path: '/api/diaries/{id}/review',
    tags: ['Reviews'],
    operationId: 'diaryReviewSave',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ id: serializedIdSchema }),
      body: { required: true, content: { 'application/json': { schema: components.StructuredReviewInput } } },
    },
    responses: {
      200: json(components.DiaryReviewResponse, 'Structured review saved using server time'),
      ...errors([400, 401, 403, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/trade-plans',
    tags: ['Trade Plans'],
    operationId: 'tradePlansList',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { query: tradePlanListQuerySchema.clone() },
    responses: { 200: json(components.TradePlanListResponse, 'Owner trade plans'), ...errors([400, 401, 500]) },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/trade-plans',
    tags: ['Trade Plans'],
    operationId: 'tradePlanCreate',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { body: { required: true, content: { 'application/json': { schema: components.TradePlanInput } } } },
    responses: { 200: json(components.TradePlanResponse, 'Trade plan created'), ...errors([400, 401, 403, 404, 500]) },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/trade-plans/{id}',
    tags: ['Trade Plans'],
    operationId: 'tradePlanGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema }) },
    responses: { 200: json(components.TradePlanResponse, 'Owner trade plan'), ...errors([400, 401, 404, 500]) },
  })

  registry.registerPath({
    method: 'put',
    path: '/api/trade-plans/{id}',
    tags: ['Trade Plans'],
    operationId: 'tradePlanUpdate',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ id: serializedIdSchema }),
      body: { required: true, content: { 'application/json': { schema: components.TradePlanUpdate } } },
    },
    responses: { 200: json(components.TradePlanResponse, 'Trade plan updated'), ...errors([400, 401, 403, 404, 500]) },
  })

  registry.registerPath({
    method: 'delete',
    path: '/api/trade-plans/{id}',
    tags: ['Trade Plans'],
    operationId: 'tradePlanDelete',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema }) },
    responses: {
      200: json(components.DeleteTradePlanResponse, 'Trade plan deleted'),
      ...errors([400, 401, 403, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/trade-plans/{id}/execution',
    tags: ['Trade Plans'],
    operationId: 'tradePlanExecutionGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema }) },
    responses: {
      200: json(components.TradePlanExecutionComparison, 'Owner plan execution comparison'),
      ...errors([400, 401, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/trade-plans/{id}/execution-baseline',
    tags: ['Trade Plans'],
    operationId: 'tradePlanExecutionBaselineCreate',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ id: serializedIdSchema }),
      body: {
        required: true,
        content: { 'application/json': { schema: tradePlanExecutionBaselineCreateSchema.clone() } },
      },
    },
    responses: {
      200: json(components.TradePlanExecutionComparison, 'Confirmed owner plan execution baseline'),
      ...errors([400, 401, 403, 404, 409, 500]),
    },
  })

  registry.registerPath({
    method: 'put',
    path: '/api/trade-plans/{id}/execution',
    tags: ['Trade Plans'],
    operationId: 'tradePlanExecutionUpdate',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ id: serializedIdSchema }),
      body: { required: true, content: { 'application/json': { schema: tradePlanExecutionUpdateSchema.clone() } } },
    },
    responses: {
      200: json(components.TradePlanExecutionComparison, 'Updated owner plan execution selection'),
      ...errors([400, 401, 403, 404, 409, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/trade-plans/{id}/execution-candidates',
    tags: ['Trade Plans'],
    operationId: 'tradePlanExecutionCandidatesList',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema }), query: tradePlanExecutionCandidatesQuerySchema.clone() },
    responses: {
      200: json(components.TradePlanExecutionCandidatesResponse, 'Owner execution candidates for a plan symbol'),
      ...errors([400, 401, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/trade-plans/{id}/execution-baselines',
    tags: ['Trade Plans'],
    operationId: 'tradePlanExecutionBaselineHistoryList',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ id: serializedIdSchema }),
      query: tradePlanExecutionBaselineHistoryQuerySchema.clone(),
    },
    responses: {
      200: json(
        components.TradePlanExecutionBaselineHistoryResponse,
        'Owner immutable plan execution baseline history',
      ),
      ...errors([400, 401, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/stocks/{symbol}/thesis',
    tags: ['Thesis'],
    operationId: 'investmentThesisGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ symbol: stockSymbolSchema }), query: thesisReviewListParamsSchema.clone() },
    responses: {
      200: json(investmentThesisResponseSchema.clone(), 'Current owner thesis with bounded review history'),
      ...errors([400, 401, 500]),
    },
  })

  registry.registerPath({
    method: 'put',
    path: '/api/stocks/{symbol}/thesis',
    tags: ['Thesis'],
    operationId: 'investmentThesisReplace',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ symbol: stockSymbolSchema }),
      body: { required: true, content: { 'application/json': { schema: saveInvestmentThesisRequestSchema.clone() } } },
    },
    responses: {
      200: json(investmentThesisMutationResponseSchema.clone(), 'Full replacement of current owner thesis'),
      ...errors([400, 401, 403, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/stocks/{symbol}/thesis/reviews',
    tags: ['Thesis'],
    operationId: 'thesisReviewComplete',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ symbol: stockSymbolSchema }),
      body: { required: true, content: { 'application/json': { schema: completeThesisReviewRequestSchema.clone() } } },
    },
    responses: {
      200: json(thesisReviewResponseSchema.clone(), 'Review with atomically captured thesis snapshot'),
      ...errors([400, 401, 403, 404, 409, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/reviews',
    tags: ['Reviews'],
    operationId: 'reviewQueueGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { query: reviewQueueQuerySchema.clone() },
    responses: {
      200: json(
        reviewGroupsResponseSchema.clone(),
        'Five review groups with independent bucket pages (legacy page remains a fallback), plus absolute per-bucket counts for the requested target scope',
      ),
      ...errors([400, 401, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/alerts',
    tags: ['Alerts'],
    operationId: 'alertsGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    responses: { 200: json(alertListResponseSchema.clone(), 'Active reminders, maximum 100'), ...errors([401, 500]) },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/alerts',
    tags: ['Alerts'],
    operationId: 'alertsCreate',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      body: jsonBody(
        alertCreateRequestWireOpenApiSchema,
        'Reminder wire body; message plus diaryId or diary_id is required. For paired keys snake_case wins when non-nullish; null falls back to camelCase when supplied. Omit trigger keys to use the request clock.',
      ),
    },
    responses: {
      200: json(alertResponseSchema.clone().nullable(), 'Created reminder or empty recurring set'),
      ...errors([400, 401, 403, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'put',
    path: '/api/alerts/{id}/dismiss',
    tags: ['Alerts'],
    operationId: 'alertDismiss',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema.clone() }) },
    responses: { 200: json(alertResponseSchema.clone(), 'Dismissed reminder'), ...errors([400, 401, 403, 404, 500]) },
  })

  registry.registerPath({
    method: 'put',
    path: '/api/alerts/{id}/snooze',
    tags: ['Alerts'],
    operationId: 'alertSnooze',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ id: serializedIdSchema.clone() }),
      body: jsonBody(alertSnoozeRequestSchema.clone(), 'New UTC trigger timestamp'),
    },
    responses: { 200: json(alertResponseSchema.clone(), 'Snoozed reminder'), ...errors([400, 401, 403, 404, 500]) },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/discipline',
    tags: ['Discipline'],
    operationId: 'disciplinesGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    responses: { 200: json(disciplineListSchema.clone(), 'Discipline result'), ...errors([400, 401, 403, 404, 500]) },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/discipline/random',
    tags: ['Discipline'],
    operationId: 'disciplineRandom',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    responses: { 200: json(randomDisciplineSchema.clone(), 'Discipline result'), ...errors([400, 401, 403, 404, 500]) },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/discipline',
    tags: ['Discipline'],
    operationId: 'disciplineCreate',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { body: jsonBody(writeDisciplineSchema.clone(), 'Discipline input') },
    responses: {
      200: json(disciplineResponseSchema.clone(), 'Discipline result'),
      ...errors([400, 401, 403, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'patch',
    path: '/api/discipline/reorder',
    tags: ['Discipline'],
    operationId: 'disciplineReorder',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { body: jsonBody(reorderDisciplinesSchema.clone(), 'Discipline input') },
    responses: { 200: json(disciplineListSchema.clone(), 'Discipline result'), ...errors([400, 401, 403, 404, 500]) },
  })

  registry.registerPath({
    method: 'put',
    path: '/api/discipline/{id}',
    tags: ['Discipline'],
    operationId: 'disciplineUpdate',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ id: serializedIdSchema.clone() }),
      body: jsonBody(writeDisciplineSchema.clone(), 'Discipline input'),
    },
    responses: {
      200: json(disciplineResponseSchema.clone(), 'Discipline result'),
      ...errors([400, 401, 403, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'delete',
    path: '/api/discipline/{id}',
    tags: ['Discipline'],
    operationId: 'disciplineDelete',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema.clone() }) },
    responses: {
      200: json(components.DeleteResponse, 'Discipline result'),
      ...errors([400, 401, 403, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/achievements',
    tags: ['Achievements'],
    operationId: 'achievementsGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    responses: {
      200: json(achievementListSchema.clone(), 'Personal achievements ordered newest first'),
      ...errors([401, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/achievements',
    tags: ['Achievements'],
    operationId: 'achievementsCreate',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { body: jsonBody(writeAchievementSchema.clone(), 'Personal achievement input') },
    responses: {
      200: json(achievementResponseSchema.clone(), 'Personal achievement created'),
      ...errors([400, 401, 500]),
    },
  })

  registry.registerPath({
    method: 'put',
    path: '/api/achievements/{id}',
    tags: ['Achievements'],
    operationId: 'achievementsUpdate',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ id: serializedIdSchema.clone() }),
      body: jsonBody(writeAchievementSchema.clone(), 'Personal achievement input'),
    },
    responses: {
      200: json(achievementResponseSchema.clone(), 'Personal achievement updated'),
      ...errors([400, 401, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'delete',
    path: '/api/achievements/{id}',
    tags: ['Achievements'],
    operationId: 'achievementsDelete',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema.clone() }) },
    responses: {
      200: json(deleteAchievementResponseSchema.clone(), 'Personal achievement deleted'),
      ...errors([400, 401, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/goals',
    tags: ['Achievements'],
    operationId: 'goalsGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    responses: {
      200: json(goalListSchema.clone(), 'Personal goals ordered active first, then by target date'),
      ...errors([401, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/goals',
    tags: ['Achievements'],
    operationId: 'goalsCreate',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { body: jsonBody(writeGoalSchema.clone(), 'Personal goal input') },
    responses: { 200: json(goalResponseSchema.clone(), 'Personal goal created'), ...errors([400, 401, 500]) },
  })

  registry.registerPath({
    method: 'put',
    path: '/api/goals/{id}',
    tags: ['Achievements'],
    operationId: 'goalsUpdate',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ id: serializedIdSchema.clone() }),
      body: jsonBody(writeGoalSchema.clone(), 'Personal goal input'),
    },
    responses: { 200: json(goalResponseSchema.clone(), 'Personal goal updated'), ...errors([400, 401, 404, 500]) },
  })

  registry.registerPath({
    method: 'delete',
    path: '/api/goals/{id}',
    tags: ['Achievements'],
    operationId: 'goalsDelete',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema.clone() }) },
    responses: {
      200: json(deleteGoalResponseSchema.clone(), 'Personal goal deleted'),
      ...errors([400, 401, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/discipline/export',
    tags: ['Discipline'],
    operationId: 'disciplineExport',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { query: exportDisciplineQuerySchema.clone() },
    responses: {
      200: json(exportDisciplineResponseSchema.clone(), 'Exported discipline share document'),
      ...errors([400, 401, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/discipline/import',
    tags: ['Discipline'],
    operationId: 'disciplineImport',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { body: jsonBody(importDisciplineRequestSchema.clone(), 'Share JSON and import strategy') },
    responses: {
      200: json(importDisciplineResponseSchema.clone(), 'Imported disciplines'),
      ...errors([400, 401, 403, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/og/discipline.svg',
    tags: ['Discipline'],
    operationId: 'disciplineOgImage',
    request: {
      query: z.object({ title: z.string().optional(), author: z.string().optional(), count: z.string().optional() }),
    },
    responses: {
      200: {
        description: 'Public escaped SVG preview with bounded display text',
        content: { 'image/svg+xml': { schema: z.string() } },
      },
      ...errors([500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/diaries/{id}/review-workflow',
    tags: ['Reviews'],
    operationId: 'diaryReviewWorkflowGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema }) },
    responses: {
      200: json(diaryReviewWorkflowResponseSchema.clone(), 'Versioned owner review'),
      ...errors([401, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'patch',
    path: '/api/diaries/{id}/review-workflow',
    tags: ['Reviews'],
    operationId: 'diaryReviewWorkflowSave',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ id: serializedIdSchema }),
      body: { required: true, content: { 'application/json': { schema: diaryReviewWorkflowInputSchema.clone() } } },
    },
    responses: {
      200: json(diaryReviewWorkflowResponseSchema.clone(), 'Confirmed review and new revision'),
      ...errors([400, 401, 404, 409, 500]),
    },
  })

  registry.registerPath({
    method: 'patch',
    path: '/api/diaries/{id}/review-schedule',
    tags: ['Reviews'],
    operationId: 'diaryReviewSchedule',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ id: serializedIdSchema }),
      body: { required: true, content: { 'application/json': { schema: diaryReviewScheduleInputSchema.clone() } } },
    },
    responses: {
      200: json(diaryReviewWorkflowResponseSchema.clone(), 'Schedule-only update'),
      ...errors([400, 401, 404, 409, 500]),
    },
  })

  registry.registerPath({
    method: 'patch',
    path: '/api/stocks/{symbol}/thesis/review-schedule',
    tags: ['Reviews'],
    operationId: 'thesisReviewSchedule',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ symbol: stockSymbolSchema }),
      body: { required: true, content: { 'application/json': { schema: thesisScheduleInputSchema.clone() } } },
    },
    responses: {
      200: json(investmentThesisMutationResponseSchema.clone(), 'Schedule-only update'),
      ...errors([400, 401, 404, 409, 500]),
    },
  })
}
