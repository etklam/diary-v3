import { z } from 'zod'
import { json, jsonBody, errorResponses } from './helpers.js'
import { serializedIdSchema } from '../common.js'
import {
  adminEtfCreateSchema,
  adminEtfCreatedSchema,
  adminEtfDeleteSchema,
  adminEtfInitializeSchema,
  adminEtfListSchema,
  adminEtfSeedSchema,
} from '../etf.js'
import { marketStateHistoryQuerySchema, marketStateSnapshotQuerySchema } from '../market-state.js'
import { marketIntervalSchema, marketRangeSchema } from '../market.js'
import { marketRotationMonitorQuerySchema, marketRotationMonitorResponseSchema } from '../rotation-monitor.js'
import { rotationBatchRequestSchema, rotationBatchResponseSchema } from '../rotation.js'
import { secBatchQuerySchema, secCompanySearchQuerySchema, secFilingListQuerySchema } from '../sec-filings.js'
import type { OpenApiContext } from './types.js'

export function registerMarketOpenApi({ registry, components, errorSchema }: OpenApiContext) {
  const errors = (statuses: number[]) => errorResponses(statuses, errorSchema)

  registry.registerPath({
    method: 'get',
    path: '/api/market/quote/{symbol}',
    tags: ['Market'],
    operationId: 'marketQuoteGet',
    description:
      'Guest-accessible quote. Explicit invalid credentials are rejected. Symbols are trimmed, uppercased and canonical index aliases normalized.',
    security: [{}, { accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ symbol: components.marketSymbolParameter }),
      query: z.object({ nocache: components.marketNoCacheParameter }),
    },
    responses: {
      200: {
        ...json(components.MarketQuote, 'Canonical quote with nullable unavailable metadata'),
        headers: components.marketFreshnessHeaders,
      },
      ...errors([400, 401, 429, 502, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/market/historical',
    tags: ['Market'],
    operationId: 'marketHistoricalGet',
    description:
      'Guest-accessible daily closing prices. Invalid explicit credentials are rejected; missing data is not interpolated.',
    security: [{}, { accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      query: z.object({
        symbol: components.marketSymbolParameter,
        range: marketRangeSchema.default('1y'),
        nocache: components.marketNoCacheParameter,
      }),
    },
    responses: {
      200: {
        ...json(components.MarketHistorical, 'Available daily prices with Unix-second timestamps'),
        headers: components.marketFreshnessHeaders,
      },
      ...errors([400, 401, 429, 502, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/market/ohlcv',
    tags: ['Market'],
    operationId: 'marketOhlcvGet',
    description:
      'Guest-accessible OHLCV bars for a range and interval. Missing values are normalized, never interpolated.',
    security: [{}, { accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      query: z.object({
        symbol: components.marketSymbolParameter,
        range: marketRangeSchema.default('1y'),
        interval: marketIntervalSchema.default('1d'),
      }),
    },
    responses: {
      200: {
        ...json(components.MarketOhlcv, 'Ascending OHLCV bars with Unix-second timestamps and nullable volume'),
        headers: components.marketFreshnessHeaders,
      },
      ...errors([400, 401, 429, 502, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/market/spx-session',
    tags: ['Market'],
    operationId: 'marketSpxSessionGet',
    description:
      'Authenticated SPX session classification from a quote and matching New York trading-day intraday bars. Missing inputs are reported as unavailable.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    responses: {
      200: {
        ...json(components.SpxSessionSummary, 'SPX session classification'),
        headers: components.marketFreshnessHeaders,
      },
      ...errors([401, 429, 502, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/admin/etf',
    tags: ['Admin ETF'],
    operationId: 'adminEtfList',
    description: 'Admin session required.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    responses: { 200: json(adminEtfListSchema, 'ETF result'), ...errors([400, 401, 403, 404, 409, 429, 500, 502]) },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/admin/etf',
    tags: ['Admin ETF'],
    operationId: 'adminEtfCreate',
    description: 'Admin session required.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { body: jsonBody(adminEtfCreateSchema, 'ETF input') },
    responses: { 200: json(adminEtfCreatedSchema, 'ETF result'), ...errors([400, 401, 403, 404, 409, 429, 500, 502]) },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/admin/etf/seed',
    tags: ['Admin ETF'],
    operationId: 'adminEtfSeed',
    description: 'Admin session required.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    responses: { 200: json(adminEtfSeedSchema, 'ETF result'), ...errors([400, 401, 403, 404, 409, 429, 500, 502]) },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/admin/etf/{id}/initialize',
    tags: ['Admin ETF'],
    operationId: 'adminEtfInitialize',
    description: 'Admin session required.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema }) },
    responses: {
      200: json(adminEtfInitializeSchema, 'ETF result'),
      ...errors([400, 401, 403, 404, 409, 429, 500, 502]),
    },
  })

  registry.registerPath({
    method: 'delete',
    path: '/api/admin/etf/{id}',
    tags: ['Admin ETF'],
    operationId: 'adminEtfDelete',
    description: 'Admin session required.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema }) },
    responses: { 200: json(adminEtfDeleteSchema, 'ETF result'), ...errors([400, 401, 403, 404, 409, 429, 500, 502]) },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/market/rotation-monitor',
    tags: ['Market'],
    operationId: 'rotationMonitor',
    description:
      'Guest-accessible persisted market rotation monitor. Filters, sorting and exports are computed from the public payload.',
    security: [{}, { accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { query: marketRotationMonitorQuerySchema },
    responses: {
      200: json(marketRotationMonitorResponseSchema, 'Persisted rotation monitor'),
      ...errors([400, 401, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/market/state/snapshot',
    tags: ['Market'],
    operationId: 'marketStateSnapshot',
    description: 'Guest-accessible persisted market breadth state. Stale or under-covered rows resolve to unknown.',
    security: [{}, { accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { query: marketStateSnapshotQuerySchema },
    responses: {
      200: json(components.MarketStateSnapshot, 'Latest configured-universe market state'),
      ...errors([400, 401, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/market/state/history',
    tags: ['Market'],
    operationId: 'marketStateHistory',
    description: 'Guest-accessible persisted market breadth history, newest first.',
    security: [{}, { accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { query: marketStateHistoryQuerySchema },
    responses: { 200: json(components.MarketStateHistory, 'Market state history'), ...errors([400, 401, 500]) },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/admin/market/rotation-batch',
    tags: ['Admin'],
    operationId: 'rotationBatch',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { body: jsonBody(rotationBatchRequestSchema, 'Rotation scope') },
    responses: {
      200: json(rotationBatchResponseSchema, 'Completed rotation scope results'),
      ...errors([400, 401, 403, 409, 500, 503]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/tools/sec-filings/companies',
    tags: ['SEC Filings'],
    operationId: 'secCompanySearch',
    description: 'Guest-accessible SEC company search backed by a configured SEC EDGAR provider.',
    security: [{}, { accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { query: secCompanySearchQuerySchema },
    responses: {
      200: json(components.SecCompanySearchResponse, 'SEC company search results and cache metadata'),
      ...errors([400, 401, 429, 502, 503]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/tools/sec-filings/companies/{cik}/filings',
    tags: ['SEC Filings'],
    operationId: 'secFilingList',
    security: [{}, { accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ cik: z.string().regex(/^\d{1,10}$/) }), query: secFilingListQuerySchema },
    responses: {
      200: json(components.SecFilingPageResponse, 'SEC filing page and cache metadata'),
      ...errors([400, 401, 404, 429, 502, 503]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/tools/sec-filings/companies/{cik}/filings/{accession}',
    tags: ['SEC Filings'],
    operationId: 'secFilingDetail',
    security: [{}, { accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ cik: z.string().regex(/^\d{1,10}$/), accession: z.string().regex(/^\d{10}-\d{2}-\d{6}$/) }),
    },
    responses: {
      200: json(components.SecFilingDetailResponse, 'SEC filing detail and document index'),
      ...errors([400, 401, 404, 429, 502, 503]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/tools/sec-filings/companies/{cik}/filings/{accession}/documents/{basename}',
    tags: ['SEC Filings'],
    operationId: 'secFilingDocument',
    security: [{}, { accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({
        cik: z.string().regex(/^\d{1,10}$/),
        accession: z.string().regex(/^\d{10}-\d{2}-\d{6}$/),
        basename: z.string().min(1).max(255),
      }),
    },
    responses: { 200: components.secBinaryResponse, ...errors([400, 401, 404, 413, 429, 502, 503]) },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/tools/sec-filings/companies/{cik}/filings/{accession}/package',
    tags: ['SEC Filings'],
    operationId: 'secFilingPackage',
    security: [{}, { accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ cik: z.string().regex(/^\d{1,10}$/), accession: z.string().regex(/^\d{10}-\d{2}-\d{6}$/) }),
      query: z.object({
        include: z.array(z.enum(['all', 'primary', 'complete', 'xbrl', 'exhibits', 'pdf'])).optional(),
      }),
    },
    responses: { 200: components.secBinaryResponse, ...errors([400, 401, 404, 413, 429, 502, 503]) },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/tools/sec-filings/batch',
    tags: ['SEC Filings'],
    operationId: 'secFilingBatchPackage',
    security: [{}, { accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { query: secBatchQuerySchema },
    responses: { 200: components.secBinaryResponse, ...errors([400, 401, 404, 413, 429, 502, 503]) },
  })
}
