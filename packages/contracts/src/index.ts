import { z } from 'zod'
import {
  ledgerTransactionInputSchema,
  ledgerTransactionResponseSchema,
  ledgerTransactionUpdateInputSchema,
} from './ledger.js'
import { calendarDateSchema, serializedIdSchema, utcInstantSchema } from './common.js'
import { alertDraftSchema, alertResponseSchema } from './alerts.js'
import { linkedTradePlanResponseSchema } from './trade-plan.js'
import { defaultWorkspacePageSchema } from './settings.js'

export {
  achievementContentSchema,
  writeAchievementSchema,
  achievementResponseSchema,
  achievementListSchema,
  deleteAchievementResponseSchema,
} from './achievements.js'
export type { AchievementResponse } from './achievements.js'

export {
  goalContentSchema,
  goalStatusSchema,
  writeGoalSchema,
  goalResponseSchema,
  goalListSchema,
  deleteGoalResponseSchema,
} from './goals.js'
export type { GoalResponse, GoalStatus } from './goals.js'

export {
  aiAnalysisSchema,
  aiAnalysisItemSchema,
  aiCapabilitiesSchema,
  aiConsentSchema,
  aiConsentUpdateSchema,
  aiDisciplineCheckSchema,
  aiReportCoverageSchema,
  aiReportCancelResponseSchema,
  aiReportDetailSchema,
  aiReportEvidenceLevelSchema,
  aiReportGenerateRequestSchema,
  aiReportListQuerySchema,
  aiReportListResponseSchema,
  aiReportMetricSchema,
  aiReportMutationResponseSchema,
  aiReportPeriodSchema,
  aiReportPreviewRequestSchema,
  aiReportPreviewSchema,
  aiReportSourceSchema,
  aiReportSourceStateSchema,
  aiReportSourceTypeSchema,
  aiReportStatusSchema,
  aiReportSummarySchema,
  aiReportTypeSchema,
  aiUsageSchema,
} from './ai-reports.js'
export type {
  AiAnalysis,
  AiAnalysisItem,
  AiCapabilities,
  AiReportCoverage,
  AiReportCancelResponse,
  AiReportDetail,
  AiReportGenerateRequest,
  AiReportMetric,
  AiReportPreview,
  AiReportPreviewRequest,
  AiReportSourceState,
  AiReportStatus,
  AiReportSummary,
  AiReportType,
} from './ai-reports.js'
export {
  aiAccessItemSchema,
  aiAccessListQuerySchema,
  aiAccessListResponseSchema,
  aiAccessUpdateSchema,
  aiAdminAuditEventSchema,
  aiAdminAuditQuerySchema,
  aiAdminAuditResponseSchema,
  aiAdminRuntimeStateSchema,
  aiAdminRuntimeUpdateSchema,
  aiAdminSettingsResponseSchema,
  aiAdminUsageItemSchema,
  aiAdminUsageQuerySchema,
  aiAdminUsageResponseSchema,
  aiConfigStatusSchema,
  aiPromptDraftSchema,
  aiPromptTypeSchema,
  aiPromptVersionSchema,
  aiProviderDraftSchema,
  aiProviderProtocolSchema,
  aiProviderPublishSchema,
  aiProviderSettingsSchema,
  aiProviderTestSchema,
  aiProviderTypeSchema,
  aiThinkingSchema,
} from './admin-ai.js'
export type {
  AiAccessItem,
  AiAdminRuntimeUpdate,
  AiPromptVersion,
  AiProviderDraft,
  AiProviderSettings,
} from './admin-ai.js'

