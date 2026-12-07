import { type KeyboardEvent, type ReactNode } from 'react'
import { countAuthoringText, isFormSubmitShortcut, matchMarkdownShortcut } from './authoring-metrics'
import { defineCopy } from './locale-copy'
import { useUi } from './ui'
import './authoring.css'

/**
 * Controls shared by the two authoring paths (`/diaries/quick`, the Cmd/Ctrl+J
 * dialog and `/diaries/new`). Presentation only: each path keeps its own write
 * machine, and passes state in and out through these props.
 */
export const authoringCopy = {
  en: {
    tags: 'Tags (one per line or comma)',
    recentTags: 'Recent tags',
    preview: 'Preview Markdown',
    writing: 'Back to writing',
    previewRegion: 'Markdown preview',
    formatHeading: 'Heading',
    formatBold: 'Bold',
    formatList: 'Bullet list',
    formatQuote: 'Quote',
    formatTable: 'Table',
  },
  'zh-TW': {
    tags: '標籤（每行一個，或以逗號分隔）',
    recentTags: '最近使用的標籤',
    preview: '預覽 Markdown',
    writing: '回到編寫',
    previewRegion: 'Markdown 預覽',
    formatHeading: '標題',
    formatBold: '粗體',
    formatList: '項目清單',
    formatQuote: '引用',
    formatTable: '表格',
  },
  'zh-CN': {
    tags: '标签（每行一个，或以逗号分隔）',
    recentTags: '最近使用的标签',
    preview: '预览 Markdown',
    writing: '回到编写',
    previewRegion: 'Markdown 预览',
    formatHeading: '标题',
    formatBold: '粗体',
    formatList: '项目列表',
    formatQuote: '引用',
    formatTable: '表格',
  },
}

export type MarkdownFormatAction = 'heading' | 'bold' | 'list' | 'quote' | 'table'

export function applyMarkdownFormat(
  text: string,
  selectionStart: number,
  selectionEnd: number,
  action: MarkdownFormatAction,
): { value: string; selectionStart: number; selectionEnd: number } {
  const start = Math.max(0, Math.min(selectionStart, text.length))
  const end = Math.max(start, Math.min(selectionEnd, text.length))
  const before = text.slice(0, start)
  const selected = text.slice(start, end)
  const after = text.slice(end)

  if (action === 'bold') {
    const inner = selected || 'text'
    const inserted = `**${inner}**`
    return {
      value: `${before}${inserted}${after}`,
      selectionStart: start + 2,
      selectionEnd: start + 2 + inner.length,
    }
  }

  if (action === 'table') {
    const table = '| Item | Note |\n| --- | --- |\n|  |  |'
    const prefix = before && !before.endsWith('\n') ? '\n\n' : before && !before.endsWith('\n\n') ? '\n' : ''
    const suffix = after && !after.startsWith('\n') ? '\n' : ''
    const value = `${before}${prefix}${table}${suffix}${after}`
    const caret = before.length + prefix.length + table.indexOf('|  |  |') + 2
    return { value, selectionStart: caret, selectionEnd: caret }
  }

  const linePrefix = action === 'heading' ? '## ' : action === 'list' ? '- ' : '> '
  const lineStart = before.lastIndexOf('\n') + 1
  const lineEndOffset = after.indexOf('\n')
  const lineEnd = lineEndOffset < 0 ? text.length : end + lineEndOffset
  const block = text.slice(lineStart, lineEnd)
  const formatted = block
    .split('\n')
    .map(line => (line.startsWith(linePrefix) ? line : `${linePrefix}${line}`))
    .join('\n')
  const value = `${text.slice(0, lineStart)}${formatted}${text.slice(lineEnd)}`
  return {
    value,
    selectionStart: lineStart + formatted.length,
    selectionEnd: lineStart + formatted.length,
  }
}

/**
 * One tag model for both paths. A person typing `growth, china` means two tags;
 * splitting on newlines alone stored that literally as one, and offered it back
 * as a suggestion forever.
 */
export function splitTags(value: string) {
  return value
    .split(/[\n,，、]/)
    .map(tag => tag.trim())
    .filter(Boolean)
}
export function joinTags(tags: readonly string[]) {
  return tags.filter(tag => tag.trim()).join('\n')
}

