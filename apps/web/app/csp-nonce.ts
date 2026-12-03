import { createContext, useContext } from 'react'

/**
 * Carries the per-response CSP nonce from the server entry into the document
 * shell. The client has no nonce; hydration keeps the server-rendered script
 * tags, so an undefined value there is expected.
 */
export const CspNonceContext = createContext<string | undefined>(undefined)

export function useCspNonce(): string | undefined {
  return useContext(CspNonceContext)
}
