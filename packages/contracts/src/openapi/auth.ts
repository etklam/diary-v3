import { z } from 'zod'
import { json, jsonBody, errorResponses } from './helpers.js'
import {
  adminDiaryListQuerySchema,
  adminUserListQuerySchema,
  adminUserRoleUpdateRequestSchema,
} from '../admin-users.js'
import { apiKeyCreateResponseSchema, apiKeyListResponseSchema, createApiKeySchema } from '../api-keys.js'
import { serializedIdSchema } from '../common.js'
import type { OpenApiContext } from './types.js'

export function registerAuthOpenApi({ registry, components, errorSchema }: OpenApiContext) {
  const errors = (statuses: number[]) => errorResponses(statuses, errorSchema)

  registry.registerPath({
    method: 'post',
    path: '/api/auth/register',
    tags: ['Auth'],
    operationId: 'authRegister',
    request: { body: { required: true, content: { 'application/json': { schema: components.RegisterRequest } } } },
    responses: { 200: json(components.RegisterResponse, 'Account created'), ...errors([400, 409, 429, 500]) },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/auth/capabilities',
    tags: ['Auth'],
    operationId: 'authCapabilities',
    responses: {
      200: json(components.AuthCapabilities, 'Public registration and password recovery capabilities'),
      ...errors([500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/auth/registration/request',
    tags: ['Auth'],
    operationId: 'authRegistrationRequest',
    request: { body: jsonBody(components.AccountEmailRequest, 'Request registration verification') },
    responses: {
      200: json(components.AccountEmailMutationResponse, 'Generic registration email request accepted'),
      ...errors([400, 401, 429, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/auth/registration/complete',
    tags: ['Auth'],
    operationId: 'authRegistrationComplete',
    request: { body: jsonBody(components.RegistrationCompleteRequest, 'Complete email-verified registration') },
    responses: {
      200: json(components.AccountEmailMutationResponse, 'Account created'),
      ...errors([400, 401, 409, 429, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/auth/password-reset/request',
    tags: ['Auth'],
    operationId: 'authPasswordResetRequest',
    request: { body: jsonBody(components.AccountEmailRequest, 'Request password reset') },
    responses: {
      200: json(components.AccountEmailMutationResponse, 'Generic password reset email request accepted'),
      ...errors([400, 401, 429, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/auth/password-reset/complete',
    tags: ['Auth'],
    operationId: 'authPasswordResetComplete',
    request: { body: jsonBody(components.PasswordResetCompleteRequest, 'Complete password reset') },
    responses: {
      200: json(components.AccountEmailMutationResponse, 'Password changed and sessions ended'),
      ...errors([400, 401, 409, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/auth/login',
    tags: ['Auth'],
    operationId: 'authLogin',
    request: { body: { required: true, content: { 'application/json': { schema: components.LoginRequest } } } },
    responses: { 200: json(components.AuthUserResponse, 'Browser session created'), ...errors([400, 401, 429, 500]) },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/auth/refresh',
    tags: ['Auth'],
    operationId: 'authRefresh',
    security: [{ refreshTokenCookie: [] }],
    responses: { 200: json(components.AuthMutationResponse, 'Browser access token refreshed'), ...errors([401, 500]) },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/auth/logout',
    tags: ['Auth'],
    operationId: 'authLogout',
    security: [{ refreshTokenCookie: [] }, {}],
    responses: { 200: json(components.AuthMutationResponse, 'Current browser session ended'), ...errors([401, 500]) },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/auth/logout-all',
    tags: ['Auth'],
    operationId: 'authLogoutAll',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    responses: { 200: json(components.AuthMutationResponse, 'Every session ended'), ...errors([401, 403, 404, 500]) },
  })

  registry.registerPath({
    method: 'put',
    path: '/api/user/password',
    tags: ['Auth'],
    operationId: 'userChangePassword',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      body: { required: true, content: { 'application/json': { schema: components.ChangePasswordRequest } } },
    },
    responses: {
      200: json(components.ChangePasswordResponse, 'Password changed and sessions ended'),
      ...errors([400, 401, 403, 404, 429, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/user/settings',
    tags: ['Users'],
    operationId: 'userSettingsGet',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    responses: { 200: json(components.UserSettingsResponse, 'Current user settings'), ...errors([401, 404, 500]) },
  })

  registry.registerPath({
    method: 'put',
    path: '/api/user/settings',
    tags: ['Users'],
    operationId: 'userSettingsUpdate',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { body: { required: true, content: { 'application/json': { schema: components.UpdateUserSettings } } } },
    responses: {
      200: json(components.UserSettingsResponse, 'User settings updated'),
      ...errors([400, 401, 403, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/auth/me',
    tags: ['Auth'],
    operationId: 'authMe',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    responses: { 200: json(components.AuthUserResponse, 'Current user'), ...errors([401, 500]) },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/auth/native/login',
    tags: ['Auth'],
    operationId: 'nativeLogin',
    request: { body: { required: true, content: { 'application/json': { schema: components.NativeLoginRequest } } } },
    responses: { 200: json(components.NativeAuthResponse, 'Native session created'), ...errors([400, 401, 429, 500]) },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/auth/native/refresh',
    tags: ['Auth'],
    operationId: 'nativeRefresh',
    request: { body: { required: true, content: { 'application/json': { schema: components.NativeRefreshRequest } } } },
    responses: {
      200: json(components.NativeAuthResponse, 'Native session refreshed'),
      ...errors([400, 401, 429, 500]),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/auth/native/logout',
    tags: ['Auth'],
    operationId: 'nativeLogout',
    request: { body: { required: true, content: { 'application/json': { schema: components.NativeRefreshRequest } } } },
    responses: { 200: json(components.AuthMutationResponse, 'Native session revoked'), ...errors([400, 500]) },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/api-keys',
    tags: ['API Keys'],
    operationId: 'apiKeysList',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    responses: { 200: json(apiKeyListResponseSchema, 'Credential summaries without secrets'), ...errors([401, 500]) },
  })

  registry.registerPath({
    method: 'post',
    path: '/api/api-keys',
    tags: ['API Keys'],
    operationId: 'apiKeyCreate',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { body: jsonBody(createApiKeySchema, 'Key label and scope') },
    responses: { 200: json(apiKeyCreateResponseSchema, 'Secret returned once'), ...errors([400, 401, 403, 429, 500]) },
  })

  registry.registerPath({
    method: 'delete',
    path: '/api/api-keys/{id}',
    tags: ['API Keys'],
    operationId: 'apiKeyRevoke',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema }) },
    responses: { 200: json(components.DeleteResponse, 'Key revoked'), ...errors([400, 401, 403, 404, 500]) },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/admin/users',
    tags: ['Admin Users'],
    operationId: 'adminUsersList',
    description: 'Admin session required. Search is a case-insensitive email/name substring.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { query: adminUserListQuerySchema.clone() },
    responses: {
      200: json(components.AdminUserListResponse, 'Paginated admin user list'),
      ...errors([400, 401, 403, 500]),
    },
  })

  registry.registerPath({
    method: 'put',
    path: '/api/admin/users/{id}/role',
    tags: ['Admin Users'],
    operationId: 'adminUserRoleUpdate',
    description: 'Admin session required. Administrators cannot modify their own role.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: {
      params: z.object({ id: serializedIdSchema.clone() }),
      body: jsonBody(adminUserRoleUpdateRequestSchema.clone(), 'User role'),
    },
    responses: {
      200: json(components.AdminUserRoleResponse, 'Updated user role'),
      ...errors([400, 401, 403, 404, 500]),
    },
  })

  registry.registerPath({
    method: 'delete',
    path: '/api/admin/users/{id}',
    tags: ['Admin Users'],
    operationId: 'adminUserDelete',
    description:
      'Admin session required. Administrators cannot delete themselves; dependent data is deleted with the account.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { params: z.object({ id: serializedIdSchema.clone() }) },
    responses: { 200: json(components.AdminUserDeleteResponse, 'Deleted user'), ...errors([400, 401, 403, 404, 500]) },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/admin/diaries',
    tags: ['Admin Users'],
    operationId: 'adminDiariesList',
    description: 'Admin session required. Review outcome and reflection text are owner-private and omitted.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    request: { query: adminDiaryListQuerySchema.clone() },
    responses: {
      200: json(components.AdminDiaryListResponse, 'Paginated admin Diary list'),
      ...errors([400, 401, 403, 500]),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/api/admin/stats',
    tags: ['Admin Users'],
    operationId: 'adminStats',
    description: 'Admin session required. Recent Diary projections omit owner-private Review text.',
    security: [{ accessTokenCookie: [] }, { bearerAuth: [] }],
    responses: {
      200: json(components.AdminStatsResponse, 'Admin system counts and recent activity'),
      ...errors([401, 403, 500]),
    },
  })
}
