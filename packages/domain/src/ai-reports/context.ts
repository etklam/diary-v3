/**
 * Stable entry point for the AI report context projection. Implementation is
 * split into types, hashing and the async builder so a platform without Web
 * Crypto can inject its own SHA-256 implementation.
 */
export * from './types.js'
export { buildReportContext, type ReportContextBuildOptions } from './builder.js'
export { defaultSha256Hex, type Sha256Hex } from './hash.js'
export { canonicalizeReportPeriod } from './period.js'
export type { AiReportLocale, AiReportPeriodType, CanonicalReportPeriod } from './period.js'