export { calendarDateSchema, MAX_SERIALIZED_ID, serializedIdSchema, utcInstantSchema } from './common.js'
export * from './shared-prompts.js'
export {
  guruResearchQuerySchema,
  guruResearchHoldingSchema,
  guruResearchQuarterSchema,
  guruPortfolioResponseSchema,
  guruChangesResponseSchema,
  guruHistoryResponseSchema,
  guruPositionHistoryQuerySchema,
  guruPositionHistoryResponseSchema,
  guruFilingsResponseSchema,
  guruActivityQuerySchema,
  guruActivityResponseSchema,
} from './guru-research.js'
export type { GuruResearchQuery, GuruActivityQuery } from './guru-research.js'
export {
  guruConsensusPeriodSchema,
  guruStockConsensusSchema,
  guruSectorConsensusSchema,
  guruConsensusQuerySchema,
  guruStockRankingSchema,
  guruStocksQuerySchema,
  guruStocksExportQuerySchema,
  guruSectorsQuerySchema,
  guruConsensusResponseSchema,
  guruStocksResponseSchema,
  guruSectorsResponseSchema,
} from './guru-consensus.js'
export type { GuruConsensusQuery, GuruStocksQuery, GuruStocksExportQuery, GuruSectorsQuery } from './guru-consensus.js'
export {
  guruComparisonQuerySchema,
  guruComparisonManagerStatusSchema,
  guruComparisonManagerSchema,
  guruComparisonMemberSchema,
  guruComparisonPositionSchema,
  guruComparisonMoveSchema,
  guruComparisonOpposingActionSchema,
  guruComparisonResponseSchema,
} from './guru-comparison.js'
export type {
  GuruComparisonQuery,
  GuruComparisonManager,
  GuruComparisonPosition,
  GuruComparisonMove,
} from './guru-comparison.js'
export {
  stockGuruHistoryPointSchema,
  stockGuruHolderSchema,
  stockGuruSummarySchema,
  stockGuruResearchResponseSchema,
  stockGuruResearchQuerySchema,
} from './stock-gurus.js'
export type { StockGuruHistoryPoint, StockGuruHolder, StockGuruSummary, StockGuruResearchQuery } from './stock-gurus.js'
export {
  automaticTranslationAdmissionSchema,
  postAdminDetailSchema,
  postAdminListItemSchema,
  postAdminListQuerySchema,
  postAdminListResponseSchema,
  postAccessSchema,
  postBulkRequestSchema,
  postBulkResponseSchema,
  postCategorySchema,
  postDeleteResponseSchema,
  postListQuerySchema,
  postPublicDetailSchema,
  postPublicListItemSchema,
  postPublicListResponseSchema,
  postPublicMetadataSchema,
  postStatusSchema,
  postWriteRequestSchema,
} from './post.js'
export type {
  AutomaticTranslationAdmission,
  PostAccess,
  PostAdminDetail,
  PostAdminListResponse,
  PostPublicDetail,
  PostPublicListResponse,
  PostPublicMetadata,
  PostStatus,
  PostWriteRequest,
} from './post.js'
export {
  ARTICLE_TRANSLATION_BATCH_LIMIT,
  articleLocaleSchema,
  articleLocaleResolutionSchema,
  articleTranslationActionResponseSchema,
  articleTranslationBatchOutcomeSchema,
  articleTranslationBatchRequestSchema,
  articleTranslationBatchResponseSchema,
  articleTranslationStatesQuerySchema,
  articleTranslationStatesResponseSchema,
  articleTranslationAdminResponseSchema,
  articleTranslationAdminRowSchema,
  articleTranslationAiDefaultUpdateSchema,
  articleTranslationAiProviderSaveSchema,
  articleTranslationAiProviderSchema,
  articleTranslationAiProvidersResponseSchema,
  articleTranslationAiProviderUpdateSchema,
  articleTranslationEditRequestSchema,
  articleTranslationJobRequestSchema,
  articleTranslationJobResponseSchema,
  articleTranslationStatusSchema,
  translationJobStatusSchema,
  translationProviderSchema,
} from './article-translation.js'
export type {
  ArticleLocale,
  ArticleTranslationAdminResponse,
  ArticleTranslationAiProvider,
  ArticleTranslationEditRequest,
  ArticleTranslationJobRequest,
  TranslationProviderName,
} from './article-translation.js'
export {
  researchApproveRequestSchema,
  researchAssetTypeSchema,
  researchAttemptSchema,
  researchBarSchema,
  researchClaimSchema,
  researchDraftSchema,
  researchDraftSectionSchema,
  researchDispatchStatusSchema,
  researchEvidenceManifestSchema,
  researchEvidenceSchema,
  researchEvidenceCandidatesSchema,
  researchSourceAvailabilitySchema,
  researchSearchAvailabilitySchema,
  researchExecutionStatusSchema,
  researchGenerateRequestSchema,
  researchGenerateResponseSchema,
  researchHandoffRequestSchema,
  researchHandoffResponseSchema,
  researchImportArticleRevisionRequestSchema,
  researchInstrumentProfileSchema,
  researchMethodProfileSchema,
  researchMethodStatusSchema,
  researchPrepareRequestSchema,
  researchProviderSettingsSchema,
  researchProviderUpdateSchema,
  researchQaGateSchema,
  researchQaStatusSchema,
  researchQualitySchema,
  researchRevisionRequestSchema,
  researchRevisionSchema,
  researchReviewStatusSchema,
  researchRunDetailSchema,
  researchRunListQuerySchema,
  researchRunListResponseSchema,
  researchRunSummarySchema,
  researchRuntimeResponseSchema,
  researchRuntimeSchema,
  researchRuntimeUpdateSchema,
  researchSettingsResponseSchema,
  researchSourceRecordSchema,
  researchSearchResultSchema,
  researchSearchStatusSchema,
  researchSourceUseSchema,
} from './research-studio.js'
export type {
  ResearchAttempt,
  ResearchBar,
  ResearchClaim,
  ResearchDraft,
  ResearchEvidence,
  ResearchEvidenceManifest,
  ResearchGenerateRequest,
  ResearchHandoffRequest,
  ResearchImportArticleRevisionRequest,
  ResearchInstrumentProfile,
  ResearchMethodProfile,
  ResearchPrepareRequest,
  ResearchProviderSettings,
  ResearchQaGate,
  ResearchRevision,
  ResearchRevisionRequest,
  ResearchRunDetail,
  ResearchRunSummary,
  ResearchSourceRecord,
} from './research-studio.js'
export {
  adminDiaryListQuerySchema,
  adminDiaryListResponseSchema,
  adminDiarySchema,
  adminStatsResponseSchema,
  adminStatsSchema,
  adminUserDeleteResponseSchema,
  adminUserListItemSchema,
  adminUserListQuerySchema,
  adminUserListResponseSchema,
  adminUserRoleResponseSchema,
  adminUserRoleSchema,
  adminUserRoleUpdateRequestSchema,
} from './admin-users.js'
export type { AdminDiary, AdminStats, AdminUserListItem } from './admin-users.js'
export * from './admin-gurus.js'
export * from './gurus.js'
export * from './admin-institutional.js'
export * from './admin-institutional-operations.js'
export * from './guru-analysis.js'
export * from './guru-notifications.js'
export {
  accountEmailMutationResponseSchema,
  accountEmailRequestSchema,
  adminEmailRevisionRequestSchema,
  adminEmailSettingsResponseSchema,
  adminEmailSettingsSchema,
  adminEmailSettingsUpdateSchema,
  adminEmailTestRequestSchema,
  adminEmailTestResponseSchema,
  authCapabilitiesSchema,
  emailDeliveryHistoryItemSchema,
  emailDeliveryKindSchema,
  emailDeliveryStatusSchema,
  emailSecuritySchema,
  passwordResetCompleteRequestSchema,
  registrationCompleteRequestSchema,
} from './account-email.js'
export type {
  AdminEmailSettings,
  AdminEmailSettingsResponse,
  EmailDeliveryKind,
  EmailDeliveryHistoryItem,
} from './account-email.js'

