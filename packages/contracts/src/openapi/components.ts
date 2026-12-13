import { OpenAPIRegistry, extendZodWithOpenApi, zodToOpenAPIRegistry } from '@asteasolutions/zod-to-openapi'
import { z } from 'zod'
import {
  accountEmailMutationResponseSchema,
  accountEmailRequestSchema,
  adminEmailRevisionRequestSchema,
  adminEmailSettingsResponseSchema,
  adminEmailSettingsUpdateSchema,
  adminEmailTestRequestSchema,
  adminEmailTestResponseSchema,
  authCapabilitiesSchema,
  passwordResetCompleteRequestSchema,
  registrationCompleteRequestSchema,
} from '../account-email.js'
import { activityTimelineResponseSchema } from '../activity-timeline.js'
import { adminGuruListResponseSchema, adminGuruResponseSchema } from '../admin-gurus.js'
import {
  adminInstitutionalDiagnosticsResponseSchema,
  adminInstitutionalFilingDetailResponseSchema,
  adminInstitutionalFilingListResponseSchema,
  adminInstitutionalJobResponseSchema,
  adminInstitutionalOverviewResponseSchema,
} from '../admin-institutional-operations.js'
import {
  adminInstitutionalIdentityEventListResponseSchema,
  adminInstitutionalIdentityEventResponseSchema,
  adminInstitutionalMappingListResponseSchema,
  adminInstitutionalMappingOverrideResponseSchema,
  adminInstitutionalMappingRefreshJobResponseSchema,
  adminInstitutionalSecurityCreateResponseSchema,
  adminInstitutionalSecurityListResponseSchema,
  adminInstitutionalSecurityResponseSchema,
} from '../admin-institutional.js'
import {
  adminDiaryListResponseSchema,
  adminStatsResponseSchema,
  adminUserDeleteResponseSchema,
  adminUserListResponseSchema,
  adminUserRoleResponseSchema,
} from '../admin-users.js'
import {
  articleTranslationActionResponseSchema,
  articleTranslationAdminResponseSchema,
  articleTranslationAiDefaultUpdateSchema,
  articleTranslationAiProviderSaveSchema,
  articleTranslationAiProviderSchema,
  articleTranslationAiProviderUpdateSchema,
  articleTranslationAiProvidersResponseSchema,
  articleTranslationBatchRequestSchema,
  articleTranslationBatchResponseSchema,
  articleTranslationEditRequestSchema,
  articleTranslationJobRequestSchema,
  articleTranslationJobResponseSchema,
  articleTranslationStatesResponseSchema,
} from '../article-translation.js'
import {
  authMutationResponseSchema,
  authUserResponseSchema,
  changePasswordRequestSchema,
  changePasswordResponseSchema,
  loginRequestSchema,
  nativeAuthResponseSchema,
  nativeLoginRequestSchema,
  nativeRefreshRequestSchema,
  registerRequestSchema,
  registerResponseSchema,
} from '../auth.js'
import { holidayResponseSchema } from '../calendar.js'
import { diaryActivityResponseSchema } from '../diary-activity.js'
import { diaryListResponseSchema } from '../diary-list.js'
import {
  diarySavedViewDeleteResponseSchema,
  diarySavedViewListResponseSchema,
  diarySavedViewSchema,
} from '../diary-saved-view.js'
import { diarySummaryListResponseSchema } from '../diary-summary.js'
import { recentDiaryTagsResponseSchema } from '../diary-tags.js'
import { deleteResponseSchema } from '../common.js'
import {
  createDiaryRequestSchema,
  deleteDiaryResponseSchema,
  diaryByDateResponseSchema,
  diaryResponseSchema,
  updateDiaryRequestSchema,
  updateDiaryV2RequestSchema,
} from '../diary.js'
import { apiErrorResponseSchema } from '../errors.js'
import { stockTimelineRecordSchema } from '../evidence.js'
import { tradeImportRequestSchema, tradeImportResponseSchema } from '../export-import.js'
import {
  adminGuruAnalysisListResponseSchema,
  adminGuruAnalysisResponseSchema,
  guruAnalysisResponseSchema,
} from '../guru-analysis.js'
import { guruComparisonResponseSchema } from '../guru-comparison.js'
import {
  diaryGuruSnapshotListResponseSchema,
  diaryGuruSnapshotResponseSchema,
  guruNotificationListResponseSchema,
  guruNotificationPreferencesResponseSchema,
  guruNotificationReadResponseSchema,
  guruStockWatchResponseSchema,
} from '../guru-notifications.js'
import {
  guruActivityResponseSchema,
  guruChangesResponseSchema,
  guruFilingsResponseSchema,
  guruHistoryResponseSchema,
  guruPortfolioResponseSchema,
  guruPositionHistoryResponseSchema,
} from '../guru-research.js'
import { guruDirectoryResponseSchema, guruFollowResponseSchema, guruOverviewResponseSchema } from '../gurus.js'
import { holdingsResponseSchema, recentClosedTradesResponseSchema, recentStrategiesResponseSchema } from '../ledger.js'
import { marketStateHistoryResponseSchema, marketStateSnapshotSchema } from '../market-state.js'
import { marketHistoricalSchema, marketOhlcvSchema, marketQuoteSchema, spxSessionSummarySchema } from '../market.js'
import { portfolioValuationResponseSchema } from '../portfolio.js'
import {
  postAdminDetailSchema,
  postAdminListResponseSchema,
  postBulkRequestSchema,
  postBulkResponseSchema,
  postDeleteResponseSchema,
  postPublicDetailSchema,
  postPublicListResponseSchema,
  postPublicMetadataSchema,
  postWriteRequestSchema,
} from '../post.js'
import { diaryReviewResponseSchema, structuredReviewInputSchema } from '../review.js'
import {
  secApiResponseSchema,
  secCompanySearchResultSchema,
  secFilingDetailSchema,
  secFilingPageSchema,
} from '../sec-filings.js'
import { updateUserSettingsSchema, userSettingsResponseSchema } from '../settings.js'
import {
  sharedPromptAuditSchema,
  sharedPromptListSchema,
  sharedPromptPlaygroundResponseSchema,
  sharedPromptVersionSchema,
} from '../shared-prompts.js'
import { stockGuruResearchResponseSchema } from '../stock-gurus.js'
import { stockNoteResponseSchema } from '../stock-note.js'
import {
  tradePlanExecutionBaselineHistoryResponseSchema,
  tradePlanExecutionCandidatesResponseSchema,
  tradePlanExecutionComparisonSchema,
} from '../trade-plan-execution.js'
import {
  deleteTradePlanResponseSchema,
  tradePlanInputSchema,
  tradePlanListResponseSchema,
  tradePlanResponseSchema,
  tradePlanUpdateSchema,
} from '../trade-plan.js'
import {
  stockWatchlistMutationResponseSchema,
  stockWatchlistReorderResponseSchema,
  stockWatchlistResponseSchema,
} from '../watchlist.js'
import * as m_account_email from '../account-email.js'
import * as m_achievements from '../achievements.js'
import * as m_activity_timeline from '../activity-timeline.js'
import * as m_admin_ai from '../admin-ai.js'
import * as m_admin_gurus from '../admin-gurus.js'
import * as m_admin_institutional_operations from '../admin-institutional-operations.js'
import * as m_admin_institutional from '../admin-institutional.js'
import * as m_admin_users from '../admin-users.js'
import * as m_ai_reports from '../ai-reports.js'
import * as m_alerts from '../alerts.js'
import * as m_api_keys from '../api-keys.js'
import * as m_article_translation from '../article-translation.js'
import * as m_auth from '../auth.js'
import * as m_calendar from '../calendar.js'
import * as m_common from '../common.js'
import * as m_company_hub from '../company-hub.js'
import * as m_diary_activity from '../diary-activity.js'
import * as m_diary_list from '../diary-list.js'
import * as m_diary_saved_view from '../diary-saved-view.js'
import * as m_diary_summary from '../diary-summary.js'
import * as m_diary_tags from '../diary-tags.js'
import * as m_diary from '../diary.js'
import * as m_discipline_share from '../discipline-share.js'
import * as m_discipline from '../discipline.js'
import * as m_errors from '../errors.js'
import * as m_etf_profile from '../etf-profile.js'
import * as m_etf from '../etf.js'
import * as m_evidence from '../evidence.js'
import * as m_export_import from '../export-import.js'
import * as m_goals from '../goals.js'
import * as m_guru_analysis from '../guru-analysis.js'
import * as m_guru_comparison from '../guru-comparison.js'
import * as m_guru_consensus from '../guru-consensus.js'
import * as m_guru_notifications from '../guru-notifications.js'
import * as m_guru_research from '../guru-research.js'
import * as m_gurus from '../gurus.js'
import * as m_investment_thesis from '../investment-thesis.js'
import * as m_ledger from '../ledger.js'
import * as m_market_state from '../market-state.js'
import * as m_market from '../market.js'
import * as m_partners from '../partners.js'
import * as m_performance from '../performance.js'
import * as m_portfolio_attention from '../portfolio-attention.js'
import * as m_portfolio_exposure from '../portfolio-exposure.js'
import * as m_portfolio_overview from '../portfolio-overview.js'
import * as m_portfolio from '../portfolio.js'
import * as m_post from '../post.js'
import * as m_price_alerts from '../price-alerts.js'
import * as m_research_studio from '../research-studio.js'
import * as m_review_queue from '../review-queue.js'
import * as m_review from '../review.js'
import * as m_rotation_monitor from '../rotation-monitor.js'
import * as m_rotation from '../rotation.js'
import * as m_sec_filings from '../sec-filings.js'
import * as m_settings from '../settings.js'
import * as m_shared_prompts from '../shared-prompts.js'
import * as m_stock_gurus from '../stock-gurus.js'
import * as m_stock_note from '../stock-note.js'
import * as m_stock_timeline_source from '../stock-timeline-source.js'
import * as m_trade_plan_execution from '../trade-plan-execution.js'
import * as m_trade_plan from '../trade-plan.js'
import * as m_watchlist from '../watchlist.js'

