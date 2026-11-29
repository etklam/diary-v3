import { describe, expect, it } from 'vitest'
import { applyMarkdownFormat } from '../../apps/web/app/authoring-controls'

describe('Frontend UX helpers', () => {
  it('applyMarkdownFormat wraps selected text or inserts placeholder with bold', () => {
    const wrapped = applyMarkdownFormat('hello world', 6, 11, 'bold')
    expect(wrapped.value).toBe('hello **world**')
    expect(wrapped.selectionStart).toBe(8)
    expect(wrapped.selectionEnd).toBe(13)

    const empty = applyMarkdownFormat('', 0, 0, 'bold')
    expect(empty.value).toBe('**text**')
    expect(empty.selectionStart).toBe(2)
    expect(empty.selectionEnd).toBe(6)
  })

  it('applyMarkdownFormat prefixes lines idempotently for heading, list, and quote', () => {
    const heading = applyMarkdownFormat('Thesis\nRisks', 0, 6, 'heading')
    expect(heading.value).toBe('## Thesis\nRisks')

    const multiList = applyMarkdownFormat('first\n- second', 0, 14, 'list')
    expect(multiList.value).toBe('- first\n- second')

    const quote = applyMarkdownFormat('line one\nline two', 2, 12, 'quote')
    expect(quote.value).toBe('> line one\n> line two')
  })

  it('applyMarkdownFormat inserts markdown table with caret in first body cell', () => {
    const empty = applyMarkdownFormat('', 0, 0, 'table')
    expect(empty.value).toBe('| Item | Note |\n| --- | --- |\n|  |  |')
    expect(empty.selectionStart).toBe(empty.selectionEnd)

    const appended = applyMarkdownFormat('Notes', 5, 5, 'table')
    expect(appended.value).toBe('Notes\n\n| Item | Note |\n| --- | --- |\n|  |  |')
  })
})
