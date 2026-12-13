import { z } from 'zod'
import { json, jsonBody, errorResponses } from './helpers.js'
import {
  sharedPromptActionSchema,
  sharedPromptKeySchema,
  sharedPromptPlaygroundSchema,
  sharedPromptSaveSchema,
  sharedPromptVersionSchema,
} from '../shared-prompts.js'
import type { OpenApiContext } from './types.js'

export function registerAdminAiOpenApi({ registry, components, errorSchema }: OpenApiContext) {
  const errors = (statuses: number[]) => errorResponses(statuses, errorSchema)

  registry.registerPath({
    method: 'get',
    path: '/api/admin/ai/prompt-registry',
    tags: ['AI administration'],
    operationId: 'sharedPromptRegistryList',
    description: 'Admin-only immutable system defaults and versioned database overrides for supported AI modules.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    responses: {
      200: json(components.SharedPromptListResponse, 'Prompt defaults and override versions'),
      ...errors([401, 403, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/admin/ai/prompt-registry/{key}/versions',
    tags: ['AI administration'],
    operationId: 'sharedPromptVersionSave',
    description:
      'Admin-only immutable new prompt version. Variables and immutable guardrails are validated by the server.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ key: sharedPromptKeySchema.clone() }),
      body: jsonBody(sharedPromptSaveSchema.clone(), 'Versioned prompt template'),
    },
    responses: {
      200: json(components.SharedPromptVersionResponse, 'Saved prompt version'),
      ...errors([400, 401, 403, 409, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/admin/ai/prompt-registry/{key}/actions',
    tags: ['AI administration'],
    operationId: 'sharedPromptVersionAction',
    description:
      'Admin-only create, duplicate, activate, rollback, archive, or disable an override using optimistic revision checks.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ key: sharedPromptKeySchema.clone() }),
      body: jsonBody(sharedPromptActionSchema.clone(), 'Prompt lifecycle action'),
    },
    responses: {
      200: json(sharedPromptVersionSchema.nullable(), 'Updated active version or empty override state'),
      ...errors([400, 401, 403, 404, 409, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/admin/ai/prompt-registry/{key}/audit',
    tags: ['AI administration'],
    operationId: 'sharedPromptAuditList',
    description: 'Admin-only immutable audit events for prompt changes, activation, rollback, archive, and tests.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ key: sharedPromptKeySchema.clone() }) },
    responses: {
      200: json(components.SharedPromptAuditResponse, 'Prompt lifecycle audit history'),
      ...errors([400, 401, 403, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/admin/ai/prompt-registry/{key}/playground',
    tags: ['AI administration'],
    operationId: 'sharedPromptPlayground',
    description:
      'Admin-only rendered prompt preview or quota-accounted synthetic test. The response marks test usage separately from production.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ key: sharedPromptKeySchema.clone() }),
      body: jsonBody(sharedPromptPlaygroundSchema.clone(), 'Prompt preview or test'),
    },
    responses: {
      200: json(components.SharedPromptPlaygroundResponse, 'Rendered prompts and validation/test output'),
      ...errors([400, 401, 403, 404, 409, 429, 500, 502, 503]),
    },
  })
}
