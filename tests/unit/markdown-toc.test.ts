import { describe, expect, it } from 'vitest'
import {
  createSlugger,
  estimateReadingMinutes,
  extractMarkdownToc,
  slugifyHeading,
  type TocEntry,
} from '../../apps/web/app/markdown-toc'

describe('slugifyHeading', () => {
  it('lowercases and joins Latin words with single hyphens', () => {
    expect(slugifyHeading('Hello World')).toBe('hello-world')
    expect(slugifyHeading('  Hello   World  ')).toBe('hello-world')
  })

  it('preserves CJK letters', () => {
    expect(slugifyHeading('財報拆解與估值')).toBe('財報拆解與估值')
  })

  it('drops punctuation and normalizes the remaining separators', () => {
    expect(slugifyHeading('Q3 2026: Revenue & Margin (%)')).toBe('q3-2026-revenue-margin')
    expect(slugifyHeading('BTC/USD 與 2026 展望')).toBe('btcusd-與-2026-展望')
  })

  it('falls back to the literal section id when nothing survivable remains', () => {
    expect(slugifyHeading('')).toBe('section')
    expect(slugifyHeading('   ')).toBe('section')
    expect(slugifyHeading('!!!')).toBe('section')
  })
})

describe('createSlugger', () => {
  it('appends an increasing suffix to duplicate headings', () => {
    const slug = createSlugger()
    expect(slug('Alpha')).toBe('alpha')
    expect(slug('Alpha')).toBe('alpha-2')
    expect(slug('Alpha')).toBe('alpha-3')
  })

  it('scopes the counter to its own slugger', () => {
    expect(createSlugger()('Alpha')).toBe('alpha')
    expect(createSlugger()('Alpha')).toBe('alpha')
  })
})

describe('extractMarkdownToc', () => {
  it('keeps only level-two and level-three headings', () => {
    const markdown = [
      '# Document title',
      '## First section',
      'Body text',
      '### Sub section',
      '#### Too deep',
      '## Second section',
    ].join('\n')
    expect(extractMarkdownToc(markdown)).toEqual<TocEntry[]>([
      { id: 'first-section', level: 2, text: 'First section' },
      { id: 'sub-section', level: 3, text: 'Sub section' },
      { id: 'second-section', level: 2, text: 'Second section' },
    ])
  })

  it('skips headings inside backtick and tilde fences', () => {
    const markdown = [
      '## Before',
      '```md',
      '## Fenced backtick heading',
      '```',
      '~~~',
      '### Fenced tilde heading',
      '~~~',
      '## After',
    ].join('\n')
    expect(extractMarkdownToc(markdown).map(entry => entry.id)).toEqual(['before', 'after'])
  })

  it('strips inline bold, code and links from the heading text', () => {
    const markdown = '## **Bold** and `code` and [link](https://example.com) trailing'
    expect(extractMarkdownToc(markdown)).toEqual<TocEntry[]>([
      { id: 'bold-and-code-and-link-trailing', level: 2, text: 'Bold and code and link trailing' },
    ])
  })

  it('keeps intraword underscores so ids match the rendered heading', () => {
    expect(extractMarkdownToc('## gross_margin')).toEqual<TocEntry[]>([
      { id: 'gross-margin', level: 2, text: 'gross_margin' },
    ])
  })

  it('decodes entities exactly as the renderer does', () => {
    expect(extractMarkdownToc('## R&D &amp; margin')).toEqual<TocEntry[]>([
      { id: 'rd-margin', level: 2, text: 'R&D & margin' },
    ])
  })

  it('closes a fence only at its opener length', () => {
    const markdown = ['````md', '```', '## Nested example', '```', '````', '## After'].join('\n')
    expect(extractMarkdownToc(markdown).map(entry => entry.id)).toEqual(['after'])
  })

  it('includes quoted headings and skips raw HTML the renderer drops', () => {
    const markdown = ['> ## Quoted heading', '', '## <b>Bold</b> heading', '', '## ![Diagram](x.png) Setup'].join('\n')
    expect(extractMarkdownToc(markdown)).toEqual<TocEntry[]>([
      { id: 'quoted-heading', level: 2, text: 'Quoted heading' },
      { id: 'bold-heading', level: 2, text: 'Bold heading' },
      { id: 'setup', level: 2, text: 'Setup' },
    ])
  })

  it('produces deterministic unique ids for repeated headings', () => {
    const markdown = ['## Same', '### Same', '## Same'].join('\n')
    expect(extractMarkdownToc(markdown).map(entry => entry.id)).toEqual(['same', 'same-2', 'same-3'])
  })

  it('returns no entries for empty or heading-free markdown', () => {
    expect(extractMarkdownToc('')).toEqual([])
    expect(extractMarkdownToc('Just a paragraph.')).toEqual([])
  })
})

describe('estimateReadingMinutes', () => {
  it('returns zero for empty input', () => {
    expect(estimateReadingMinutes('')).toBe(0)
    expect(estimateReadingMinutes('   \n\n')).toBe(0)
  })

  it('returns at least one minute for a short entry in either script', () => {
    expect(estimateReadingMinutes('這是一段很短的文字。')).toBe(1)
    expect(estimateReadingMinutes('Hello world. This is short.')).toBe(1)
  })

  it('rounds mixed CJK and English content up to whole minutes', () => {
    const cjk = '投資'.repeat(200)
    const latin = Array.from({ length: 300 }, (_, index) => `word${index}`).join(' ')
    // 400 CJK characters / 320 + 300 Latin words / 200 = 2.75, so three minutes.
    expect(estimateReadingMinutes(`${cjk}\n\n${latin}`)).toBe(3)
  })
})
