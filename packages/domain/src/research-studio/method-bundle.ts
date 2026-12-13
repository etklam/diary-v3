const RESEARCH_METHOD_ID = 'us-equity-swing-report' as const
const RESEARCH_METHOD_VERSION = '1.0.0' as const
export const RESEARCH_CALCULATOR_VERSION = 'ts-research-calculator-1.0.0' as const
const RESEARCH_METHOD_SOURCE_FIXTURE = 'tests/fixtures/research-method/notion-pages.json' as const
const RESEARCH_METHOD_SOURCE_SHA256 = 'b45697fb82435cfc4c45961620be209ab8ebe59f558e36c02bcda380eff6206d' as const

export type ResearchMethodAppendix = {
  name: string
  title: string
  sourceSha256: string
  sourceEditedAt: string
  sourceHashScope: 'page-content-text'
}

const methodAppendices: readonly ResearchMethodAppendix[] = [
  {
    name: 'main',
    title: 'us-equity-swing-report',
    sourceSha256: '6204a58b4b1004e1b42e40bd0436d0cb6288340c0672a9461b6bbb515d73a9a4',
    sourceEditedAt: '2026-09-24T09:52:35.936Z',
    sourceHashScope: 'page-content-text',
  },
  {
    name: '01-data-sources',
    title: '01 Data Sources',
    sourceSha256: '7e583ecf6f9359b2d7373071eec12002631ad41041a57e9edcbb1f44c4df0c92',
    sourceEditedAt: '2026-09-24T09:45:08.878Z',
    sourceHashScope: 'page-content-text',
  },
  {
    name: '02-data-contract',
    title: '02 Data Contract',
    sourceSha256: 'a81f35b1c4a409cb147017496ef9f8a12d519a3bf5ff90ad2684aa8717404d6d',
    sourceEditedAt: '2026-09-24T09:45:08.878Z',
    sourceHashScope: 'page-content-text',
  },
  {
    name: '03-indicator-spec',
    title: '03 Indicator Spec',
    sourceSha256: '6277e7a3ed90f654883cbf1ca37716c368373054ea2689a3fb4394513f9a3f28',
    sourceEditedAt: '2026-09-24T09:45:08.878Z',
    sourceHashScope: 'page-content-text',
  },
  {
    name: '04-analysis-and-trades',
    title: '04 Analysis & Trades',
    sourceSha256: '94fd97e09ad01717bbd28c8d27fdc2588dabd7d1f5b0f5d2823fdc57f063dd',
    sourceEditedAt: '2026-09-24T09:46:52.029Z',
    sourceHashScope: 'page-content-text',
  },
  {
    name: '05-news-and-events',
    title: '05 News & Events',
    sourceSha256: 'efb8812b2e1866b5862c82fa0b7d87b11ed369b40911d28bbd0a2bf1b82dc345',
    sourceEditedAt: '2026-09-24T09:46:52.029Z',
    sourceHashScope: 'page-content-text',
  },
  {
    name: '06-report-and-qa',
    title: '06 Report & QA',
    sourceSha256: '0bff47edc96189e32d6138ce54da6b74cb7d6a4c98b348a15aa4c78db7dbc520',
    sourceEditedAt: '2026-09-24T09:48:31.082Z',
    sourceHashScope: 'page-content-text',
  },
  {
    name: '07-runbook',
    title: '07 Runbook',
    sourceSha256: '1da2561001ef174f5b298194998caf9386a7ab8d7e1bb1a7f30b437b9995b818',
    sourceEditedAt: '2026-09-24T09:48:31.082Z',
    sourceHashScope: 'page-content-text',
  },
]

export type ResearchCoverageEntry = {
  id: string
  rule: string
  implementation: string
  evidence: readonly string[]
  manualQa: boolean
}

export const RESEARCH_METHOD_BUNDLE = {
  id: RESEARCH_METHOD_ID,
  version: RESEARCH_METHOD_VERSION,
  sourceFixture: RESEARCH_METHOD_SOURCE_FIXTURE,
  sourceSha256: RESEARCH_METHOD_SOURCE_SHA256,
  sourceRetrievedAt: '2026-09-24T17:41:21.300Z',
  calculatorVersion: RESEARCH_CALCULATOR_VERSION,
  appendices: methodAppendices,
  requirements: {
    targetSessions: 400,
    minimumCloses: 260,
    minimumCompleteOhlc: 150,
    minimumRecentVolume: 21,
    minimumCompletedWeeks: 34,
  },
  coverage: [
    {
      id: 'M01',
      rule: 'Canonical bars and data quality gates',
      implementation: 'validateResearchInput/normalizeResearchBars',
      evidence: ['02-data-contract', '06-report-and-qa'],
      manualQa: true,
    },
    {
      id: 'M02',
      rule: 'SMA/EMA/RMA seeds and slopes',
      implementation: 'calculateResearchMetrics',
      evidence: ['03-indicator-spec'],
      manualQa: true,
    },
    {
      id: 'M03',
      rule: 'RSI14, MACD12/26/9, ATR14',
      implementation: 'calculateResearchMetrics',
      evidence: ['03-indicator-spec'],
      manualQa: true,
    },
    {
      id: 'M04',
      rule: 'DMI/ADX14 and Bollinger20/2',
      implementation: 'calculateResearchMetrics',
      evidence: ['03-indicator-spec'],
      manualQa: true,
    },
    {
      id: 'M05',
      rule: 'Prior-20-day volume and completed weekly bars',
      implementation: 'calculateResearchMetrics',
      evidence: ['03-indicator-spec'],
      manualQa: true,
    },
    {
      id: 'M06',
      rule: 'Common-window price and relative returns',
      implementation: 'calculateRelativeStrength',
      evidence: ['03-indicator-spec', '06-report-and-qa'],
      manualQa: true,
    },
    {
      id: 'M07',
      rule: 'Confirmed pivots and recent gaps',
      implementation: 'findConfirmedPivots/findGaps',
      evidence: ['03-indicator-spec'],
      manualQa: true,
    },
    {
      id: 'M08',
      rule: 'Structural levels and two reward/risk views',
      implementation: 'deriveStructuralLevels/calculateRewardRisk',
      evidence: ['04-analysis-and-trades'],
      manualQa: true,
    },
    {
      id: 'M09',
      rule: 'Transparent direction score and caps',
      implementation: 'calculateDirectionScore',
      evidence: ['04-analysis-and-trades'],
      manualQa: true,
    },
    {
      id: 'M10',
      rule: 'Human review remains required for subjective claims',
      implementation: 'RESEARCH_METHOD_BUNDLE coverage and QA handoff',
      evidence: ['04-analysis-and-trades', '06-report-and-qa'],
      manualQa: true,
    },
  ] satisfies readonly ResearchCoverageEntry[],
} as const
