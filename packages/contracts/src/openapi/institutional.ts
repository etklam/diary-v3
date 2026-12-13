import { z } from 'zod'
import { json, jsonBody, errorResponses } from './helpers.js'
import {
  adminInstitutionalFilingListQuerySchema,
  adminInstitutionalRebuildRequestSchema,
} from '../admin-institutional-operations.js'
import {
  adminInstitutionalIdentityEventCreateRequestSchema,
  adminInstitutionalIdentityEventListQuerySchema,
  adminInstitutionalMappingListQuerySchema,
  adminInstitutionalMappingOverrideRequestSchema,
  adminInstitutionalSecurityCreateRequestSchema,
  adminInstitutionalSecurityListQuerySchema,
} from '../admin-institutional.js'
import { serializedIdSchema } from '../common.js'
import type { OpenApiContext } from './types.js'

export function registerInstitutionalOpenApi({ registry, components, errorSchema }: OpenApiContext) {
  const errors = (statuses: number[]) => errorResponses(statuses, errorSchema)

  registry.registerPath({
    method: 'get',
    path: '/api/admin/institutional/overview',
    tags: ['Admin Institutional'],
    operationId: 'adminInstitutionalOverview',
    description:
      'Admin-only operational state: SEC scheduler fairness counters, queue depths, processing versions, and per-manager discovery, filing, quarter, mapping, and AI counts.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    responses: {
      200: json(components.AdminInstitutionalOverviewResponse, 'Institutional operations overview'),
      ...errors([401, 403, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/admin/institutional/filings',
    tags: ['Admin Institutional'],
    operationId: 'adminInstitutionalFilingList',
    description:
      'Admin-only filing index filtered by Guru, state, reported quarter, or literal accession/CIK/name search.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { query: adminInstitutionalFilingListQuerySchema.clone() },
    responses: {
      200: json(components.AdminInstitutionalFilingListResponse, 'Filings and ingestion state'),
      ...errors([400, 401, 403, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/admin/institutional/filings/{id}',
    tags: ['Admin Institutional'],
    operationId: 'adminInstitutionalFilingDetail',
    description:
      'Admin-only filing inspector: documents, preserved raw artifacts, parsed rows with their mapping state, the effective snapshot and its amendment sources, and the prepared analytics row.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema.clone() }) },
    responses: {
      200: json(components.AdminInstitutionalFilingDetailResponse, 'Filing lineage'),
      ...errors([400, 401, 403, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/admin/gurus/{id}/sync',
    tags: ['Admin Institutional'],
    operationId: 'adminInstitutionalSync',
    description:
      'Admin-only. Brings the next SEC discovery check forward. Repeating it cannot stack jobs and never interrupts a held worker lease.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema.clone() }) },
    responses: {
      200: json(components.AdminInstitutionalJobResponse, 'Already queued or running'),
      202: json(components.AdminInstitutionalJobResponse, 'Discovery queued'),
      ...errors([400, 401, 403, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/admin/institutional/filings/{id}/reprocess',
    tags: ['Admin Institutional'],
    operationId: 'adminInstitutionalReprocess',
    description:
      'Admin-only. Returns one filing to the ingestion queue and reuses its preserved raw artifacts; parsed rows are replaced, never deleted without a replacement.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema.clone() }) },
    responses: {
      200: json(components.AdminInstitutionalJobResponse, 'Already queued'),
      202: json(components.AdminInstitutionalJobResponse, 'Reprocess queued'),
      ...errors([400, 401, 403, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/admin/gurus/{id}/rebuild',
    tags: ['Admin Institutional'],
    operationId: 'adminInstitutionalRebuild',
    description:
      'Admin-only. Requests one more effective-snapshot rebuild revision for a reported quarter, which republishes analytics and consensus downstream.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ id: serializedIdSchema.clone() }),
      body: jsonBody(adminInstitutionalRebuildRequestSchema.clone(), 'Reported quarter end'),
    },
    responses: {
      200: json(components.AdminInstitutionalJobResponse, 'Rebuild already pending'),
      202: json(components.AdminInstitutionalJobResponse, 'Rebuild queued'),
      ...errors([400, 401, 403, 404, 409, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/admin/institutional/diagnostics',
    tags: ['Admin Institutional'],
    operationId: 'adminInstitutionalDiagnostics',
    description:
      'Admin-only diagnostics download. It reports processing versions, scheduler state, queue depths, and per-manager counts, and redacts provider credentials, raw filing content, AI text, and user identities.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    responses: {
      200: json(components.AdminInstitutionalDiagnosticsResponse, 'Diagnostics export'),
      ...errors([401, 403, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/admin/institutional/securities',
    tags: ['Admin Institutional'],
    operationId: 'adminInstitutionalSecuritiesList',
    description:
      'Admin-only securities master search. Identity is independent of ticker; identifiers carry validity dates and source provenance.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { query: adminInstitutionalSecurityListQuerySchema.clone() },
    responses: {
      200: json(components.AdminInstitutionalSecurityListResponse, 'Securities and dated identifiers'),
      ...errors([400, 401, 403, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/admin/institutional/securities/{id}',
    tags: ['Admin Institutional'],
    operationId: 'adminInstitutionalSecurityGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema.clone() }) },
    responses: {
      200: json(
        components.AdminInstitutionalSecurityResponse,
        'Security master record and complete dated identifier history',
      ),
      ...errors([400, 401, 403, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/admin/institutional/securities',
    tags: ['Admin Institutional'],
    operationId: 'adminInstitutionalSecurityCreate',
    description:
      'Admin-only. Creates an independent security identity with a manually verified primary-source URL and exact dated CUSIP/FIGI/ticker identifiers, then starts a resumable mapping refresh job for matching historical filings.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      body: jsonBody(
        adminInstitutionalSecurityCreateRequestSchema.clone(),
        'Security master record and dated identifiers',
      ),
    },
    responses: {
      201: json(components.AdminInstitutionalSecurityCreateResponse, 'Created security and mapping refresh job state'),
      ...errors([400, 401, 403, 409, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/admin/institutional/mappings',
    tags: ['Admin Institutional'],
    operationId: 'adminInstitutionalMappingsList',
    description:
      'Admin-only exact-identifier mapping queue. Omitting status shows unresolved and ambiguous holdings; status=MANUAL_OVERRIDE shows prior audited decisions. Search can match the accession; an exact unique accession also returns filing coverage.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { query: adminInstitutionalMappingListQuerySchema.clone() },
    responses: {
      200: json(
        components.AdminInstitutionalMappingListResponse,
        'Holding resolutions, candidates, override audit and optional filing coverage',
      ),
      ...errors([400, 401, 403, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/admin/institutional/mappings/{holdingId}/override',
    tags: ['Admin Institutional'],
    operationId: 'adminInstitutionalMappingOverride',
    description:
      'Admin-only append-only manual mapping. Each correction supersedes the preceding override and preserves its actor, timestamp, evidence and reason.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ holdingId: serializedIdSchema.clone() }),
      body: jsonBody(
        adminInstitutionalMappingOverrideRequestSchema.clone(),
        'Security identity and manually verified source',
      ),
    },
    responses: {
      201: json(
        components.AdminInstitutionalMappingOverrideResponse,
        'Saved manual mapping and immutable override audit',
      ),
      ...errors([400, 401, 403, 404, 409, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/admin/institutional/mappings/refresh-jobs/{id}/run',
    tags: ['Admin Institutional'],
    operationId: 'adminInstitutionalMappingRefreshJobRun',
    description:
      'Admin-only resumable refresh of existing filings affected by a new exact security identifier. Processing is cursor-based, idempotent, bounded to 50 filings per call, and preserves manual overrides.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema.clone() }) },
    responses: {
      200: json(components.AdminInstitutionalMappingRefreshJobResponse, 'Current refresh job state and batch size'),
      ...errors([400, 401, 403, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/admin/institutional/securities/{id}/identity-events',
    tags: ['Admin Institutional'],
    operationId: 'adminInstitutionalIdentityEventsList',
    description:
      'Admin-only immutable corporate-action audit history; evidence URLs are manually verified issuer or SEC sources.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ id: serializedIdSchema.clone() }),
      query: adminInstitutionalIdentityEventListQuerySchema.clone(),
    },
    responses: {
      200: json(components.AdminInstitutionalIdentityEventListResponse, 'Identity events for the security'),
      ...errors([400, 401, 403, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/admin/institutional/securities/{id}/identity-events',
    tags: ['Admin Institutional'],
    operationId: 'adminInstitutionalIdentityEventCreate',
    description:
      'Admin-only append-only identity event. Ticker changes keep one security ID; splits and class continuity require conversion ratios; mergers and spin-offs remain non-comparable; delisting has no successor.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ id: serializedIdSchema.clone() }),
      body: jsonBody(
        adminInstitutionalIdentityEventCreateRequestSchema.clone(),
        'Corporate-action event with manually verified issuer or SEC source',
      ),
    },
    responses: {
      201: json(components.AdminInstitutionalIdentityEventResponse, 'Saved immutable identity event'),
      ...errors([400, 401, 403, 404, 409, 500]),
    },
  })
}
