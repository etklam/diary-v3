import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { unified } from 'unified'
import { countAuthoringText } from './authoring-metrics'

export type TocEntry = {
  id: string
  level: 2 | 3
  text: string
}

/**
 * Produces a deterministic URL-safe heading fragment preserving both Latin and
 * CJK letters/digits while normalizing punctuation and whitespace to hyphens.
 */
export function slugifyHeading(text: string): string {
  const normalized = text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]+/gu, '')
    .replace(/[\s_]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return normalized || 'section'
}

export function createSlugger(): (text: string) => string {
  const counts = new Map<string, number>()
  return (text: string) => {
    const base = slugifyHeading(text)
    const seen = counts.get(base) ?? 0
    counts.set(base, seen + 1)
    return seen === 0 ? base : `${base}-${seen + 1}`
  }
}

type MdastNode = {
  type?: string
  value?: string
  depth?: number
  children?: MdastNode[]
}

/** Parses with the same remark stack the renderer uses, so fences, entities,
 *  inline markup and raw HTML resolve exactly as they do for the heading id. */
const markdownParser = unified().use(remarkParse).use(remarkGfm)

/** Mirrors the renderer's text extraction: raw HTML is skipped, and an image
 *  contributes no text because its alt is an attribute rather than a text node. */
function headingText(node: MdastNode): string {
  if (node.type === 'text' || node.type === 'inlineCode') return node.value ?? ''
  if (node.type === 'html' || node.type === 'image' || node.type === 'imageReference') return ''
  return (node.children ?? []).map(headingText).join('')
}

function collectHeadings(node: MdastNode, slug: (text: string) => string, entries: TocEntry[]) {
  for (const child of node.children ?? []) {
    if (child.type === 'heading' && (child.depth === 2 || child.depth === 3)) {
      const text = headingText(child).trim()
      if (text) entries.push({ id: slug(text), level: child.depth, text })
      continue
    }
    collectHeadings(child, slug, entries)
  }
}

export function extractMarkdownToc(markdown: string): TocEntry[] {
  if (!markdown) return []
  const entries: TocEntry[] = []
  collectHeadings(markdownParser.parse(markdown) as unknown as MdastNode, createSlugger(), entries)
  return entries
}

export function estimateReadingMinutes(markdown: string): number {
  const { cjkChars, latinWords, totalUnits } = countAuthoringText(markdown)
  if (totalUnits === 0) return 0
  return Math.max(1, Math.ceil(cjkChars / 320 + latinWords / 200))
}
