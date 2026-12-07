import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  countAuthoringText,
  isEditableElement,
  isFormSubmitShortcut,
  matchMarkdownShortcut,
  type ShortcutKeyLike,
} from '../../apps/web/app/authoring-metrics'

const shortcut = (overrides: Partial<ShortcutKeyLike> = {}): ShortcutKeyLike => ({
  key: 'Enter',
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...overrides,
})

describe('countAuthoringText', () => {
  it('returns zero counts for empty input', () => {
    expect(countAuthoringText('')).toEqual({ cjkChars: 0, latinWords: 0, totalUnits: 0, chars: 0 })
  })

  it('counts whitespace and punctuation as characters but not units', () => {
    expect(countAuthoringText('   ')).toEqual({ cjkChars: 0, latinWords: 0, totalUnits: 0, chars: 3 })
    expect(countAuthoringText('——，。')).toEqual({ cjkChars: 0, latinWords: 0, totalUnits: 0, chars: 4 })
  })

  it('counts each CJK character as one unit', () => {
    expect(countAuthoringText('你好世界')).toEqual({ cjkChars: 4, latinWords: 0, totalUnits: 4, chars: 4 })
  })

  it('counts Latin words and keeps internal apostrophes and hyphens', () => {
    const result = countAuthoringText("Hello world, it's state-of-the-art.")
    expect(result.latinWords).toBe(4)
    expect(result.cjkChars).toBe(0)
    expect(result.totalUnits).toBe(4)
    expect(result.chars).toBe("Hello world, it's state-of-the-art.".length)
  })

  it('counts a bare number as one Latin word', () => {
    expect(countAuthoringText('42')).toEqual({ cjkChars: 0, latinWords: 1, totalUnits: 1, chars: 2 })
  })

  it('mixes CJK characters and English alphanumeric words', () => {
    const result = countAuthoringText('NVDA 財報 Q3 2026：毛利 45.2%')
    expect(result.cjkChars).toBe(4)
    expect(result.latinWords).toBe(4)
    expect(result.totalUnits).toBe(8)
    expect(result.chars).toBe('NVDA 財報 Q3 2026：毛利 45.2%'.length)
  })
})

describe('isFormSubmitShortcut', () => {
  it('accepts Cmd+Enter, Ctrl+Enter, Cmd+S and Ctrl+S', () => {
    expect(isFormSubmitShortcut(shortcut({ key: 'Enter', metaKey: true }))).toBe(true)
    expect(isFormSubmitShortcut(shortcut({ key: 'Enter', ctrlKey: true }))).toBe(true)
    expect(isFormSubmitShortcut(shortcut({ key: 's', metaKey: true }))).toBe(true)
    expect(isFormSubmitShortcut(shortcut({ key: 'S', ctrlKey: true }))).toBe(true)
  })

  it('ignores Shift, Alt and composition', () => {
    expect(isFormSubmitShortcut(shortcut({ key: 'Enter', metaKey: true, shiftKey: true }))).toBe(false)
    expect(isFormSubmitShortcut(shortcut({ key: 'Enter', metaKey: true, altKey: true }))).toBe(false)
    expect(isFormSubmitShortcut(shortcut({ key: 'Enter', metaKey: true, isComposing: true }))).toBe(false)
  })

  it('requires a platform modifier', () => {
    expect(isFormSubmitShortcut(shortcut({ key: 'Enter' }))).toBe(false)
    expect(isFormSubmitShortcut(shortcut({ key: 's' }))).toBe(false)
  })

  it('ignores other keys even with a modifier', () => {
    expect(isFormSubmitShortcut(shortcut({ key: 'k', metaKey: true }))).toBe(false)
  })
})

describe('matchMarkdownShortcut', () => {
  it('maps Cmd/Ctrl+B to bold', () => {
    expect(matchMarkdownShortcut(shortcut({ key: 'b', metaKey: true }))).toBe('bold')
    expect(matchMarkdownShortcut(shortcut({ key: 'B', ctrlKey: true }))).toBe('bold')
  })

  it('maps Cmd/Ctrl+Shift+P to preview', () => {
    expect(matchMarkdownShortcut(shortcut({ key: 'p', metaKey: true, shiftKey: true }))).toBe('preview')
    expect(matchMarkdownShortcut(shortcut({ key: 'P', ctrlKey: true, shiftKey: true }))).toBe('preview')
  })

  it('ignores the wrong modifier combination', () => {
    expect(matchMarkdownShortcut(shortcut({ key: 'b', metaKey: true, shiftKey: true }))).toBeNull()
    expect(matchMarkdownShortcut(shortcut({ key: 'p', metaKey: true }))).toBeNull()
    expect(matchMarkdownShortcut(shortcut({ key: 'b' }))).toBeNull()
  })

  it('ignores composition and Alt', () => {
    expect(matchMarkdownShortcut(shortcut({ key: 'b', metaKey: true, isComposing: true }))).toBeNull()
    expect(matchMarkdownShortcut(shortcut({ key: 'b', metaKey: true, altKey: true }))).toBeNull()
    expect(matchMarkdownShortcut(shortcut({ key: 'p', metaKey: true, shiftKey: true, isComposing: true }))).toBeNull()
  })
})

describe('isEditableElement', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('returns false when there is no DOM', () => {
    expect(isEditableElement(null)).toBe(false)
    expect(isEditableElement({ tagName: 'INPUT' } as unknown as EventTarget)).toBe(false)
  })

  it('recognizes contenteditable and form controls', () => {
    class FakeHTMLElement {
      isContentEditable = false
      constructor(public tagName: string) {}
    }
    vi.stubGlobal('HTMLElement', FakeHTMLElement)

    const editable = new FakeHTMLElement('DIV') as unknown as EventTarget & { isContentEditable: boolean }
    editable.isContentEditable = true
    expect(isEditableElement(editable)).toBe(true)
    expect(isEditableElement(new FakeHTMLElement('INPUT') as unknown as EventTarget)).toBe(true)
    expect(isEditableElement(new FakeHTMLElement('TEXTAREA') as unknown as EventTarget)).toBe(true)
    expect(isEditableElement(new FakeHTMLElement('SELECT') as unknown as EventTarget)).toBe(true)
    expect(isEditableElement(new FakeHTMLElement('DIV') as unknown as EventTarget)).toBe(false)
  })
})
