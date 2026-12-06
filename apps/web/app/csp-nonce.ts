import { createContext, useContext } from 'react'

/**
 * Carries the per-response CSP nonce from the server entry into the document
 * shell. The client has no context value, so it recovers the same nonce from
 * the markup the server already emitted.
 */
export const CspNonceContext = createContext<string | undefined>(undefined)

export function useCspNonce(): string | undefined {
  const nonce = useContext(CspNonceContext)
  if (nonce !== undefined) return nonce
  if (typeof document === 'undefined') return undefined
  // Hydration compares the live content attribute, so the client must render
  // what `getAttribute` returns. Browsers hide a parsed nonce by leaving the
  // content attribute empty while the IDL `nonce` property keeps the real
  // value; reading `getAttribute` makes the client agree in either case. The
  // shell's inline script is always parsed before the client bundle runs.
  const script = document.querySelector<HTMLScriptElement>('script[nonce]')
  return script ? (script.getAttribute('nonce') ?? '') : undefined
}
