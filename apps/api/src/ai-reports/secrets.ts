/**
 * Backwards-compatible AI credential facade.
 *
 * The shared implementation lives in `infra/secrets.ts` so features outside
 * `ai-reports/` no longer depend on this directory. The historical import path,
 * `diary-ai` AAD namespace, `AI_ENCRYPTION_*` environment variables and error
 * messages are preserved for previously encrypted rows and existing callers.
 */
export {
  decryptAiSecret,
  encryptAiSecret,
  environmentAiKeyring,
  type AiSecretKeyring as AiKeyring,
} from '../infra/secrets.js'
