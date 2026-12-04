export type DiarySearchMatchSource = 'title' | 'content' | 'thesis' | 'risk' | 'execution' | 'tag' | 'symbol'

export type DiarySearchSnippet = {
  source: DiarySearchMatchSource
  text: string
  matchStart: number
  matchEnd: number
}

function safeStart(value: string, offset: number) {
  return offset > 0 && offset < value.length && (value.charCodeAt(offset) & 0xfc00) === 0xdc00 ? offset - 1 : offset
}

function safeEnd(value: string, offset: number) {
  return offset > 0 &&
    offset < value.length &&
    (value.charCodeAt(offset - 1) & 0xfc00) === 0xd800 &&
    (value.charCodeAt(offset) & 0xfc00) === 0xdc00
    ? offset + 1
    : offset
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Return the first bounded substring match in field priority order. Offsets
 * are relative to the returned snippet so the Web client can render text
 * safely without HTML interpolation.
 *
 * The match is located with one case-insensitive native regex over the
 * original string, which keeps offsets exact for surrogate pairs and
 * case-fold expansions. The previous implementation lowercased the whole
 * field character-by-character and allocated two offset arrays per field;
 * that was O(content) with a large constant and blocked the event loop for
 * seconds on 500 KB diaries.
 */
export function diarySearchSnippet(
  fields: Array<{ source: DiarySearchMatchSource; value: string | null | undefined }>,
  query: string,
  maxLength = 240,
): DiarySearchSnippet | null {
  const trimmed = query.trim()
  if (!trimmed || maxLength < 1) return null
  let matcher: RegExp
  try {
    matcher = new RegExp(escapeRegExp(trimmed), 'iu')
  } catch {
    return null
  }
  for (const field of fields) {
    const value = field.value
    if (!value) continue
    matcher.lastIndex = 0
    const match = matcher.exec(value)
    if (!match) continue
    const matchStart = match.index
    const matchEnd = matchStart + match[0].length
    const matchLength = matchEnd - matchStart
    const boundedLength = Math.max(maxLength, matchLength)
    if (value.length <= boundedLength) return { source: field.source, text: value, matchStart, matchEnd }
    const contextBudget = boundedLength - matchLength
    let before = Math.min(Math.floor(contextBudget / 2), matchStart)
    let after = Math.min(contextBudget - before, value.length - matchEnd)
    const remaining = contextBudget - before - after
    if (remaining > 0) before += Math.min(remaining, matchStart - before)
    if (before + after < contextBudget)
      after += Math.min(contextBudget - before - after, value.length - matchEnd - after)
    const start = safeStart(value, matchStart - before)
    const end = safeEnd(value, matchEnd + after)
    const prefix = start > 0 ? '…' : ''
    const suffix = end < value.length ? '…' : ''
    return {
      source: field.source,
      text: `${prefix}${value.slice(start, end)}${suffix}`,
      matchStart: prefix.length + matchStart - start,
      matchEnd: prefix.length + matchEnd - start,
    }
  }
  return null
}
