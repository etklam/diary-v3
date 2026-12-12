import { describe, expect, it } from 'vitest'
import {
  createSecretBox,
  decryptAiSecret,
  encryptAiSecret,
  parseEnvKeyring,
  SecretBoxError,
} from '../../apps/api/src/infra/secrets.js'

const keyring = {
  activeVersion: 'k1',
  keys: {
    k1: Buffer.alloc(32, 21).toString('base64'),
    k2: Buffer.alloc(32, 29).toString('base64'),
  },
}

describe('infra secret box', () => {
  it('round-trips with unique nonces and supports key rotation', () => {
    const box = createSecretBox({ namespace: 'diary-test', activeKeyEnv: 'X_ACTIVE', keysEnv: 'X_KEYS' })
    const first = box.encrypt('synthetic value', 'purpose', keyring)
    const second = box.encrypt('synthetic value', 'purpose', keyring)
    expect(first).not.toBe(second)
    expect(first).toMatch(/^v1\.k1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/u)
    expect(box.decrypt(first, 'purpose', { ...keyring, activeVersion: 'k2' })).toBe('synthetic value')
  })

  it('binds ciphertext to purpose and rejects tampering', () => {
    const box = createSecretBox({ namespace: 'diary-test', activeKeyEnv: 'X_ACTIVE', keysEnv: 'X_KEYS' })
    const envelope = box.encrypt('synthetic value', 'purpose', keyring)
    expect(() => box.decrypt(envelope, 'other-purpose', keyring)).toThrow(SecretBoxError)
    expect(() => box.decrypt(`${envelope}x`, 'purpose', keyring)).toThrow(SecretBoxError)
    expect(() => box.decrypt(envelope.replace('.k1.', '.k2.'), 'purpose', keyring)).toThrow(SecretBoxError)
  })

  it('accepts Uint8Array keys and reports missing configuration distinctly', () => {
    const raw = Buffer.alloc(32, 33)
    const box = createSecretBox({ namespace: 'diary-test', activeKeyEnv: 'X_ACTIVE', keysEnv: 'X_KEYS' })
    const envelope = box.encrypt('synthetic value', 'purpose', { activeVersion: 'k1', keys: { k1: raw } })
    expect(box.decrypt(envelope, 'purpose', { activeVersion: 'k1', keys: { k1: raw } })).toBe('synthetic value')
    expect(() => box.encrypt('value', 'purpose', { activeVersion: 'k1', keys: {} })).toThrow(SecretBoxError)
    expect(() => box.encrypt('value', 'purpose', { activeVersion: 'k1', keys: {} })).toThrow(
      'Encryption is unavailable.',
    )
  })

  it('reads environment keyrings lazily and tolerates malformed JSON', () => {
    expect(parseEnvKeyring({}, 'X_ACTIVE', 'X_KEYS')).toEqual({ activeVersion: '', keys: {} })
    expect(parseEnvKeyring({ X_ACTIVE: 'k1', X_KEYS: '{not-json' }, 'X_ACTIVE', 'X_KEYS')).toEqual({
      activeVersion: 'k1',
      keys: {},
    })
    expect(
      parseEnvKeyring(
        { X_ACTIVE: 'k1', X_KEYS: JSON.stringify({ k1: keyring.keys.k1, ignored: 1 }) },
        'X_ACTIVE',
        'X_KEYS',
      ),
    ).toEqual({ activeVersion: 'k1', keys: { k1: keyring.keys.k1 } })
  })

  it('keeps the historical diary-ai namespace for AI credentials', () => {
    const envelope = encryptAiSecret('synthetic secret', 'provider:1', keyring)
    expect(decryptAiSecret(envelope, 'provider:1', keyring)).toBe('synthetic secret')
    expect(() => decryptAiSecret(envelope, 'snapshot:1', keyring)).toThrow('AI encrypted data unavailable')
  })
})