export const errorCodes = [
  'AUTH_LOGIN_INVALID_CREDENTIALS',
  'AUTH_NO_REFRESH_TOKEN',
  'AUTH_TOKEN_EXPIRED',
  'AUTH_TOKEN_INVALID',
  'AUTH_TOKEN_NOT_FOUND',
  'AUTH_TOKEN_REVOKED',
  'AUTH_UNAUTHORIZED',
  'AUTH_FORBIDDEN',
  'ETF_NOT_FOUND',
  'ETF_ALREADY_IN_WATCHLIST',
  'AUTH_API_KEY_SCOPE_DENIED',
  'AUTH_RATE_LIMITED',
  'AUTH_EMAIL_SERVICE_DISABLED',
  'AUTH_EMAIL_VERIFICATION_REQUIRED',
  'AUTH_EMAIL_TOKEN_INVALID',
  'AUTH_EMAIL_TOKEN_EXPIRED',
  'CSRF_FAILED',
  'DIARY_NOT_FOUND',
  'DIARY_REVISION_CONFLICT',
  'ACHIEVEMENT_NOT_FOUND',
  'GOAL_NOT_FOUND',
  'ALERT_NOT_FOUND',
  'PRICE_ALERT_NOT_FOUND',
  'PRICE_ALERT_LIMIT_REACHED',
  'DISCIPLINE_NOT_FOUND',
  'DIARY_ALREADY_EXISTS',
  'TRADE_PLAN_NOT_FOUND',
  'WATCHLIST_ITEM_NOT_FOUND',
  'INVESTMENT_THESIS_NOT_FOUND',
  'INVESTMENT_THESIS_NOT_ACTIVE',
  'INVESTMENT_THESIS_REVISION_CONFLICT',
  'STOCK_NOTE_NOT_FOUND',
  'STOCK_NOTE_ACCESS_DENIED',
  'PARTNER_LINK_ACCESS_DENIED',
  'PARTNER_LINK_NOT_FOUND',
  'PARTNER_LINK_ALREADY_EXISTS',
  'PARTNER_LINK_PENDING',
  'USER_EMAIL_EXISTS',
  'ADMIN_EMAIL_CONFIG_CONFLICT',
  'ADMIN_EMAIL_TEST_REQUIRED',
  'ADMIN_EMAIL_ENCRYPTION_UNAVAILABLE',
  'ADMIN_EMAIL_SETTINGS_INVALID',
  'USER_NOT_FOUND',
  'USER_DELETE_RESTRICTED',
  'GURU_NOT_FOUND',
  'GURU_SLUG_CONFLICT',
  'GURU_CIK_CONFLICT',
  'GURU_ANALYSIS_UNAVAILABLE',
  'INSTITUTIONAL_IDENTITY_CONFLICT',
  'SYS_INTERNAL_ERROR',
  'ROTATION_BATCH_BUSY',
  'SYS_EXTERNAL_SERVICE_ERROR',
  'SYS_VALIDATION_ERROR',
  'SYS_NOT_FOUND',
  'BLOG_NOT_FOUND',
  'ARTICLE_TRANSLATION_NOT_FOUND',
  'ARTICLE_TRANSLATION_SOURCE_STALE',
  'ARTICLE_TRANSLATION_REVIEW_REQUIRED',
  'ARTICLE_TRANSLATION_NOT_PUBLISHED',
  'ARTICLE_TRANSLATION_PROVIDER_DISABLED',
  'ARTICLE_TRANSLATION_PRIVACY_RESTRICTED',
  'ARTICLE_TRANSLATION_JOB_NOT_FOUND',
  'ARTICLE_TRANSLATION_UNAVAILABLE',
  'SEC_CONFIG_MISSING',
  'SEC_VALIDATION_ERROR',
  'SEC_COMPANY_NOT_FOUND',
  'SEC_FILING_NOT_FOUND',
  'SEC_DOCUMENT_NOT_FOUND',
  'SEC_UPSTREAM_RATE_LIMITED',
  'SEC_UPSTREAM_UNAVAILABLE',
  'SEC_UPSTREAM_INVALID_RESPONSE',
  'SEC_QUEUE_FULL',
  'SEC_UNSAFE_REDIRECT',
  'SEC_FILE_TOO_LARGE',
  'SEC_PACKAGE_LIMIT_EXCEEDED',
  'SEC_RATE_LIMITED',
  'AI_REPORTS_DISABLED',
  'AI_NOT_CONFIGURED',
  'AI_ACCESS_DENIED',
  'AI_CONSENT_REQUIRED',
  'AI_CONFIG_CHANGED',
  'AI_PREVIEW_CHANGED',
  'AI_REPORT_NO_DATA',
  'AI_REPORT_CONTEXT_TOO_LARGE',
  'AI_REPORT_ALREADY_RUNNING',
  'AI_QUOTA_EXCEEDED',
  'AI_PROVIDER_RATE_LIMITED',
  'AI_PROVIDER_UNAVAILABLE',
  'AI_PROVIDER_TIMEOUT',
  'AI_PROVIDER_OUTCOME_UNKNOWN',
  'AI_UNSAFE_ENDPOINT',
  'AI_OUTPUT_INVALID',
  'AI_CANCELLED',
  'AI_PROMPT_INVALID',
  'AI_REPORT_INVALID_PERIOD',
  'AI_REPORT_FUTURE_PERIOD',
  'AI_REPORT_INVALID_TIMEZONE',
  'AI_INVALID_TIMEZONE',
  'AI_SOURCE_INVALIDATED',
  'AI_WORKER_UNAVAILABLE',
  'AI_IDEMPOTENCY_CONFLICT',
  'AI_ADMIN_REVISION_CONFLICT',
  'RESEARCH_DISABLED',
  'RESEARCH_GENERATION_DISABLED',
  'RESEARCH_NOT_FOUND',
  'RESEARCH_UNSUPPORTED_INSTRUMENT',
  'RESEARCH_METHOD_INCOMPLETE',
  'RESEARCH_EVIDENCE_INVALID',
  'RESEARCH_EVIDENCE_STALE',
  'RESEARCH_REVISION_CONFLICT',
  'RESEARCH_REVISION_NOT_APPROVED',
  'RESEARCH_QA_FAILED',
  'RESEARCH_IDEMPOTENCY_CONFLICT',
  'RESEARCH_PROVIDER_NOT_CONFIGURED',
  'RESEARCH_BUDGET_EXCEEDED',
  'RESEARCH_OUTCOME_UNKNOWN',
  'RESEARCH_ARTICLE_FRESHNESS',
  'RESEARCH_ARTICLE_NOT_APPROVED',
  'RESEARCH_ARTICLE_PROVENANCE',
  'RESEARCH_PROVIDER_ERROR',
  'RESEARCH_PROVIDER_UNAVAILABLE',
  'RESEARCH_PROVIDER_TIMEOUT',
  'RESEARCH_OUTPUT_INVALID',
  'RESEARCH_PRIVATE_DATA_SENTINEL',
  'RESEARCH_DISPATCH_NOT_AUTHORIZED',
  'RESEARCH_DISPATCH_EXPIRED',
  'RESEARCH_SOURCE_POLICY_BLOCKED',
  'RESEARCH_INPUT_TOO_LARGE',
  'RESEARCH_SYNTHETIC_NOT_ALLOWED',
] as const

