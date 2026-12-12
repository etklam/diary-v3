/**
 * Backwards-compatible AI outbound boundary.
 *
 * The implementation moved to `infra/outbound-http.ts` so feature modules can
 * share it without importing `ai-reports/`. This file keeps the historical
 * import path and exported names stable.
 */
export {
  aiHttpsTransport,
  AiProviderError,
  isPublicAiAddress,
  isPublicIpAddress,
  isPublicIpv4,
  isPublicIpv6,
  resolveAiEndpoint,
  validateBaseUrl,
  validateHttpsAiBaseUrl,
  type AiTransport,
  type AiTransportRequest,
  type AiTransportResponse,
} from '../infra/outbound-http.js'
