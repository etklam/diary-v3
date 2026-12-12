import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

/**
 * Versioned AES-256-GCM secret envelope shared by every API feature that stores
 * credentials at rest (AI provider keys, SMTP passwords, research tokens).
 *
 * Each feature keeps its own AAD namespace, environment variable names and
 * error type by composing a box with `createSecretBox`; the wire format, key
 * parsing and base64url validation live here once.
 */

const VERSION = 'v1'
const KEY_VERSION_PATTERN = /^[A-Za-z0-9_-]{1,40}$/u
const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/u
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]*$/u
const NONCE_BYTES = 12
const AUTH_TAG_BYTES = 16
const KEY_BYTES = 32

export type SecretKeyValue = string | Uint8Array

export interface SecretKeyring {
  activeVersion: string
  keys: Record<string, SecretKeyValue>
}

export type SecretBoxErrorCode = 'ENCRYPTION_UNAVAILABLE' | 'ENCRYPTED_DATA_UNAVAILABLE'

/** Base error for callers that do not need a feature-specific subclass. */
export class SecretBoxError extends Error {
  readonly code: SecretBoxErrorCode

  constructor(code: SecretBoxErrorCode) {
    super(code === 'ENCRYPTION_UNAVAILABLE' ? 'Encryption is unavailable.' : 'Encrypted data is unavailable.')
    this.name = 'SecretBoxError'
    this.code = code
  }
}

export interface SecretBoxOptions {
  /** AAD namespace, for example `diary-ai` or `diary-smtp`. */
  namespace: string
  activeKeyEnv: string
  keysEnv: string
  /** Throw the feature's typed "configuration unavailable" error. */
  unavailable?: () => never
  /** Throw the feature's typed "damaged ciphertext" error. */
  encryptedDataUnavailable?: () => never
}

export interface SecretBox {
  environmentKeyring(environment?: NodeJS.ProcessEnv): SecretKeyring
  encrypt(plaintext: string, purpose: string, keyring?: SecretKeyring): string
  decrypt(envelope: string, purpose: string, keyring?: SecretKeyring): string
}

/** Read a deployment keyring lazily so disabled features never require keys. */
export function parseEnvKeyring(environment: NodeJS.ProcessEnv, activeKeyEnv: string, keysEnv: string): SecretKeyring {
  const activeVersion = environment[activeKeyEnv] ?? ''
  const rawKeys = environment[keysEnv]
  if (!rawKeys) return { activeVersion, keys: {} }
  try {
    const parsed: unknown = JSON.parse(rawKeys)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { activeVersion, keys: {} }
    const keys: Record<string, SecretKeyValue> = {}
    for (const [version, value] of Object.entries(parsed)) {
      if (typeof value === 'string') keys[version] = value
    }
    return { activeVersion, keys }
  } catch {
    return { activeVersion, keys: {} }
  }
}

function keyFor(keyring: SecretKeyring, version: string): Buffer | undefined {
  if (!KEY_VERSION_PATTERN.test(version)) return undefined
  const encoded = keyring.keys[version]
  if (!encoded) return undefined
  const key =
    typeof encoded === 'string'
      ? !BASE64_PATTERN.test(encoded)
        ? null
        : Buffer.from(encoded, 'base64')
      : Buffer.from(encoded)
  return key && key.length === KEY_BYTES ? key : undefined
}

function decodeBase64Url(value: string, expectedLength: number | null): Buffer {
  if (!BASE64URL_PATTERN.test(value)) throw new Error('invalid base64url')
  const decoded = Buffer.from(value, 'base64url')
  if (expectedLength !== null && decoded.length !== expectedLength) throw new Error('invalid length')
  // Reject non-canonical encodings so two envelopes never decrypt the same bytes.
  if (decoded.toString('base64url') !== value) throw new Error('non-canonical base64url')
  return decoded
}