export type ErrorCode = (typeof errorCodes)[number]

export const apiErrorResponseSchema = z
  .object({
    statusCode: z.number().int().min(400).max(599),
    statusMessage: z.string(),
    data: z
      .object({
        code: z.enum(errorCodes),
        details: z
          .array(
            z
              .object({
                field: z.string().optional(),
                message: z.string().optional(),
                value: z.unknown().optional(),
              })
              .strict(),
          )
          .nullable(),
        requestId: z.string().min(1),
      })
      .strict(),
  })
  .strict()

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

export {
  marketStateSchema,
  marketStateSnapshotQuerySchema,
  marketStateHistoryQuerySchema,
  marketStateSnapshotSchema,
  marketStateHistoryItemSchema,
  marketStateHistoryResponseSchema,
} from './market-state.js'
export type { MarketState, MarketStateSnapshot, MarketStateHistoryItem } from './market-state.js'
export {
  secAmendmentFilterSchema,
  secApiResponseSchema,
  secBatchModeSchema,
  secBatchQuerySchema,
  secCacheMetaSchema,
  secCacheStatusSchema,
  secCompanySchema,
  secCompanySearchQuerySchema,
  secCompanySearchResultSchema,
  secDocumentClassSchema,
  secFilingDetailSchema,
  secFilingDocumentSchema,
  secFilingListQuerySchema,
  secFilingPageSchema,
  secFilingSummarySchema,
  secPackageIncludeSchema,
} from './sec-filings.js'
export type {
  SecAmendmentFilter,
  SecBatchMode,
  SecCacheMeta,
  SecCacheStatus,
  SecCompany,
  SecCompanySearchResult,
  SecDocumentClass,
  SecFilingDetail,
  SecFilingDocument,
  SecFilingFilters,
  SecFilingPage,
  SecFilingSummary,
  SecProviderErrorCode,
} from './sec-filings.js'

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

