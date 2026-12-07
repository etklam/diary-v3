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

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(\*\*|__|\*|_|~~)/g, '')
    .replace(/\\([\\`*_{}[\]()#+\-.!])/g, '$1')
    .trim()
}

export function extractMarkdownToc(markdown: string): TocEntry[] {
  if (!markdown) return []
  const lines = markdown.split(/\r?\n/u)
  const slug = createSlugger()
  const entries: TocEntry[] = []
  let activeFence: string | null = null

  for (const rawLine of lines) {
    const trimmed = rawLine.trim()
    const fenceMatch = /^(`{3,}|~{3,})/u.exec(trimmed)
    if (fenceMatch) {
      const marker = fenceMatch[1]!
      if (!activeFence) activeFence = marker[0]!
      else if (activeFence === marker[0] && marker.length >= 3) activeFence = null
      continue
    }
    if (activeFence) continue

    const headingMatch = /^\s{0,3}(#{2,3})\s+(.+?)\s*#*\s*$/u.exec(rawLine)
    if (!headingMatch) continue
    const level = headingMatch[1]!.length as 2 | 3
    const text = stripInlineMarkdown(headingMatch[2]!)
    if (!text) continue
    entries.push({ id: slug(text), level, text })
  }

  return entries
}

export function estimateReadingMinutes(markdown: string): number {
  const { cjkChars, latinWords, totalUnits } = countAuthoringText(markdown)
  if (totalUnits === 0) return 0
  return Math.max(1, Math.ceil(cjkChars / 320 + latinWords / 200))
}
