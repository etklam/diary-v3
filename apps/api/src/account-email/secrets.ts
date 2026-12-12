import { createSecretBox, parseEnvKeyring, type SecretBox, type SecretKeyring } from '../infra/secrets.js'

/**
 * Backwards-compatible SMTP credential facade.
 *
 * `infra/secrets.ts` owns the envelope, key parsing and canonical base64url
 * checks. This module preserves the `diary-smtp` AAD namespace, the
 * `SMTP_ENCRYPTION_*` environment variables and the typed `SmtpSecretError`
 * codes that the mail feature and its tests depend on.
 */
export type SmtpSecretErrorCode = 'SMTP_ENCRYPTION_UNAVAILABLE' | 'SMTP_ENCRYPTED_DATA_UNAVAILABLE'

export class SmtpSecretError extends Error {
  readonly code: SmtpSecretErrorCode

  constructor(code: SmtpSecretErrorCode) {
    super(
      code === 'SMTP_ENCRYPTION_UNAVAILABLE'
        ? 'SMTP encryption is unavailable.'
        : 'Encrypted SMTP data is unavailable.',
    )
    this.name = 'SmtpSecretError'
    this.code = code
  }
}

export type SmtpKeyValue = string | Uint8Array

export interface SmtpKeyring extends SecretKeyring {
  keys: Record<string, SmtpKeyValue>
}

const box: SecretBox = createSecretBox({
  namespace: 'diary-smtp',
  activeKeyEnv: 'SMTP_ENCRYPTION_ACTIVE_KEY',
  keysEnv: 'SMTP_ENCRYPTION_KEYS',
  unavailable: () => {
    throw new SmtpSecretError('SMTP_ENCRYPTION_UNAVAILABLE')
  },
  encryptedDataUnavailable: () => {
    throw new SmtpSecretError('SMTP_ENCRYPTED_DATA_UNAVAILABLE')
  },
})

/** Read deployment keys lazily so mail-disabled startup does not require them. */
export function environmentSmtpKeyring(environment: NodeJS.ProcessEnv = process.env): SmtpKeyring {
  return parseEnvKeyring(environment, 'SMTP_ENCRYPTION_ACTIVE_KEY', 'SMTP_ENCRYPTION_KEYS')
}

export function encryptSmtpSecret(plaintext: string, purpose: string, keyring = environmentSmtpKeyring()): string {
  return box.encrypt(plaintext, purpose, keyring)
}

export function decryptSmtpSecret(envelope: string, purpose: string, keyring = environmentSmtpKeyring()): string {
  return box.decrypt(envelope, purpose, keyring)
}