const diaryTagsSchema = z
  .array(z.string().trim().min(1).max(100))
  .max(50)
  .transform(tags => [...new Set(tags)])
const nullableDiaryTextSchema = z.string().max(10_000).nullable().optional()
export const diaryAlertInputSchema = alertDraftSchema.extend({ id: serializedIdSchema.optional() }).strict()
export const MAX_DIARY_STOCK_SYMBOLS = 10
const diaryWriteFields = {
  alerts: z.array(diaryAlertInputSchema).max(50).optional(),
  title: z.string().trim().min(1).max(500),
  content: z.string().min(1).max(500_000),
  tags: diaryTagsSchema.optional(),
  date: calendarDateSchema.optional(),
  thesis: nullableDiaryTextSchema,
  risk: nullableDiaryTextSchema,
  execution: nullableDiaryTextSchema,
  reviewDueAt: utcInstantSchema.nullable().optional(),
  stockSymbols: z
    .array(
      z
        .string()
        .trim()
        .min(1)
        .max(20)
        .transform(value => value.toUpperCase())
        .pipe(z.string().regex(/^[A-Z0-9][A-Z0-9. -]*$/)),
    )
    .max(20)
    .transform(values => [...new Set(values)])
    .pipe(z.array(z.string()).max(MAX_DIARY_STOCK_SYMBOLS))
    .optional(),
}