/**
 * Every exported schema is annotated with a stable component name before the
 * document is generated. Without this, `zod-to-openapi` inlines each nested
 * object because only the registered top-level clone carries a ref id, which
 * duplicated hundreds of identical object bodies into the OpenAPI document and
 * the generated client types. Annotating the source instances makes nested
 * references emit `$ref`s while the explicitly registered names below keep the
 * public component names stable.
 */
export function registerComponents(registry: OpenAPIRegistry) {
  // Runtime schemas may already have been constructed before this
  // generator-only module is imported. Zod 4 installs extension methods when a
  // schema instance is created, so extend before cloning any top-level schema.
  extendZodWithOpenApi(z)

  const LoginRequest = registry.register('LoginRequest', loginRequestSchema.clone())

  const RegisterRequest = registry.register('RegisterRequest', registerRequestSchema.clone())

  const AuthUserResponse = registry.register('AuthUserResponse', authUserResponseSchema.clone())

  const RegisterResponse = registry.register('RegisterResponse', registerResponseSchema.clone())

  const CreateDiaryRequest = registry.register('CreateDiaryRequest', createDiaryRequestSchema.clone())

  const DiaryResponse = registry.register('DiaryResponse', diaryResponseSchema.clone())

  const DiaryByDateResponse = registry.register('DiaryByDateResponse', diaryByDateResponseSchema.clone())

  const UpdateDiaryRequest = registry.register('UpdateDiaryRequest', updateDiaryRequestSchema.clone())

  const UpdateDiaryV2Request = registry.register('UpdateDiaryV2Request', updateDiaryV2RequestSchema.clone())

  const DeleteDiaryResponse = registry.register('DeleteDiaryResponse', deleteDiaryResponseSchema.clone())
  // Generic acknowledgement for DELETE-style endpoints that are unrelated to
  // diaries; reusing the diary-named schema there confused the contract.
  const DeleteResponse = registry.register('DeleteResponse', deleteResponseSchema.clone())

  const ApiErrorResponse = registry.register('ApiErrorResponse', apiErrorResponseSchema.clone())

  const NativeLoginRequest = registry.register('NativeLoginRequest', nativeLoginRequestSchema.clone())

  const NativeRefreshRequest = registry.register('NativeRefreshRequest', nativeRefreshRequestSchema.clone())

  const NativeAuthResponse = registry.register('NativeAuthResponse', nativeAuthResponseSchema.clone())

  const AuthMutationResponse = registry.register('AuthMutationResponse', authMutationResponseSchema.clone())

  const ChangePasswordRequest = registry.register('ChangePasswordRequest', changePasswordRequestSchema.clone())

  const ChangePasswordResponse = registry.register('ChangePasswordResponse', changePasswordResponseSchema.clone())

  const UpdateUserSettings = registry.register('UpdateUserSettings', updateUserSettingsSchema.clone())

  const UserSettingsResponse = registry.register('UserSettingsResponse', userSettingsResponseSchema.clone())

  const MarketQuote = registry.register('MarketQuote', marketQuoteSchema.clone())

  const MarketHistorical = registry.register('MarketHistorical', marketHistoricalSchema.clone())

  const MarketOhlcv = registry.register('MarketOhlcv', marketOhlcvSchema.clone())

  const DiaryListResponse = registry.register('DiaryListResponse', diaryListResponseSchema.clone())

  const DiarySummaryListResponse = registry.register('DiarySummaryListResponse', diarySummaryListResponseSchema.clone())

  const DiarySearchSnippetHeaders = z.object({ 'x-diary-search-snippet': z.string().optional() }).strict()

  const DiarySavedView = registry.register('DiarySavedView', diarySavedViewSchema.clone())

  const DiarySavedViewListResponse = registry.register(
    'DiarySavedViewListResponse',
    diarySavedViewListResponseSchema.clone(),
  )

  const DiarySavedViewDeleteResponse = registry.register(
    'DiarySavedViewDeleteResponse',
    diarySavedViewDeleteResponseSchema.clone(),
  )

  const SpxSessionSummary = registry.register('SpxSessionSummary', spxSessionSummarySchema.clone())

  const HoldingsResponse = registry.register('HoldingsResponse', holdingsResponseSchema.clone())

  const RecentStrategiesResponse = registry.register('RecentStrategiesResponse', recentStrategiesResponseSchema.clone())

  const TradeImportRequest = registry.register('TradeImportRequest', tradeImportRequestSchema.clone())

  const TradeImportResponse = registry.register('TradeImportResponse', tradeImportResponseSchema.clone())

  const RecentClosedTradesResponse = registry.register(
    'RecentClosedTradesResponse',
    recentClosedTradesResponseSchema.clone(),
  )

  const MarketStateSnapshot = registry.register('MarketStateSnapshot', marketStateSnapshotSchema.clone())

  const MarketStateHistory = registry.register('MarketStateHistory', marketStateHistoryResponseSchema.clone())

  const SecCompanySearchResponse = registry.register(
    'SecCompanySearchResponse',
    secApiResponseSchema(secCompanySearchResultSchema.array().max(20)).clone(),
  )

  const SecFilingPageResponse = registry.register(
    'SecFilingPageResponse',
    secApiResponseSchema(secFilingPageSchema).clone(),
  )

  const SecFilingDetailResponse = registry.register(
    'SecFilingDetailResponse',
    secApiResponseSchema(secFilingDetailSchema).clone(),
  )

  const AdminUserListResponse = registry.register('AdminUserListResponse', adminUserListResponseSchema.clone())

  const AdminUserRoleResponse = registry.register('AdminUserRoleResponse', adminUserRoleResponseSchema.clone())

  const AdminUserDeleteResponse = registry.register('AdminUserDeleteResponse', adminUserDeleteResponseSchema.clone())

  const AdminDiaryListResponse = registry.register('AdminDiaryListResponse', adminDiaryListResponseSchema.clone())

  const AdminStatsResponse = registry.register('AdminStatsResponse', adminStatsResponseSchema.clone())

  const AdminGuruResponse = registry.register('AdminGuruResponse', adminGuruResponseSchema.clone())

  const AdminGuruListResponse = registry.register('AdminGuruListResponse', adminGuruListResponseSchema.clone())

  const GuruDirectoryResponse = registry.register('GuruDirectoryResponse', guruDirectoryResponseSchema.clone())

  const GuruOverviewResponse = registry.register('GuruOverviewResponse', guruOverviewResponseSchema.clone())

  const GuruFollowResponse = registry.register('GuruFollowResponse', guruFollowResponseSchema.clone())

  const GuruPortfolioResponse = registry.register('GuruPortfolioResponse', guruPortfolioResponseSchema.clone())

  const GuruChangesResponse = registry.register('GuruChangesResponse', guruChangesResponseSchema.clone())

  const GuruHistoryResponse = registry.register('GuruHistoryResponse', guruHistoryResponseSchema.clone())

  const GuruPositionHistoryResponse = registry.register(
    'GuruPositionHistoryResponse',
    guruPositionHistoryResponseSchema.clone(),
  )

  const GuruFilingsResponse = registry.register('GuruFilingsResponse', guruFilingsResponseSchema.clone())

  const GuruActivityResponse = registry.register('GuruActivityResponse', guruActivityResponseSchema.clone())

  const GuruComparisonResponse = registry.register('GuruComparisonResponse', guruComparisonResponseSchema.clone())

  const GuruAnalysisResponse = registry.register('GuruAnalysisResponse', guruAnalysisResponseSchema.clone())

  const AdminGuruAnalysisResponse = registry.register(
    'AdminGuruAnalysisResponse',
    adminGuruAnalysisResponseSchema.clone(),
  )

  const AdminGuruAnalysisListResponse = registry.register(
    'AdminGuruAnalysisListResponse',
    adminGuruAnalysisListResponseSchema.clone(),
  )

  const AdminInstitutionalOverviewResponse = registry.register(
    'AdminInstitutionalOverviewResponse',
    adminInstitutionalOverviewResponseSchema.clone(),
  )

  const AdminInstitutionalFilingListResponse = registry.register(
    'AdminInstitutionalFilingListResponse',
    adminInstitutionalFilingListResponseSchema.clone(),
  )

  const AdminInstitutionalFilingDetailResponse = registry.register(
    'AdminInstitutionalFilingDetailResponse',
    adminInstitutionalFilingDetailResponseSchema.clone(),
  )

  const AdminInstitutionalJobResponse = registry.register(
    'AdminInstitutionalJobResponse',
    adminInstitutionalJobResponseSchema.clone(),
  )

  const AdminInstitutionalDiagnosticsResponse = registry.register(
    'AdminInstitutionalDiagnosticsResponse',
    adminInstitutionalDiagnosticsResponseSchema.clone(),
  )

  const GuruNotificationPreferencesResponse = registry.register(
    'GuruNotificationPreferencesResponse',
    guruNotificationPreferencesResponseSchema.clone(),
  )

  const GuruNotificationListResponse = registry.register(
    'GuruNotificationListResponse',
    guruNotificationListResponseSchema.clone(),
  )

  const GuruNotificationReadResponse = registry.register(
    'GuruNotificationReadResponse',
    guruNotificationReadResponseSchema.clone(),
  )

  const GuruStockWatchResponse = registry.register('GuruStockWatchResponse', guruStockWatchResponseSchema.clone())

  const DiaryGuruSnapshotResponse = registry.register(
    'DiaryGuruSnapshotResponse',
    diaryGuruSnapshotResponseSchema.clone(),
  )

  const DiaryGuruSnapshotListResponse = registry.register(
    'DiaryGuruSnapshotListResponse',
    diaryGuruSnapshotListResponseSchema.clone(),
  )

  const StockGuruResearchResponse = registry.register(
    'StockGuruResearchResponse',
    stockGuruResearchResponseSchema.clone(),
  )

  const SharedPromptListResponse = registry.register('SharedPromptListResponse', sharedPromptListSchema.clone())

  const SharedPromptVersionResponse = registry.register(
    'SharedPromptVersionResponse',
    sharedPromptVersionSchema.clone(),
  )

  const SharedPromptPlaygroundResponse = registry.register(
    'SharedPromptPlaygroundResponse',
    sharedPromptPlaygroundResponseSchema.clone(),
  )

  const SharedPromptAuditResponse = registry.register('SharedPromptAuditResponse', sharedPromptAuditSchema.clone())

  const AdminInstitutionalSecurityResponse = registry.register(
    'AdminInstitutionalSecurityResponse',
    adminInstitutionalSecurityResponseSchema.clone(),
  )

  const AdminInstitutionalSecurityCreateResponse = registry.register(
    'AdminInstitutionalSecurityCreateResponse',
    adminInstitutionalSecurityCreateResponseSchema.clone(),
  )

  const AdminInstitutionalSecurityListResponse = registry.register(
    'AdminInstitutionalSecurityListResponse',
    adminInstitutionalSecurityListResponseSchema.clone(),
  )

  const AdminInstitutionalMappingListResponse = registry.register(
    'AdminInstitutionalMappingListResponse',
    adminInstitutionalMappingListResponseSchema.clone(),
  )

  const AdminInstitutionalMappingOverrideResponse = registry.register(
    'AdminInstitutionalMappingOverrideResponse',
    adminInstitutionalMappingOverrideResponseSchema.clone(),
  )

  const AdminInstitutionalIdentityEventResponse = registry.register(
    'AdminInstitutionalIdentityEventResponse',
    adminInstitutionalIdentityEventResponseSchema.clone(),
  )

  const AdminInstitutionalIdentityEventListResponse = registry.register(
    'AdminInstitutionalIdentityEventListResponse',
    adminInstitutionalIdentityEventListResponseSchema.clone(),
  )

  const AdminInstitutionalMappingRefreshJobResponse = registry.register(
    'AdminInstitutionalMappingRefreshJobResponse',
    adminInstitutionalMappingRefreshJobResponseSchema.clone(),
  )

  const AuthCapabilities = registry.register('AuthCapabilities', authCapabilitiesSchema.clone())

  const AccountEmailRequest = registry.register('AccountEmailRequest', accountEmailRequestSchema.clone())

  const RegistrationCompleteRequest = registry.register(
    'RegistrationCompleteRequest',
    registrationCompleteRequestSchema.clone(),
  )

  const PasswordResetCompleteRequest = registry.register(
    'PasswordResetCompleteRequest',
    passwordResetCompleteRequestSchema.clone(),
  )

  const AccountEmailMutationResponse = registry.register(
    'AccountEmailMutationResponse',
    accountEmailMutationResponseSchema.clone(),
  )

  const AdminEmailSettingsResponse = registry.register(
    'AdminEmailSettingsResponse',
    adminEmailSettingsResponseSchema.clone(),
  )

  const AdminEmailSettingsUpdate = registry.register('AdminEmailSettingsUpdate', adminEmailSettingsUpdateSchema.clone())

  const AdminEmailTestRequest = registry.register('AdminEmailTestRequest', adminEmailTestRequestSchema.clone())

  const AdminEmailTestResponse = registry.register('AdminEmailTestResponse', adminEmailTestResponseSchema.clone())

  const AdminEmailRevisionRequest = registry.register(
    'AdminEmailRevisionRequest',
    adminEmailRevisionRequestSchema.clone(),
  )

  const DiaryActivityResponse = registry.register('DiaryActivityResponse', diaryActivityResponseSchema.clone())

  const HolidayResponse = registry.register('HolidayResponse', holidayResponseSchema.clone())

  const DiaryReviewResponse = registry.register('DiaryReviewResponse', diaryReviewResponseSchema.clone())

  const StructuredReviewInput = registry.register('StructuredReviewInput', structuredReviewInputSchema.clone())

  registry.registerComponent('securitySchemes', 'accessTokenCookie', {
    type: 'apiKey',
    in: 'cookie',
    name: 'access-token',
  })

  registry.registerComponent('securitySchemes', 'refreshTokenCookie', {
    type: 'apiKey',
    in: 'cookie',
    name: 'refresh-token',
  })

  registry.registerComponent('securitySchemes', 'bearerAuth', {
    type: 'http',
    scheme: 'bearer',
    bearerFormat: 'JWT',
  })

  const RecentDiaryTagsResponse = registry.register('RecentDiaryTagsResponse', recentDiaryTagsResponseSchema.clone())

  const ActivityTimelineResponse = registry.register('ActivityTimelineResponse', activityTimelineResponseSchema.clone())

  const marketSymbolParameter = z
    .string()
    .min(1)
    .max(32)
    .regex(/^[A-Za-z0-9^][A-Za-z0-9.^=-]*$/)

  const marketNoCacheParameter = z.enum(['1', 'true', '0', 'false']).optional()

  const marketFreshnessHeaders = {
    'X-Market-Data-Source': {
      description: 'Whether the result came from upstream, server cache or stale fallback.',
      schema: { type: 'string' as const, enum: ['upstream', 'cache', 'stale'] },
    },
    'X-Market-Data-Fetched-At': {
      description: 'UTC instant of the successful upstream fetch; unchanged for stale fallback.',
      schema: { type: 'string' as const, format: 'date-time' },
    },
  }

  const TradePlanInput = registry.register('TradePlanInput', tradePlanInputSchema.clone())

  const TradePlanUpdate = registry.register('TradePlanUpdate', tradePlanUpdateSchema.clone())

  const TradePlanResponse = registry.register('TradePlanResponse', tradePlanResponseSchema.clone())

  const TradePlanListResponse = registry.register('TradePlanListResponse', tradePlanListResponseSchema.clone())

  const DeleteTradePlanResponse = registry.register('DeleteTradePlanResponse', deleteTradePlanResponseSchema.clone())

  const TradePlanExecutionComparison = registry.register(
    'TradePlanExecutionComparison',
    tradePlanExecutionComparisonSchema.clone(),
  )

  const TradePlanExecutionCandidatesResponse = registry.register(
    'TradePlanExecutionCandidatesResponse',
    tradePlanExecutionCandidatesResponseSchema.clone(),
  )

  const TradePlanExecutionBaselineHistoryResponse = registry.register(
    'TradePlanExecutionBaselineHistoryResponse',
    tradePlanExecutionBaselineHistoryResponseSchema.clone(),
  )

  const PortfolioValuationResponse = registry.register(
    'PortfolioValuationResponse',
    portfolioValuationResponseSchema.clone(),
  )

  const WatchlistResponse = registry.register('StockWatchlistResponse', stockWatchlistResponseSchema.clone())

  const WatchlistMutation = registry.register('StockWatchlistMutation', stockWatchlistMutationResponseSchema.clone())

  const WatchlistReorderResponse = registry.register(
    'StockWatchlistReorderResponse',
    stockWatchlistReorderResponseSchema.clone(),
  )

  const WatchlistManagementHeaders = z.object({ 'x-watchlist-features': z.string().optional() }).strict()

  const EvidenceRecord = registry.register('EvidenceRecord', stockTimelineRecordSchema.clone())

  const StockNoteResponse = registry.register('StockNoteResponse', stockNoteResponseSchema.clone())

  registry.registerComponent('securitySchemes', 'apiKeyHeader', {
    type: 'apiKey',
    in: 'header',
    name: 'X-API-Key',
    description: 'User-owned scoped API key; cannot be combined with Authorization.',
  })

  registry.registerComponent('securitySchemes', 'apiKeyBearer', {
    type: 'http',
    scheme: 'bearer',
    description: 'User-owned dva_ API key; cannot be combined with X-API-Key.',
  })

  const secBinaryResponse = {
    description: 'SEC document or ZIP package',
    content: {
      'application/octet-stream': { schema: z.string().openapi({ format: 'binary' }) },
      'application/zip': { schema: z.string().openapi({ format: 'binary' }) },
    },
  }

  const PostPublicListResponse = registry.register('PostPublicListResponse', postPublicListResponseSchema.clone())

  const PostPublicDetail = registry.register('PostPublicDetail', postPublicDetailSchema.clone())

  const PostPublicMetadata = registry.register('PostPublicMetadata', postPublicMetadataSchema.clone())

  const PostAdminListResponse = registry.register('PostAdminListResponse', postAdminListResponseSchema.clone())

  const PostAdminDetail = registry.register('PostAdminDetail', postAdminDetailSchema.clone())

  const PostWriteRequest = registry.register('PostWriteRequest', postWriteRequestSchema.clone())

  const PostBulkRequest = registry.register('PostBulkRequest', postBulkRequestSchema.clone())

  const PostBulkResponse = registry.register('PostBulkResponse', postBulkResponseSchema.clone())

  const PostDeleteResponse = registry.register('PostDeleteResponse', postDeleteResponseSchema.clone())

  const ArticleTranslationAdminResponse = registry.register(
    'ArticleTranslationAdminResponse',
    articleTranslationAdminResponseSchema.clone(),
  )

  const ArticleTranslationJobRequest = registry.register(
    'ArticleTranslationJobRequest',
    articleTranslationJobRequestSchema.clone(),
  )

  const ArticleTranslationJobResponse = registry.register(
    'ArticleTranslationJobResponse',
    articleTranslationJobResponseSchema.clone(),
  )

  const ArticleTranslationEditRequest = registry.register(
    'ArticleTranslationEditRequest',
    articleTranslationEditRequestSchema.clone(),
  )

  const ArticleTranslationActionResponse = registry.register(
    'ArticleTranslationActionResponse',
    articleTranslationActionResponseSchema.clone(),
  )

  const ArticleTranslationAiProvider = registry.register(
    'ArticleTranslationAiProvider',
    articleTranslationAiProviderSchema.clone(),
  )

  const ArticleTranslationAiProviderSave = registry.register(
    'ArticleTranslationAiProviderSave',
    articleTranslationAiProviderSaveSchema.clone(),
  )

  const ArticleTranslationAiProviderUpdate = registry.register(
    'ArticleTranslationAiProviderUpdate',
    articleTranslationAiProviderUpdateSchema.clone(),
  )

  const ArticleTranslationAiProvidersResponse = registry.register(
    'ArticleTranslationAiProvidersResponse',
    articleTranslationAiProvidersResponseSchema.clone(),
  )

  const ArticleTranslationAiDefaultUpdate = registry.register(
    'ArticleTranslationAiDefaultUpdate',
    articleTranslationAiDefaultUpdateSchema.clone(),
  )

  const ArticleTranslationStatesResponse = registry.register(
    'ArticleTranslationStatesResponse',
    articleTranslationStatesResponseSchema.clone(),
  )

  const ArticleTranslationBatchRequest = registry.register(
    'ArticleTranslationBatchRequest',
    articleTranslationBatchRequestSchema.clone(),
  )

  const ArticleTranslationBatchResponse = registry.register(
    'ArticleTranslationBatchResponse',
    articleTranslationBatchResponseSchema.clone(),
  )

  const catalog = [
    m_account_email,
    m_achievements,
    m_activity_timeline,
    m_admin_ai,
    m_admin_gurus,
    m_admin_institutional_operations,
    m_admin_institutional,
    m_admin_users,
    m_ai_reports,
    m_alerts,
    m_api_keys,
    m_article_translation,
    m_auth,
    m_calendar,
    m_common,
    m_company_hub,
    m_diary_activity,
    m_diary_list,
    m_diary_saved_view,
    m_diary_summary,
    m_diary_tags,
    m_diary,
    m_discipline_share,
    m_discipline,
    m_errors,
    m_etf_profile,
    m_etf,
    m_evidence,
    m_export_import,
    m_goals,
    m_guru_analysis,
    m_guru_comparison,
    m_guru_consensus,
    m_guru_notifications,
    m_guru_research,
    m_gurus,
    m_investment_thesis,
    m_ledger,
    m_market_state,
    m_market,
    m_partners,
    m_performance,
    m_portfolio_attention,
    m_portfolio_exposure,
    m_portfolio_overview,
    m_portfolio,
    m_post,
    m_price_alerts,
    m_research_studio,
    m_review_queue,
    m_review,
    m_rotation_monitor,
    m_rotation,
    m_sec_filings,
    m_settings,
    m_shared_prompts,
    m_stock_gurus,
    m_stock_note,
    m_stock_timeline_source,
    m_trade_plan_execution,
    m_trade_plan,
    m_watchlist,
  ]
  const claimed = new Map<string, z.ZodType>()
  const seen = new Set<z.ZodType>()
  // Reset per call: repeated document generation must produce identical names.
  let duplicateCounter = 0
  for (const namespace of catalog) {
    for (const [exportName, value] of Object.entries(namespace)) {
      if (!(value instanceof z.ZodType) || seen.has(value)) continue
      seen.add(value)
      // Alert wire bodies intentionally document their alias `allOf` inline;
      // the contract test asserts that shape directly on the path schema.
      if (exportName === 'alertCreateRequestWireOpenApiSchema') continue
      const base = exportName.replace(/Schema$/, '').replace(/^./, letter => letter.toUpperCase())
      let name = base
      if (claimed.has(name)) name = `${base}${++duplicateCounter}`
      claimed.set(name, value)
      zodToOpenAPIRegistry.add(value, { _internal: { refId: name } })
    }
  }

  return {
    LoginRequest,
    RegisterRequest,
    AuthUserResponse,
    RegisterResponse,
    CreateDiaryRequest,
    DiaryResponse,
    DiaryByDateResponse,
    UpdateDiaryRequest,
    UpdateDiaryV2Request,
    DeleteDiaryResponse,
    DeleteResponse,
    ApiErrorResponse,
    NativeLoginRequest,
    NativeRefreshRequest,
    NativeAuthResponse,
    AuthMutationResponse,
    ChangePasswordRequest,
    ChangePasswordResponse,
    UpdateUserSettings,
    UserSettingsResponse,
    MarketQuote,
    MarketHistorical,
    MarketOhlcv,
    DiaryListResponse,
    DiarySummaryListResponse,
    DiarySearchSnippetHeaders,
    DiarySavedView,
    DiarySavedViewListResponse,
    DiarySavedViewDeleteResponse,
    SpxSessionSummary,
    HoldingsResponse,
    RecentStrategiesResponse,
    TradeImportRequest,
    TradeImportResponse,
    RecentClosedTradesResponse,
    MarketStateSnapshot,
    MarketStateHistory,
    SecCompanySearchResponse,
    SecFilingPageResponse,
    SecFilingDetailResponse,
    AdminUserListResponse,
    AdminUserRoleResponse,
    AdminUserDeleteResponse,
    AdminDiaryListResponse,
    AdminStatsResponse,
    AdminGuruResponse,
    AdminGuruListResponse,
    GuruDirectoryResponse,
    GuruOverviewResponse,
    GuruFollowResponse,
    GuruPortfolioResponse,
    GuruChangesResponse,
    GuruHistoryResponse,
    GuruPositionHistoryResponse,
    GuruFilingsResponse,
    GuruActivityResponse,
    GuruComparisonResponse,
    GuruAnalysisResponse,
    AdminGuruAnalysisResponse,
    AdminGuruAnalysisListResponse,
    AdminInstitutionalOverviewResponse,
    AdminInstitutionalFilingListResponse,
    AdminInstitutionalFilingDetailResponse,
    AdminInstitutionalJobResponse,
    AdminInstitutionalDiagnosticsResponse,
    GuruNotificationPreferencesResponse,
    GuruNotificationListResponse,
    GuruNotificationReadResponse,
    GuruStockWatchResponse,
    DiaryGuruSnapshotResponse,
    DiaryGuruSnapshotListResponse,
    StockGuruResearchResponse,
    SharedPromptListResponse,
    SharedPromptVersionResponse,
    SharedPromptPlaygroundResponse,
    SharedPromptAuditResponse,
    AdminInstitutionalSecurityResponse,
    AdminInstitutionalSecurityCreateResponse,
    AdminInstitutionalSecurityListResponse,
    AdminInstitutionalMappingListResponse,
    AdminInstitutionalMappingOverrideResponse,
    AdminInstitutionalIdentityEventResponse,
    AdminInstitutionalIdentityEventListResponse,
    AdminInstitutionalMappingRefreshJobResponse,
    AuthCapabilities,
    AccountEmailRequest,
    RegistrationCompleteRequest,
    PasswordResetCompleteRequest,
    AccountEmailMutationResponse,
    AdminEmailSettingsResponse,
    AdminEmailSettingsUpdate,
    AdminEmailTestRequest,
    AdminEmailTestResponse,
    AdminEmailRevisionRequest,
    DiaryActivityResponse,
    HolidayResponse,
    DiaryReviewResponse,
    StructuredReviewInput,
    RecentDiaryTagsResponse,
    ActivityTimelineResponse,
    marketSymbolParameter,
    marketNoCacheParameter,
    marketFreshnessHeaders,
    TradePlanInput,
    TradePlanUpdate,
    TradePlanResponse,
    TradePlanListResponse,
    DeleteTradePlanResponse,
    TradePlanExecutionComparison,
    TradePlanExecutionCandidatesResponse,
    TradePlanExecutionBaselineHistoryResponse,
    PortfolioValuationResponse,
    WatchlistResponse,
    WatchlistMutation,
    WatchlistReorderResponse,
    WatchlistManagementHeaders,
    EvidenceRecord,
    StockNoteResponse,
    secBinaryResponse,
    PostPublicListResponse,
    PostPublicDetail,
    PostPublicMetadata,
    PostAdminListResponse,
    PostAdminDetail,
    PostWriteRequest,
    PostBulkRequest,
    PostBulkResponse,
    PostDeleteResponse,
    ArticleTranslationAdminResponse,
    ArticleTranslationJobRequest,
    ArticleTranslationJobResponse,
    ArticleTranslationEditRequest,
    ArticleTranslationActionResponse,
    ArticleTranslationAiProvider,
    ArticleTranslationAiProviderSave,
    ArticleTranslationAiProviderUpdate,
    ArticleTranslationAiProvidersResponse,
    ArticleTranslationAiDefaultUpdate,
    ArticleTranslationStatesResponse,
    ArticleTranslationBatchRequest,
    ArticleTranslationBatchResponse,
  }
}
