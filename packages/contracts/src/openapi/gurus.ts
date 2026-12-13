import { z } from 'zod'
import { json, jsonBody, errorResponses } from './helpers.js'
import { adminGuruCreateRequestSchema, adminGuruListQuerySchema, adminGuruUpdateRequestSchema } from '../admin-gurus.js'
import { serializedIdSchema } from '../common.js'
import { adminGuruAnalysisRequestSchema } from '../guru-analysis.js'
import { guruComparisonQuerySchema } from '../guru-comparison.js'
import {
  guruConsensusQuerySchema,
  guruConsensusResponseSchema,
  guruSectorsQuerySchema,
  guruSectorsResponseSchema,
  guruStocksExportQuerySchema,
  guruStocksQuerySchema,
  guruStocksResponseSchema,
} from '../guru-consensus.js'
import {
  diaryGuruSnapshotCreateRequestSchema,
  guruNotificationListQuerySchema,
  guruNotificationPreferencesUpdateSchema,
  guruNotificationReadRequestSchema,
} from '../guru-notifications.js'
import { guruActivityQuerySchema, guruPositionHistoryQuerySchema, guruResearchQuerySchema } from '../guru-research.js'
import { guruDirectoryQuerySchema } from '../gurus.js'
import { stockGuruResearchQuerySchema } from '../stock-gurus.js'
import type { OpenApiContext } from './types.js'