export const createDiaryRequestSchema = z
  .object({
    ...diaryWriteFields,
    transactions: z.array(ledgerTransactionInputSchema).max(100).optional(),
    appendToToday: z.boolean().optional(),
  })
  .strict()
const updateDiaryFields = {
  ...diaryWriteFields,
  expectedRevision: z.number().int().positive().optional(),
  transactions: z
    .array(ledgerTransactionUpdateInputSchema)
    .max(100)
    .superRefine((rows, context) => {
      const seen = new Set<string>()
      rows.forEach((row, index) => {
        if (row.id === undefined) return
        if (seen.has(row.id))
          context.addIssue({
            code: 'custom',
            path: [index, 'id'],
            message: 'Transaction id must not be duplicated',
          })
        seen.add(row.id)
      })
    })
    .optional(),
}
/** Existing /api replacement input remains compatible with clients that do not send a revision. */
export const updateDiaryRequestSchema = z.object(updateDiaryFields).strict()
/** Versioned replacement requires optimistic concurrency. */
export const updateDiaryV2RequestSchema = updateDiaryRequestSchema
  .extend({
    expectedRevision: z.number().int().positive(),
  })
  .strict()
export const deleteDiaryResponseSchema = z.object({ success: z.literal(true) }).strict()

export const diaryResponseSchema = z
  .object({
    id: serializedIdSchema,
    revision: z.number().int().positive(),
    userId: serializedIdSchema,
    title: z.string(),
    content: z.string().nullable(),
    tags: z.array(z.string()),
    tagsString: z.string().nullable(),
    createdVia: z.enum(['WEB', 'API_KEY', 'TELEGRAM_BOT']),
    createdByLabel: z.string().nullable(),
    date: calendarDateSchema,
    createdAt: utcInstantSchema,
    updatedAt: utcInstantSchema,
    transactions: z.array(ledgerTransactionResponseSchema).optional(),
    alerts: z.array(alertResponseSchema).optional(),
    tradePlans: z.array(linkedTradePlanResponseSchema).optional(),
    tradePlanSummary: z
      .object({
        total: z.number().int().nonnegative(),
        statuses: z.array(
          z
            .object({
              status: z.enum(['draft', 'active', 'closed', 'cancelled']),
              count: z.number().int().positive(),
            })
            .strict(),
        ),
      })
      .strict()
      .optional(),
    thesis: z.string().nullable().optional(),
    risk: z.string().nullable().optional(),
    execution: z.string().nullable().optional(),
    reviewDueAt: utcInstantSchema.nullable().optional(),
    reviewStatus: z.enum(['none', 'pending', 'reviewed']).nullable().optional(),
    reviewedAt: utcInstantSchema.nullable().optional(),
    reviewOutcome: z.enum(['INTACT', 'PARTIAL', 'INVALIDATED', 'UNCLEAR']).nullable().optional(),
    reviewSummary: z.string().nullable().optional(),
    reviewLearning: z.string().nullable().optional(),
    reviewAdjustment: z.string().nullable().optional(),
    stockSymbols: z.array(z.string()),
  })
  .strict()

