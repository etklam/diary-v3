import { z } from 'zod'
import { serializedIdSchema, utcInstantSchema } from './common.js'
import { defaultWorkspacePageSchema } from './settings.js'

export const authUserSchema = z
  .object({
    id: serializedIdSchema,
    email: z.email(),
    name: z.string().nullable(),
    role: z.enum(['USER', 'ADMIN']),
    expectedMonthlyTrades: z.number().int().nonnegative(),
    expectedProfit: z.string(),
    expectedAvgHolding: z.string(),
    timezone: z.string().min(1),
    // Included so a client can route straight to the chosen workspace after
    // sign-in instead of waiting on a second settings request.
    defaultWorkspacePage: defaultWorkspacePageSchema,
  })
  .strict()

// bcrypt only consumes the first 72 UTF-8 bytes; rejecting longer input avoids
// two visibly different passwords authenticating as the same credential.
const bcryptPasswordSchema = z
  .string()
  .max(72)
  .refine(value => new TextEncoder().encode(value).length <= 72, 'Password must be at most 72 UTF-8 bytes')

export const loginRequestSchema = z
  .object({
    email: z.email(),
    password: bcryptPasswordSchema.min(1),
  })
  .strict()

export const registerRequestSchema = z
  .object({
    email: z.email(),
    password: bcryptPasswordSchema.min(8),
    name: z.string().optional(),
  })
  .strict()

export const authUserResponseSchema = z
  .object({
    ok: z.literal(true),
    data: authUserSchema,
  })
  .strict()

export const registerResponseSchema = z
  .object({
    success: z.literal(true),
    user: z
      .object({
        id: serializedIdSchema,
        email: z.email(),
        name: z.string().nullable(),
        role: z.enum(['USER', 'ADMIN']),
        expectedMonthlyTrades: z.number().int().nonnegative(),
        expectedProfit: z.string(),
        expectedAvgHolding: z.string(),
        createdAt: utcInstantSchema,
      })
      .strict(),
  })
  .strict()

export const nativeLoginRequestSchema = z
  .object({
    email: z.email(),
    password: bcryptPasswordSchema.min(1),
    deviceName: z.string().trim().min(1).max(100).optional(),
  })
  .strict()

export const nativeRefreshRequestSchema = z
  .object({
    refreshToken: z.string().min(1),
  })
  .strict()

export const nativeLogoutRequestSchema = nativeRefreshRequestSchema

export const nativeTokenPairSchema = z
  .object({
    accessToken: z.string().min(1),
    refreshToken: z.string().min(1),
    accessTokenExpiresAt: utcInstantSchema,
    refreshTokenExpiresAt: utcInstantSchema,
    user: authUserSchema,
  })
  .strict()

export const nativeAuthResponseSchema = z
  .object({
    ok: z.literal(true),
    data: nativeTokenPairSchema,
  })
  .strict()

export const nativeSessionResponseSchema = nativeAuthResponseSchema
export const authMutationResponseSchema = z.object({ ok: z.literal(true) }).strict()

export const changePasswordRequestSchema = z
  .object({
    currentPassword: bcryptPasswordSchema.min(1),
    newPassword: bcryptPasswordSchema.min(8),
  })
  .strict()

export const CHANGE_PASSWORD_SESSION_RETAINED = 'Password changed successfully. Other devices were signed out.'
export const CHANGE_PASSWORD_SIGN_IN_AGAIN = 'Password changed successfully. Please login again.'

export const changePasswordResponseSchema = z
  .object({
    success: z.literal(true),
    /** True when this device kept a valid session; every other device did not. */
    sessionRetained: z.boolean(),
    message: z.enum([CHANGE_PASSWORD_SESSION_RETAINED, CHANGE_PASSWORD_SIGN_IN_AGAIN]),
  })
  .strict()

export type AuthUser = z.infer<typeof authUserSchema>
export type LoginRequest = z.infer<typeof loginRequestSchema>
export type RegisterRequest = z.infer<typeof registerRequestSchema>
export type NativeLoginRequest = z.infer<typeof nativeLoginRequestSchema>
export type NativeTokenPair = z.infer<typeof nativeTokenPairSchema>
export type NativeSession = NativeTokenPair
export type ChangePasswordRequest = z.infer<typeof changePasswordRequestSchema>
