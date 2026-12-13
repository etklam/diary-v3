import { useCallback, useEffect, useState } from 'react'

export type DiarySnippet = { id: string; name: string; content: string }

/** Snippets are device-local and scoped to the signed-in account. */
export function customSnippetsKey(accountId: string | null): string {
  return accountId ? `diary-quick-snippets:${accountId}` : ''
}

function isSnippet(item: unknown): item is DiarySnippet {
  if (!item || typeof item !== 'object') return false
  const row = item as Record<string, unknown>
  return typeof row.id === 'string' && typeof row.name === 'string' && typeof row.content === 'string'
}

export function readCustomSnippets(accountId: string | null): DiarySnippet[] {
  if (typeof window === 'undefined') return []
  const key = customSnippetsKey(accountId)
  if (!key) return []
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(value) ? value.filter(isSnippet) : []
  } catch {
    return []
  }
}

/** Persist the list; returns false when the device refused the write. */
export function writeCustomSnippets(accountId: string | null, value: DiarySnippet[]): boolean {
  const key = customSnippetsKey(accountId)
  if (!key) return true
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

/**
 * Account-scoped custom snippets with storage-backed CRUD.
 *
 * The list is re-read when the account changes so a composer that mounted
 * before the account resolved still picks up this device's snippets.
 */
export function useCustomSnippets(accountId: string | null) {
  const [snippets, setSnippets] = useState<DiarySnippet[]>(() => readCustomSnippets(accountId))

  useEffect(() => {
    setSnippets(readCustomSnippets(accountId))
  }, [accountId])

  const saveSnippets = useCallback(
    (value: DiarySnippet[]) => {
      setSnippets(value)
      return writeCustomSnippets(accountId, value)
    },
    [accountId],
  )

  return { snippets, saveSnippets }
}