export const diaryByDateQuerySchema = z.object({ date: calendarDateSchema }).strict()
export const diaryByDateResponseSchema = diaryResponseSchema.nullable()

export type AuthUser = z.infer<typeof authUserSchema>
export type LoginRequest = z.infer<typeof loginRequestSchema>
export type RegisterRequest = z.infer<typeof registerRequestSchema>
export type NativeLoginRequest = z.infer<typeof nativeLoginRequestSchema>
export type NativeTokenPair = z.infer<typeof nativeTokenPairSchema>
export type NativeSession = NativeTokenPair
export type ChangePasswordRequest = z.infer<typeof changePasswordRequestSchema>
export type CreateDiaryRequest = z.infer<typeof createDiaryRequestSchema>
export type UpdateDiaryRequest = z.infer<typeof updateDiaryRequestSchema>
export type UpdateDiaryV2Request = z.infer<typeof updateDiaryV2RequestSchema>
export type DiaryResponse = z.infer<typeof diaryResponseSchema>
export type ApiErrorResponse = z.infer<typeof apiErrorResponseSchema>

export {
  DIARY_SAVED_VIEW_MAX,
  DIARY_SAVED_VIEW_VERSION,
  diarySavedViewQuerySchema,
  diarySavedViewCreateRequestSchema,
  diarySavedViewUpdateRequestSchema,
  diarySavedViewSchema,
  diarySavedViewListResponseSchema,
  diarySavedViewDeleteResponseSchema,
} from './diary-saved-view.js'
export type { DiarySavedView, DiarySavedViewQuery } from './diary-saved-view.js'
export {
  DIARY_EXPORT_MAX_ENTRIES,
  TRADE_IMPORT_MAX_ROWS,
  diaryExportQuerySchema,
  tradeImportRowSchema,
  tradeImportRequestSchema,
  tradeImportResponseSchema,
} from './export-import.js'
export type { DiaryExportQuery, TradeImportRow, TradeImportRequest, TradeImportResponse } from './export-import.js'
