import { z } from 'zod'
import { json, jsonBody, errorResponses } from './helpers.js'
import { serializedIdSchema } from '../common.js'
import { companyHubResponseSchema } from '../company-hub.js'
import { etfProfileQuerySchema, etfProfileSchema } from '../etf-profile.js'
import { etfWatchlistCreateSchema, etfWatchlistItemSchema, etfWatchlistListSchema } from '../etf.js'
import {
  agentTimelineBatchRequestSchema,
  agentTimelineBatchResponseSchema,
  stockSymbolTimelineResponseSchema,
  stockTimelineListResponseSchema,
  stockTimelineQuerySchema,
  webEvidenceRequestSchema,
} from '../evidence.js'
import { marketSymbolSchema } from '../market.js'
import {
  invitePartnerSchema,
  partnerCompareQuerySchema,
  partnerCompareResponseSchema,
  partnerListResponseSchema,
  partnerMutationResponseSchema,
  updatePartnerSharingSchema,
} from '../partners.js'
import { performanceQuerySchema, performanceResponseSchema } from '../performance.js'
import { portfolioAttentionQuerySchema, portfolioAttentionResponseSchema } from '../portfolio-attention.js'
import { portfolioExposureResponseSchema } from '../portfolio-exposure.js'
import { portfolioLedgerResponseSchema, portfolioOverviewResponseSchema } from '../portfolio-overview.js'
import {
  createPriceAlertRequestSchema,
  priceAlertListResponseSchema,
  priceAlertResponseSchema,
  updatePriceAlertRequestSchema,
} from '../price-alerts.js'
import {
  stockNoteCreateRequestSchema,
  stockNoteListParamsSchema,
  stockNoteListResponseSchema,
  stockNoteResponseSchema,
  stockNoteUpdateRequestSchema,
} from '../stock-note.js'
import {
  agentWatchlistResponseSchema,
  stockSymbolSchema,
  stockWatchlistCreateRequestSchema,
  stockWatchlistDeleteResponseSchema,
  stockWatchlistReorderRequestSchema,
  stockWatchlistUpdateRequestSchema,
} from '../watchlist.js'
import type { OpenApiContext } from './types.js'

