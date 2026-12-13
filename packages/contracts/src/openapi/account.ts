import { json, jsonBody, errorResponses } from './helpers.js'
import type { OpenApiContext } from './types.js'

export function registerAccountOpenApi({ registry, components, errorSchema }: OpenApiContext) {
  const errors = (statuses: number[]) => errorResponses(statuses, errorSchema)

  registry.registerPath({
    method: 'get',
    path: '/api/admin/email-settings',
    tags: ['Admin mail'],
    operationId: 'adminEmailSettingsGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    responses: {
      200: json(
        components.AdminEmailSettingsResponse,
        'SMTP configuration without secrets and recent delivery history',
      ),
      ...errors([401, 403, 500]),
    },
  })

  registry.registerPath({
    method: 'put',
    path: '/api/admin/email-settings',
    tags: ['Admin mail'],
    operationId: 'adminEmailSettingsUpdate',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { body: jsonBody(components.AdminEmailSettingsUpdate, 'Save SMTP settings using the expected revision') },
    responses: {
      200: json(components.AdminEmailSettingsResponse, 'Saved SMTP settings'),
      ...errors([400, 401, 403, 409, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/admin/email-settings/test',
    tags: ['Admin mail'],
    operationId: 'adminEmailSettingsTest',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { body: jsonBody(components.AdminEmailTestRequest, 'Test the saved SMTP revision with a fixed message') },
    responses: {
      200: json(components.AdminEmailTestResponse, 'SMTP test outcome'),
      ...errors([400, 401, 403, 409, 500]),
    },
  })

  for (const action of ['enable', 'disable', 'clear'] as const)
    registry.registerPath({
      method: 'post',
      path: `/api/admin/email-settings/${action}`,
      tags: ['Admin mail'],
      operationId: `adminEmailSettings${action[0]!.toUpperCase()}${action.slice(1)}`,
      security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
      request: { body: jsonBody(components.AdminEmailRevisionRequest, 'Apply action at expected settings revision') },
      responses: {
        200: json(components.AdminEmailSettingsResponse, `SMTP settings ${action}d`),
        ...errors([400, 401, 403, 409, 500]),
      },
    })
}
