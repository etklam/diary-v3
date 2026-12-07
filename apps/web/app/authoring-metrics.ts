const CJK_CHARACTER_REGEX = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu
const NON_CJK_WORD_REGEX = /[A-Za-z0-9]+(?:['’.-][A-Za-z0-9]+)*/gu

export type AuthoringTextCount = {
  cjkChars: number
  latinWords: number
  totalUnits: number
  chars: number
}

export type ShortcutKeyLike = {
  key: string
  metaKey: boolean
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
  isComposing?: boolean
}

export function countAuthoringText(text: string): AuthoringTextCount {
  const chars = text.length
  if (!text) return { cjkChars: 0, latinWords: 0, totalUnits: 0, chars: 0 }
  const cjkMatches = text.match(CJK_CHARACTER_REGEX)
  const cjkChars = cjkMatches ? cjkMatches.length : 0
  const withoutCjk = text.replace(CJK_CHARACTER_REGEX, ' ')
  const latinMatches = withoutCjk.match(NON_CJK_WORD_REGEX)
  const latinWords = latinMatches ? latinMatches.length : 0
  return {
    cjkChars,
    latinWords,
    totalUnits: cjkChars + latinWords,
    chars,
  }
}

export function isFormSubmitShortcut(event: ShortcutKeyLike): boolean {
  if (event.isComposing || event.altKey || event.shiftKey) return false
  if (!(event.metaKey || event.ctrlKey)) return false
  const key = event.key.toLowerCase()
  return key === 'enter' || key === 's'
}

export function matchMarkdownShortcut(event: ShortcutKeyLike): 'bold' | 'preview' | null {
  if (event.isComposing || event.altKey) return null
  if (!(event.metaKey || event.ctrlKey)) return null
  const key = event.key.toLowerCase()
  if (!event.shiftKey && key === 'b') return 'bold'
  if (event.shiftKey && key === 'p') return 'preview'
  return null
}

export function isEditableElement(target: EventTarget | null): boolean {
  if (typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
}