export function registerPortfolioOpenApi({ registry, components, errorSchema }: OpenApiContext) {
  const errors = (statuses: number[]) => errorResponses(statuses, errorSchema)

  registry.registerPath({
    method: 'get',
    path: '/api/stocks/holdings',
    tags: ['Stocks'],
    operationId: 'stocksHoldingsGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    responses: {
      200: json(components.HoldingsResponse, 'Owner holdings with decimal-string quantity and cost'),
      ...errors([401, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/stocks/strategies',
    tags: ['Stocks'],
    operationId: 'stocksStrategiesGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    responses: {
      200: json(
        components.RecentStrategiesResponse,
        'Distinct strategy names most recently used by the signed-in account',
      ),
      ...errors([401, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/stats/recent-trades',
    tags: ['Stocks'],
    operationId: 'recentClosedTradesGet',
    description:
      'Recent owner SELL results, using full prior ledger history to calculate basis. Invalid/nonpositive query numbers use defaults; days is capped at 90 and limit at 100.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { query: z.object({ days: z.string().optional(), limit: z.string().optional() }).strict() },
    responses: {
      200: json(components.RecentClosedTradesResponse, 'Recent realized SELL results as decimal strings'),
      ...errors([400, 401, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/stats/export-trades',
    tags: ['Stocks'],
    operationId: 'exportClosedTradesGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { query: z.object({ symbol: z.string().max(20).optional() }) },
    responses: {
      200: {
        description: 'Owner closed trades, chronological CSV attachment with exact decimal values',
        content: { 'text/csv': { schema: z.string() } },
      },
      ...errors([400, 401, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/stats/export-all-trades',
    tags: ['Stocks'],
    operationId: 'exportAllTradesGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { query: z.object({ symbol: z.string().max(20).optional() }) },
    responses: {
      200: {
        description: 'All owner BUY and SELL ledger trades as CSV attachment',
        content: { 'text/csv': { schema: z.string() } },
      },
      ...errors([400, 401, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/stats/import-trades',
    tags: ['Stocks'],
    operationId: 'importTradesPost',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      body: jsonBody(components.TradeImportRequest, 'Batch of BUY/SELL ledger trades grouped by calendar date'),
    },
    responses: {
      201: json(components.TradeImportResponse, 'Imported trade counts and affected diaries'),
      ...errors([400, 401, 403, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/stocks/portfolio',
    tags: ['Stocks'],
    operationId: 'portfolioValuationGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    responses: {
      200: json(components.PortfolioValuationResponse, 'Owner portfolio with complete or partial quote coverage'),
      ...errors([401, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/stocks/prices',
    tags: ['Stocks'],
    operationId: 'stockPricesBatch',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      body: {
        required: true,
        content: {
          'application/json': { schema: z.object({ symbols: z.array(z.string().max(32)).min(1).max(25) }).strict() },
        },
      },
    },
    responses: {
      200: json(z.record(z.string(), components.MarketQuote), 'Successful quotes keyed by first trimmed input symbol'),
      ...errors([400, 401, 403, 429, 502, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/stocks/watchlist',
    tags: ['Stocks'],
    operationId: 'stockWatchlistList',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { headers: components.WatchlistManagementHeaders },
    responses: {
      200: json(components.WatchlistResponse, 'First 100 active owner items ordered by sortOrder and ID'),
      ...errors([401, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/stocks/watchlist',
    tags: ['Stocks'],
    operationId: 'stockWatchlistUpsert',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      headers: components.WatchlistManagementHeaders,
      body: { required: true, content: { 'application/json': { schema: stockWatchlistCreateRequestSchema.clone() } } },
    },
    responses: {
      200: json(components.WatchlistMutation, 'Created or restored owner item'),
      ...errors([400, 401, 403, 500]),
    },
  })

  registry.registerPath({
    method: 'patch',
    path: '/api/stocks/watchlist/{id}',
    tags: ['Stocks'],
    operationId: 'stockWatchlistUpdate',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      headers: components.WatchlistManagementHeaders,
      params: z.object({ id: serializedIdSchema }),
      body: { required: true, content: { 'application/json': { schema: stockWatchlistUpdateRequestSchema.clone() } } },
    },
    responses: { 200: json(components.WatchlistMutation, 'Updated owner item'), ...errors([400, 401, 403, 404, 500]) },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/stocks/watchlist/reorder',
    tags: ['Stocks'],
    operationId: 'stockWatchlistReorder',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      body: jsonBody(stockWatchlistReorderRequestSchema.clone(), 'Move one owner item within its pinned group'),
    },
    responses: {
      200: json(components.WatchlistReorderResponse, 'Updated owner watchlist order'),
      ...errors([400, 401, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'delete',
    path: '/api/stocks/watchlist/{id}',
    tags: ['Stocks'],
    operationId: 'stockWatchlistArchive',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema }) },
    responses: {
      200: json(stockWatchlistDeleteResponseSchema.clone(), 'Archived owner item'),
      ...errors([400, 401, 403, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/stocks/{symbol}/evidence',
    tags: ['Stocks'],
    operationId: 'stockEvidenceCapture',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ symbol: stockSymbolSchema }),
      body: { required: true, content: { 'application/json': { schema: webEvidenceRequestSchema.clone() } } },
    },
    responses: {
      200: json(components.EvidenceRecord, 'Created or existing immutable evidence'),
      ...errors([400, 401, 403, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/stocks/{symbol}/timeline',
    tags: ['Stocks'],
    operationId: 'stockTimelineBySymbol',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ symbol: stockSymbolSchema }), query: stockTimelineQuerySchema.clone() },
    responses: {
      200: json(stockSymbolTimelineResponseSchema.clone(), 'Owner evidence ordered by occurredAt and ID descending'),
      ...errors([400, 401, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/stocks/timeline',
    tags: ['Stocks'],
    operationId: 'stockTimelineList',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { query: stockTimelineQuerySchema.clone() },
    responses: {
      200: json(stockTimelineListResponseSchema.clone(), 'Owner evidence across companies'),
      ...errors([400, 401, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/stocks/{symbol}/notes',
    tags: ['Stocks'],
    operationId: 'stockNoteList',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ symbol: stockSymbolSchema }), query: stockNoteListParamsSchema.clone() },
    responses: {
      200: json(stockNoteListResponseSchema.clone(), 'Company notes ordered by date and ID descending'),
      ...errors([400, 401, 403, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/stocks/{symbol}/notes',
    tags: ['Stocks'],
    operationId: 'stockNoteCreate',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ symbol: stockSymbolSchema }),
      body: { required: true, content: { 'application/json': { schema: stockNoteCreateRequestSchema.clone() } } },
    },
    responses: { 200: json(components.StockNoteResponse, 'Created owner note'), ...errors([400, 401, 403, 500]) },
  })

  registry.registerPath({
    method: 'put',
    path: '/api/stocks/{symbol}/notes/{id}',
    tags: ['Stocks'],
    operationId: 'stockNoteUpdate',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ symbol: stockSymbolSchema, id: serializedIdSchema }),
      body: { required: true, content: { 'application/json': { schema: stockNoteUpdateRequestSchema.clone() } } },
    },
    responses: {
      200: json(components.StockNoteResponse, 'Updated user-created note'),
      ...errors([400, 401, 403, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'delete',
    path: '/api/stocks/{symbol}/notes/{id}',
    tags: ['Stocks'],
    operationId: 'stockNoteDelete',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ symbol: stockSymbolSchema, id: serializedIdSchema }) },
    responses: {
      200: json(z.object({ success: z.literal(true) }).strict(), 'Deleted user-created note'),
      ...errors([400, 401, 403, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/stocks/{symbol}/hub',
    tags: ['Stocks'],
    operationId: 'companyHubGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ symbol: stockSymbolSchema.clone() }) },
    responses: {
      200: json(
        companyHubResponseSchema.clone(),
        'Owner Company Hub with bounded recent research and cost-basis position',
      ),
      ...errors([400, 401, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/stocks/exposure',
    tags: ['Stocks'],
    operationId: 'portfolioExposureGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    responses: {
      200: json(
        portfolioExposureResponseSchema.clone(),
        'Cost-basis exposure and optional rotation allocation comparison',
      ),
      ...errors([401, 500]),
    },
  })

  for (const [path, operationId] of [
    ['/api/portfolio/attention', 'portfolioAttentionGet'],
    ['/api/stocks/attention', 'stocksAttentionGet'],
  ])
    registry.registerPath({
      method: 'get',
      path: path!,
      tags: ['Stocks'],
      operationId: operationId!,
      security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
      request: { query: portfolioAttentionQuerySchema.clone() },
      responses: {
        200: json(portfolioAttentionResponseSchema.clone(), 'Prioritized owner attention items, maximum 50'),
        ...errors([400, 401, 500]),
      },
    })

  registry.registerPath({
    method: 'get',
    path: '/api/portfolio/ledger',
    tags: ['Stocks'],
    operationId: 'portfolioLedgerGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    responses: {
      200: json(
        portfolioLedgerResponseSchema.clone(),
        'Owner ledger holdings, exposure and recent trades from one replay without provider requests',
      ),
      ...errors([401, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/portfolio/overview',
    tags: ['Stocks'],
    operationId: 'portfolioOverviewGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    responses: {
      200: json(
        portfolioOverviewResponseSchema.clone(),
        'Owner-scoped Overview valuation and attention sections from one ledger snapshot',
      ),
      ...errors([401, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/stats/performance',
    tags: ['Stocks'],
    operationId: 'performanceGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { query: performanceQuerySchema.clone() },
    responses: {
      200: json(performanceResponseSchema.clone(), 'Owner strategy and realized-trade performance'),
      ...errors([400, 401, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/stocks/alerts',
    tags: ['PriceAlerts'],
    operationId: 'priceAlertsGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    responses: { 200: json(priceAlertListResponseSchema.clone(), 'Latest 100 price alerts'), ...errors([401, 500]) },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/stocks/alerts',
    tags: ['PriceAlerts'],
    operationId: 'priceAlertsCreate',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { body: jsonBody(createPriceAlertRequestSchema.clone(), 'Price alert') },
    responses: { 200: json(priceAlertResponseSchema.clone(), 'Created price alert'), ...errors([400, 401, 403, 500]) },
  })

  registry.registerPath({
    method: 'put',
    path: '/api/stocks/alerts/{id}',
    tags: ['PriceAlerts'],
    operationId: 'priceAlertsUpdate',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ id: serializedIdSchema.clone() }),
      body: jsonBody(updatePriceAlertRequestSchema.clone(), 'Price alert changes'),
    },
    responses: {
      200: json(priceAlertResponseSchema.clone(), 'Updated price alert'),
      ...errors([400, 401, 403, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'delete',
    path: '/api/stocks/alerts/{id}',
    tags: ['PriceAlerts'],
    operationId: 'priceAlertsDelete',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema.clone() }) },
    responses: {
      200: json(components.DeleteResponse, 'Deleted price alert'),
      ...errors([400, 401, 403, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/partners',
    tags: ['Partners'],
    operationId: 'partnersGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    responses: {
      200: json(partnerListResponseSchema.clone(), 'Partner result'),
      ...errors([400, 401, 403, 404, 409, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/partners',
    tags: ['Partners'],
    operationId: 'partnerInvite',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { body: jsonBody(invitePartnerSchema.clone(), 'Partner input') },
    responses: {
      200: json(partnerMutationResponseSchema.clone(), 'Partner result'),
      ...errors([400, 401, 403, 404, 409, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/partners/{id}/accept',
    tags: ['Partners'],
    operationId: 'partnerAccept',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema.clone() }) },
    responses: {
      200: json(partnerMutationResponseSchema.clone(), 'Partner result'),
      ...errors([400, 401, 403, 404, 409, 500]),
    },
  })

  registry.registerPath({
    method: 'put',
    path: '/api/partners/{id}/sharing',
    tags: ['Partners'],
    operationId: 'partnerSharing',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ id: serializedIdSchema.clone() }),
      body: jsonBody(updatePartnerSharingSchema.clone(), 'Partner input'),
    },
    responses: {
      200: json(partnerMutationResponseSchema.clone(), 'Partner result'),
      ...errors([400, 401, 403, 404, 409, 500]),
    },
  })

  registry.registerPath({
    method: 'delete',
    path: '/api/partners/{id}',
    tags: ['Partners'],
    operationId: 'partnerRemove',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema.clone() }) },
    responses: {
      200: json(components.DeleteResponse, 'Partner result'),
      ...errors([400, 401, 403, 404, 409, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/partners/compare',
    tags: ['Partners'],
    operationId: 'partnerCompare',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { query: partnerCompareQuerySchema },
    responses: {
      200: json(partnerCompareResponseSchema, 'Date-aligned shared diaries'),
      ...errors([400, 401, 404, 409, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/agent/diaries',
    tags: ['Agent'],
    operationId: 'agentDiaryCreate',
    description:
      'Requires DIARY_CREATE or AGENT_WRITE. Creates for the key owner, labels the source, and rejects appendToToday=true.',
    security: [{ apiKeyHeader: [] }, { apiKeyBearer: [] }],
    request: {
      body: jsonBody(components.CreateDiaryRequest, 'Diary creation; appendToToday must be false or omitted'),
    },
    responses: { 201: json(components.DiaryResponse, 'Diary created by key owner'), ...errors([400, 401, 409, 500]) },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/agent/stocks/watchlist',
    tags: ['Agent'],
    operationId: 'agentWatchlist',
    security: [{ apiKeyHeader: [] }, { apiKeyBearer: [] }],
    responses: { 200: json(agentWatchlistResponseSchema, 'Key owner active watchlist'), ...errors([401, 403, 500]) },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/agent/stocks/{symbol}/notes',
    tags: ['Agent'],
    operationId: 'agentStockNoteCreate',
    security: [{ apiKeyHeader: [] }, { apiKeyBearer: [] }],
    request: {
      params: z.object({ symbol: stockSymbolSchema }),
      body: jsonBody(stockNoteCreateRequestSchema, 'Agent research note'),
    },
    responses: { 200: json(stockNoteResponseSchema, 'Agent note created'), ...errors([400, 401, 403, 500]) },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/agent/stocks/records',
    tags: ['Agent'],
    operationId: 'agentTimelineBatch',
    description:
      'AGENT_WRITE only. Validates up to 100 records before writing. Existing owner/stock/idempotency keys are skipped without modifying immutable evidence.',
    security: [{ apiKeyHeader: [] }, { apiKeyBearer: [] }],
    request: { body: jsonBody(agentTimelineBatchRequestSchema, 'Agent evidence batch') },
    responses: {
      200: json(agentTimelineBatchResponseSchema, 'Created IDs and skipped records'),
      ...errors([400, 401, 403, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/etf/watchlist',
    tags: ['ETF'],
    operationId: 'etfWatchlistList',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    responses: { 200: json(etfWatchlistListSchema, 'ETF watchlist result'), ...errors([400, 401, 403, 404, 409, 500]) },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/etf/watchlist',
    tags: ['ETF'],
    operationId: 'etfWatchlistAdd',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { body: jsonBody(etfWatchlistCreateSchema, 'Catalog symbol') },
    responses: { 200: json(etfWatchlistItemSchema, 'ETF watchlist result'), ...errors([400, 401, 403, 404, 409, 500]) },
  })

  registry.registerPath({
    method: 'delete',
    path: '/api/etf/watchlist/{id}',
    tags: ['ETF'],
    operationId: 'etfWatchlistRemove',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema }) },
    responses: {
      200: json(components.DeleteResponse, 'ETF watchlist result'),
      ...errors([400, 401, 403, 404, 409, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/etf/{symbol}/profile',
    tags: ['ETF'],
    operationId: 'etfProfile',
    description: 'Guest-accessible ETF research with partial and stale metadata.',
    security: [{}, { accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ symbol: marketSymbolSchema }), query: etfProfileQuerySchema },
    responses: {
      200: json(etfProfileSchema, 'Public ETF research with partial/stale metadata'),
      ...errors([400, 401, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/etf/{symbol}/risk',
    tags: ['ETF'],
    operationId: 'etfRisk',
    description: 'Guest-accessible ETF risk research with partial and stale metadata.',
    security: [{}, { accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ symbol: marketSymbolSchema }), query: etfProfileQuerySchema },
    responses: {
      200: json(
        etfProfileSchema.pick({ symbol: true, benchmark: true, period: true, risk: true, meta: true }),
        'Public ETF research with partial/stale metadata',
      ),
      ...errors([400, 401, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/etf/{symbol}/valuation',
    tags: ['ETF'],
    operationId: 'etfValuation',
    description: 'Guest-accessible ETF fund details with partial and stale metadata.',
    security: [{}, { accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ symbol: marketSymbolSchema }), query: etfProfileQuerySchema },
    responses: {
      200: json(
        etfProfileSchema.pick({ symbol: true, benchmark: true, period: true, valuation: true, meta: true }),
        'Public ETF research with partial/stale metadata',
      ),
      ...errors([400, 401, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/etf/{symbol}/rs',
    tags: ['ETF'],
    operationId: 'etfRs',
    description: 'Guest-accessible ETF relative-return research with partial and stale metadata.',
    security: [{}, { accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ symbol: marketSymbolSchema }), query: etfProfileQuerySchema },
    responses: {
      200: json(
        etfProfileSchema.pick({ symbol: true, benchmark: true, period: true, rs: true, meta: true }),
        'Public ETF research with partial/stale metadata',
      ),
      ...errors([400, 401, 500]),
    },
  })
}