/**
 * Shared AI credential box. Several features outside `ai-reports/`
 * (article translations, Research Studio, Guru analysis) encrypt provider API
 * keys, so the helpers live here rather than in a feature directory.
 */
export interface AiSecretKeyring {
  activeVersion: string
  keys: Record<string, string>
}

const aiSecretBox: SecretBox = createSecretBox({
  namespace: 'diary-ai',
  activeKeyEnv: 'AI_ENCRYPTION_ACTIVE_KEY',
  keysEnv: 'AI_ENCRYPTION_KEYS',
  unavailable: () => {
    throw new Error('AI encryption configuration unavailable')
  },
  encryptedDataUnavailable: () => {
    throw new Error('AI encrypted data unavailable')
  },
})

export function environmentAiKeyring(environment: NodeJS.ProcessEnv = process.env): AiSecretKeyring {
  return aiSecretBox.environmentKeyring(environment) as AiSecretKeyring
}

export function encryptAiSecret(plaintext: string, purpose: string, keyring = environmentAiKeyring()): string {
  return aiSecretBox.encrypt(plaintext, purpose, keyring)
}

export function decryptAiSecret(envelope: string, purpose: string, keyring = environmentAiKeyring()): string {
  return aiSecretBox.decrypt(envelope, purpose, keyring)
}

export function createSecretBox(options: SecretBoxOptions): SecretBox {
  const unavailable =
    options.unavailable ??
    (() => {
      throw new SecretBoxError('ENCRYPTION_UNAVAILABLE')
    })
  const encryptedDataUnavailable =
    options.encryptedDataUnavailable ??
    (() => {
      throw new SecretBoxError('ENCRYPTED_DATA_UNAVAILABLE')
    })
  const environmentKeyring = (environment: NodeJS.ProcessEnv = process.env) =>
    parseEnvKeyring(environment, options.activeKeyEnv, options.keysEnv)
  const aad = (version: string, purpose: string) =>
    Buffer.from(`${options.namespace}:${VERSION}:${version}:${purpose}`, 'utf8')

  return {
    environmentKeyring,
    encrypt(plaintext, purpose, keyring = environmentKeyring()) {
      if (
        typeof plaintext !== 'string' ||
        typeof purpose !== 'string' ||
        !KEY_VERSION_PATTERN.test(keyring.activeVersion)
      )
        return unavailable()
      const key = keyFor(keyring, keyring.activeVersion)
      if (!key) return unavailable()
      const nonce = randomBytes(NONCE_BYTES)
      const cipher = createCipheriv('aes-256-gcm', key, nonce)
      cipher.setAAD(aad(keyring.activeVersion, purpose))
      const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
      return [
        VERSION,
        keyring.activeVersion,
        nonce.toString('base64url'),
        cipher.getAuthTag().toString('base64url'),
        ciphertext.toString('base64url'),
      ].join('.')
    },
    decrypt(envelope, purpose, keyring = environmentKeyring()) {
      if (typeof envelope !== 'string' || typeof purpose !== 'string') return encryptedDataUnavailable()
      const parts = envelope.split('.')
      const [format, version, encodedNonce, encodedTag, encodedCiphertext] = parts
      if (parts.length !== 5 || format !== VERSION || !version || encodedCiphertext === undefined)
        return encryptedDataUnavailable()
      // A missing or malformed key is configuration, not damaged ciphertext.
      const key = keyFor(keyring, version)
      if (!key) return unavailable()
      try {
        const nonce = decodeBase64Url(encodedNonce ?? '', NONCE_BYTES)
        const authTag = decodeBase64Url(encodedTag ?? '', AUTH_TAG_BYTES)
        const ciphertext = decodeBase64Url(encodedCiphertext, null)
        const decipher = createDecipheriv('aes-256-gcm', key, nonce)
        decipher.setAAD(aad(version, purpose))
        decipher.setAuthTag(authTag)
        return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
      } catch {
        return encryptedDataUnavailable()
      }
    },
  }
}