export function registerGurusOpenApi({ registry, components, errorSchema }: OpenApiContext) {
  const errors = (statuses: number[]) => errorResponses(statuses, errorSchema)

  registry.registerPath({
    method: 'get',
    path: '/api/admin/gurus',
    tags: ['Admin Gurus'],
    operationId: 'adminGurusList',
    description:
      'Admin session required. Literal case-insensitive name, manager label, slug, and CIK search. Newest profiles first; editorial fields are separate from SEC manager identity.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { query: adminGuruListQuerySchema.clone() },
    responses: {
      200: json(components.AdminGuruListResponse, 'Paginated Guru profiles'),
      ...errors([400, 401, 403, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/admin/gurus/{id}',
    tags: ['Admin Gurus'],
    operationId: 'adminGuruGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema.clone() }) },
    responses: {
      200: json(components.AdminGuruResponse, 'Guru editorial profile and manager identity'),
      ...errors([400, 401, 403, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/admin/gurus',
    tags: ['Admin Gurus'],
    operationId: 'adminGuruCreate',
    description:
      'Admin session required. Creates an editorial profile and a unique SEC manager identity atomically; CIK is stored as ten digits.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { body: jsonBody(adminGuruCreateRequestSchema.clone(), 'Guru editorial profile and positive CIK') },
    responses: {
      201: json(components.AdminGuruResponse, 'Created Guru profile'),
      ...errors([400, 401, 403, 409, 500]),
    },
  })

  registry.registerPath({
    method: 'put',
    path: '/api/admin/gurus/{id}',
    tags: ['Admin Gurus'],
    operationId: 'adminGuruUpdate',
    description: 'Admin session required. Replaces editable profile fields and CIK atomically.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ id: serializedIdSchema.clone() }),
      body: jsonBody(adminGuruUpdateRequestSchema.clone(), 'Replacement profile and manager CIK'),
    },
    responses: {
      200: json(components.AdminGuruResponse, 'Updated Guru profile'),
      ...errors([400, 401, 403, 404, 409, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/gurus',
    tags: ['Gurus'],
    operationId: 'guruDirectory',
    description:
      'Public Guru discovery backed by prepared portfolio analytics. Follower identities are never returned.',
    request: { query: guruDirectoryQuerySchema.clone() },
    responses: {
      200: json(components.GuruDirectoryResponse, 'Filtered and sorted Guru directory'),
      ...errors([400, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/gurus/{slug}',
    tags: ['Gurus'],
    operationId: 'guruOverview',
    description:
      'Public editorial profile and prepared SEC-derived portfolio summary, with reported period and filing source metadata.',
    request: { params: z.object({ slug: z.string().min(1).max(80) }) },
    responses: {
      200: json(components.GuruOverviewResponse, 'Guru overview and prepared portfolio context'),
      ...errors([400, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/gurus/{slug}/portfolio',
    tags: ['Gurus'],
    operationId: 'guruPortfolio',
    description: 'Quarter-aware holdings and filters from the active effective snapshot and prepared holding changes.',
    request: { params: z.object({ slug: z.string().min(1).max(80) }), query: guruResearchQuerySchema.clone() },
    responses: {
      200: json(components.GuruPortfolioResponse, 'Prepared Guru quarter holdings'),
      ...errors([400, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/gurus/{slug}/changes',
    tags: ['Gurus'],
    operationId: 'guruChanges',
    description: 'Deterministic quarter actions calculated from comparable reported share counts.',
    request: { params: z.object({ slug: z.string().min(1).max(80) }), query: guruResearchQuerySchema.clone() },
    responses: { 200: json(components.GuruChangesResponse, 'Categorized quarter changes'), ...errors([400, 404, 500]) },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/gurus/{slug}/history',
    tags: ['Gurus'],
    operationId: 'guruHistory',
    description: 'Every ingested quarter with its data-quality state and prepared portfolio analytics.',
    request: { params: z.object({ slug: z.string().min(1).max(80) }) },
    responses: { 200: json(components.GuruHistoryResponse, 'Prepared portfolio history'), ...errors([404, 500]) },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/gurus/{slug}/position-history',
    tags: ['Gurus'],
    operationId: 'guruPositionHistory',
    description: 'Historical reported quantity, value, weight, rank and action for one stable position identity.',
    request: { params: z.object({ slug: z.string().min(1).max(80) }), query: guruPositionHistoryQuerySchema.clone() },
    responses: {
      200: json(components.GuruPositionHistoryResponse, 'Guru position history'),
      ...errors([400, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/gurus/{slug}/filings',
    tags: ['Gurus'],
    operationId: 'guruFilings',
    description: 'Filing state and SEC source lineage, including amendment operations and source documents.',
    request: { params: z.object({ slug: z.string().min(1).max(80) }) },
    responses: { 200: json(components.GuruFilingsResponse, 'Guru filing records and sources'), ...errors([404, 500]) },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/gurus/activity',
    tags: ['Gurus'],
    operationId: 'guruActivity',
    description: 'Prepared platform activity from each active Guru’s latest ready quarter, or a selected quarter.',
    request: { query: guruActivityQuerySchema.clone() },
    responses: { 200: json(components.GuruActivityResponse, 'Filtered Guru activity'), ...errors([400, 500]) },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/gurus/consensus',
    tags: ['Gurus'],
    operationId: 'guruConsensus',
    description:
      'Prepared cross-Guru stock breadth and deterministic buyer/seller classification with quarter coverage.',
    request: { query: guruConsensusQuerySchema.clone() },
    responses: {
      200: json(guruConsensusResponseSchema, 'Prepared Guru consensus rankings'),
      ...errors([400, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/gurus/compare',
    tags: ['Gurus'],
    operationId: 'guruCompare',
    description:
      'Compare two to five active Gurus using current effective SEC portfolios, prepared analytics, and deterministic holding actions.',
    request: { query: guruComparisonQuerySchema.clone() },
    responses: {
      200: json(components.GuruComparisonResponse, 'Quarter-aware Guru comparison'),
      ...errors([400, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/stocks/{symbol}/gurus',
    tags: ['Gurus'],
    operationId: 'stockGuruResearch',
    description:
      'Guest-accessible stock Guru ownership and history backed by prepared consensus snapshots. Queued quarters suppress stale metrics.',
    request: {
      params: z.object({ symbol: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9.-]{0,14}$/) }),
      query: stockGuruResearchQuerySchema.clone(),
    },
    responses: {
      200: json(components.StockGuruResearchResponse, 'Stock-level Guru holders, activity and history'),
      ...errors([400, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/gurus/stocks',
    tags: ['Gurus'],
    operationId: 'guruStocks',
    description:
      'Prepared stock rankings by ownership breadth, adds, reductions, exits, aggregate portfolio weight, and quarter trend.',
    request: { query: guruStocksQuerySchema.clone() },
    responses: { 200: json(guruStocksResponseSchema, 'Prepared Guru stock rankings'), ...errors([400, 404, 500]) },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/gurus/stocks.csv',
    tags: ['Gurus'],
    operationId: 'guruStocksExport',
    description: 'CSV export of prepared consensus stock rows with report period and coverage context.',
    request: { query: guruStocksExportQuerySchema.clone() },
    responses: {
      200: { description: 'CSV consensus stock export', content: { 'text/csv': { schema: { type: 'string' } } } },
      ...errors([400, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/gurus/sectors',
    tags: ['Gurus'],
    operationId: 'guruSectors',
    description: 'Prepared sector, industry, and explicitly mapped theme allocation and action direction.',
    request: { query: guruSectorsQuerySchema.clone() },
    responses: {
      200: json(guruSectorsResponseSchema, 'Prepared Guru sector intelligence'),
      ...errors([400, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/gurus/{slug}/portfolio.csv',
    tags: ['Gurus'],
    operationId: 'guruPortfolioExport',
    description: 'CSV export of the filtered prepared holdings with report period and SEC source lineage.',
    request: { params: z.object({ slug: z.string().min(1).max(80) }), query: guruResearchQuerySchema.clone() },
    responses: {
      200: { description: 'CSV holdings export', content: { 'text/csv': { schema: { type: 'string' } } } },
      ...errors([400, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/gurus/{slug}/changes.csv',
    tags: ['Gurus'],
    operationId: 'guruChangesExport',
    description: 'CSV export of deterministic quarter changes with report period and SEC source lineage.',
    request: { params: z.object({ slug: z.string().min(1).max(80) }), query: guruResearchQuerySchema.clone() },
    responses: {
      200: { description: 'CSV quarter changes export', content: { 'text/csv': { schema: { type: 'string' } } } },
      ...errors([400, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/gurus/{slug}/position-history.csv',
    tags: ['Gurus'],
    operationId: 'guruPositionHistoryExport',
    description: 'CSV export of a position’s quarter history with report period and SEC source lineage.',
    request: { params: z.object({ slug: z.string().min(1).max(80) }), query: guruPositionHistoryQuerySchema.clone() },
    responses: {
      200: { description: 'CSV position history export', content: { 'text/csv': { schema: { type: 'string' } } } },
      ...errors([400, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/gurus/{slug}/analysis',
    tags: ['Gurus'],
    operationId: 'guruAnalysis',
    description:
      'Prepared structured facts and, when generated, the auditable AI interpretation for one reported quarter. Facts and interpretation are separate fields and the code-owned 13F disclosures are always present.',
    request: {
      params: z.object({ slug: z.string().min(1).max(80) }),
      query: z.object({
        period: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional(),
      }),
    },
    responses: {
      200: json(components.GuruAnalysisResponse, 'Guru quarter facts, analysis state and generation provenance'),
      ...errors([400, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/admin/gurus/{id}/analysis',
    tags: ['Admin Gurus'],
    operationId: 'adminGuruAnalysisList',
    description: 'Admin-only generation history with prompt, provider, token and invalidation provenance.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema.clone() }) },
    responses: {
      200: json(components.AdminGuruAnalysisListResponse, 'Guru analysis runs'),
      ...errors([400, 401, 403, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/admin/gurus/{id}/analysis',
    tags: ['Admin Gurus'],
    operationId: 'adminGuruAnalysisRequest',
    description:
      'Admin-only generation or explicit regeneration for one prepared quarter. An unchanged structured input and prompt version reuse the existing result instead of spending budget.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ id: serializedIdSchema.clone() }),
      body: jsonBody(adminGuruAnalysisRequestSchema.clone(), 'Quarter and generation mode'),
    },
    responses: {
      200: json(components.AdminGuruAnalysisResponse, 'Reused existing analysis'),
      202: json(components.AdminGuruAnalysisResponse, 'Queued analysis run'),
      ...errors([400, 401, 403, 404, 409, 429, 500, 503]),
    },
  })

  registry.registerPath({
    method: 'put',
    path: '/api/gurus/{slug}/follow',
    tags: ['Gurus'],
    operationId: 'guruFollow',
    description:
      'Signed-in user action. Following is private; the response returns only the aggregate follower count and the caller’s follow state.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ slug: z.string().min(1).max(80) }) },
    responses: {
      200: json(components.GuruFollowResponse, 'Follow state and aggregate follower count'),
      ...errors([400, 401, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'delete',
    path: '/api/gurus/{slug}/follow',
    tags: ['Gurus'],
    operationId: 'guruUnfollow',
    description: 'Signed-in user action. Removes only the caller’s private follow.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ slug: z.string().min(1).max(80) }) },
    responses: {
      200: json(components.GuruFollowResponse, 'Follow state and aggregate follower count'),
      ...errors([400, 401, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/gurus/notifications/preferences',
    tags: ['Gurus'],
    operationId: 'guruNotificationPreferencesRead',
    description:
      'Signed-in member. Returns the caller\u2019s own notification settings, followed Gurus and watched stocks. Other members\u2019 follows are never returned.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    responses: {
      200: json(components.GuruNotificationPreferencesResponse, 'Notification settings and private watch lists'),
      ...errors([401, 500]),
    },
  })

  registry.registerPath({
    method: 'put',
    path: '/api/gurus/notifications/preferences',
    tags: ['Gurus'],
    operationId: 'guruNotificationPreferencesUpdate',
    description:
      'Signed-in member. Each event type can be enabled or disabled, and meaningful-change thresholds accept a portfolio weight and/or a reported quantity-change percentage.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { body: jsonBody(guruNotificationPreferencesUpdateSchema.clone(), 'Notification settings') },
    responses: {
      200: json(components.GuruNotificationPreferencesResponse, 'Updated notification settings'),
      ...errors([400, 401, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/gurus/notifications',
    tags: ['Gurus'],
    operationId: 'guruNotificationList',
    description:
      'Signed-in member inbox of delivered Guru events. Deliveries are idempotent, so a retried job never produces a duplicate row.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { query: guruNotificationListQuerySchema.clone() },
    responses: {
      200: json(components.GuruNotificationListResponse, 'Delivered notifications and unread count'),
      ...errors([400, 401, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/gurus/notifications/read',
    tags: ['Gurus'],
    operationId: 'guruNotificationMarkRead',
    description: 'Signed-in member. Marks the listed notifications, or every unread notification, as read.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      body: jsonBody(guruNotificationReadRequestSchema.clone(), 'Notification identifiers, or an empty object for all'),
    },
    responses: {
      200: json(components.GuruNotificationReadResponse, 'Updated and remaining unread counts'),
      ...errors([400, 401, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/stocks/{symbol}/guru-watch',
    tags: ['Gurus'],
    operationId: 'guruStockWatchRead',
    description: 'Signed-in member. Returns only the caller\u2019s own watch state for a stock\u2019s Guru activity.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ symbol: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9.-]{0,14}$/) }) },
    responses: { 200: json(components.GuruStockWatchResponse, 'Private watch state'), ...errors([400, 401, 404, 500]) },
  })

  registry.registerPath({
    method: 'put',
    path: '/api/stocks/{symbol}/guru-watch',
    tags: ['Gurus'],
    operationId: 'guruStockWatchAdd',
    description:
      'Signed-in member. Watches a stock\u2019s Guru activity. The ticker must resolve to exactly one tracked security.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ symbol: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9.-]{0,14}$/) }) },
    responses: { 200: json(components.GuruStockWatchResponse, 'Private watch state'), ...errors([400, 401, 404, 500]) },
  })

  registry.registerPath({
    method: 'delete',
    path: '/api/stocks/{symbol}/guru-watch',
    tags: ['Gurus'],
    operationId: 'guruStockWatchRemove',
    description: 'Signed-in member. Removes only the caller\u2019s watch.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ symbol: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9.-]{0,14}$/) }) },
    responses: { 200: json(components.GuruStockWatchResponse, 'Private watch state'), ...errors([400, 401, 404, 500]) },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/diaries/{id}/guru-snapshots',
    tags: ['Gurus'],
    operationId: 'diaryGuruSnapshotList',
    description: 'Signed-in owner. Decision-time Guru context attached to one diary entry.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema.clone() }) },
    responses: {
      200: json(components.DiaryGuruSnapshotListResponse, 'Attached decision snapshots'),
      ...errors([400, 401, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/diaries/{id}/guru-snapshots',
    tags: ['Gurus'],
    operationId: 'diaryGuruSnapshotCreate',
    description:
      'Signed-in owner. Attaches the prepared Guru holder count, actions and weights the author saw. The stored snapshot is immutable: later quarters and analytics rebuilds cannot change it, and generated prose is never part of it.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ id: serializedIdSchema.clone() }),
      body: jsonBody(diaryGuruSnapshotCreateRequestSchema.clone(), 'Stock symbol and optional reported quarter'),
    },
    responses: {
      200: json(components.DiaryGuruSnapshotResponse, 'Existing snapshot for this stock and quarter'),
      201: json(components.DiaryGuruSnapshotResponse, 'Captured snapshot'),
      ...errors([400, 401, 404, 409, 500]),
    },
  })
}