export function TagField({
  id,
  value,
  onChange,
  recent,
  selected,
  onToggle,
  invalid,
  errorId,
}: {
  id: string
  value: string
  onChange: (value: string) => void
  recent: readonly string[]
  selected: readonly string[]
  onToggle: (tag: string) => void
  invalid?: boolean
  errorId?: string
}) {
  const { locale } = useUi(),
    c = authoringCopy[locale]
  return (
    <div className="authoring-tags">
      <div className="authoring-field">
        <label htmlFor={id}>{c.tags}</label>
        <textarea
          id={id}
          rows={2}
          maxLength={2000}
          value={value}
          onChange={event => onChange(event.target.value)}
          aria-invalid={invalid}
          aria-describedby={errorId}
        />
      </div>
      {recent.length > 0 && (
        <fieldset className="recent-tags">
          <legend>{c.recentTags}</legend>
          <div className="recent-tag-list">
            {recent.map(tag => (
              <button
                type="button"
                className="secondary button-compact"
                key={tag}
                aria-pressed={selected.includes(tag)}
                onClick={() => onToggle(tag)}
              >
                {tag}
              </button>
            ))}
          </div>
        </fieldset>
      )}
    </div>
  )
}

/** The row bound to the writing area: the same tools in the same place on both paths. */
const FORMAT_BUTTONS: ReadonlyArray<{
  action: MarkdownFormatAction
  token: string
  key: keyof typeof authoringCopy.en
}> = [
  { action: 'heading', token: 'H2', key: 'formatHeading' },
  { action: 'bold', token: 'B', key: 'formatBold' },
  { action: 'list', token: '•', key: 'formatList' },
  { action: 'quote', token: '>', key: 'formatQuote' },
  { action: 'table', token: '⊞', key: 'formatTable' },
]

export function onFormSubmitShortcut(event: KeyboardEvent<HTMLFormElement>, blocked = false) {
  if (event.defaultPrevented) return
  if (
    !isFormSubmitShortcut({
      key: event.key,
      metaKey: event.metaKey,
      ctrlKey: event.ctrlKey,
      altKey: event.altKey,
      shiftKey: event.shiftKey,
      isComposing: event.nativeEvent.isComposing,
    })
  )
    return
  event.preventDefault()
  if (!blocked) event.currentTarget.requestSubmit()
}

export function onMarkdownShortcut(
  event: KeyboardEvent,
  {
    canFormat,
    onFormat,
    onTogglePreview,
  }: {
    canFormat?: boolean
    onFormat?: (action: MarkdownFormatAction) => void
    onTogglePreview: () => void
  },
) {
  if (event.defaultPrevented) return
  const matched = matchMarkdownShortcut({
    key: event.key,
    metaKey: event.metaKey,
    ctrlKey: event.ctrlKey,
    altKey: event.altKey,
    shiftKey: event.shiftKey,
    isComposing: event.nativeEvent.isComposing,
  })
  if (!matched) return
  if (matched === 'bold') {
    if (!canFormat || !onFormat) return
    event.preventDefault()
    onFormat('bold')
    return
  }
  event.preventDefault()
  onTogglePreview()
}

const authoringCountCopy = defineCopy(
  {
    count: '{units} 詞 · {chars} 字',
  },
  {
    'zh-CN': {
      count: '{units} 词 · {chars} 字',
    },
    en: {
      count: '{units}w · {chars}c',
    },
  },
)

export function WritingToolbar({
  preview,
  onTogglePreview,
  onFormat,
  text,
  children,
  status,
}: {
  preview: boolean
  onTogglePreview: () => void
  onFormat?: (action: MarkdownFormatAction) => void
  text?: string
  children?: ReactNode
  status?: ReactNode
}) {
  const { locale } = useUi(),
    c = authoringCopy[locale],
    countLabels = authoringCountCopy[locale]
  const counts = typeof text === 'string' ? countAuthoringText(text) : null
  return (
    <div className="writing-toolbar">
      <button type="button" className="quiet-button button-compact" aria-pressed={preview} onClick={onTogglePreview}>
        {preview ? c.writing : c.preview}
      </button>
      {!preview && onFormat && (
        <span className="writing-format-group">
          {FORMAT_BUTTONS.map(item => (
            <button
              key={item.action}
              type="button"
              className="quiet-button button-compact writing-format-button"
              aria-label={c[item.key]}
              title={item.action === 'bold' ? `${c[item.key]} (⌘/Ctrl+B)` : c[item.key]}
              onClick={() => onFormat(item.action)}
            >
              {item.token}
            </button>
          ))}
        </span>
      )}
      {children}
      {counts !== null && (
        <span className="authoring-count" data-testid="authoring-count">
          {countLabels.count.replace('{units}', String(counts.totalUnits)).replace('{chars}', String(counts.chars))}
        </span>
      )}
      {status}
    </div>
  )
}
