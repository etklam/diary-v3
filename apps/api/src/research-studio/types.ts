/**
 * Injectable boundaries shared by the Research Studio service, transport,
 * publication and evidence provider.
 *
 * `service.ts` composes `transport.ts` and `publication.ts`, so those modules
 * must not import their contracts back from `service.ts`. Declaring them in
 * this leaf module keeps the dependency graph acyclic.
 */

import type {
  ResearchBar,
  ResearchEvidenceManifest,
  ResearchInstrumentProfile,
  ResearchMethodProfile,
  ResearchQaGate,
  ResearchSourceRecord,
} from '@diary/contracts'

export type ResearchTransportRequest = {
  baseUrl: string
  model: 'openrouter/free'
  apiKey: string
  maxInputTokens: number
  maxOutputTokens: number
  timeoutMs: number
  payload: string
  signal?: AbortSignal
}

export type ResearchTransportResponse = {
  content: string
  model?: string | null
  requestId?: string | null
  inputTokens?: number | null
  outputTokens?: number | null
  reasoningTokens?: number | null
  reportedCostUsd?: string | null
}

export interface ResearchTransport {
  generate(request: ResearchTransportRequest): Promise<ResearchTransportResponse>
}

export type ResearchEvidencePreparation = {
  manifest: ResearchEvidenceManifest
  bars?: ResearchBar[]
  sources?: ResearchSourceRecord[]
  metrics?: Record<string, unknown>
  candidates?: Record<string, unknown>
  qa?: ResearchQaGate[]
}

export type ResearchEvidenceProvider = (input: {
  method: ResearchMethodProfile
  instrument: ResearchInstrumentProfile
  asOf: Date
  displayTimezone: string
  synthetic: boolean
}) => Promise<ResearchEvidencePreparation>

export type ResearchLatestCompletedSession = (input: {
  symbol: string
  exchangeTimezone: 'America/New_York'
  asOf: Date
  referenceSession?: string | null
}) => Promise<{ session: string; calendarVersion: string; verifiedSourceId: string } | null>
