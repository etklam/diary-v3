import type { z } from 'zod'
import type {
  aiConsentSchema,
  aiReportPreviewSchema,
  AiReportDetail,
  AiReportGenerateRequest,
  AiReportSummary,
} from '@diary/contracts/ai-reports'

export type AiConsent = z.infer<typeof aiConsentSchema>
export type AiReportPreview = z.infer<typeof aiReportPreviewSchema>

export type AiReportPeriod = AiReportSummary['period']
export type AiReportSource = AiReportDetail['sources'][number]
export type AiAnalysisItemView = AiReportDetail['analysis'] extends null
  ? never
  : NonNullable<AiReportDetail['analysis']>['summary'][number]
export type EvidenceLevel = AiAnalysisItemView['evidenceLevel']
export type PeriodType = 'weekly' | 'monthly'

export type RetainedSubmission = {
  id: string | null
  body: AiReportGenerateRequest
  key: string
  fingerprint: string
}
