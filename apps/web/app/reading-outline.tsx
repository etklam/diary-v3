import { defineCopy } from './locale-copy'
import type { TocEntry } from './markdown-toc'
import { Disclosure, DisclosureSummary, useUi } from './ui'

export const readingOutlineCopy = defineCopy(
  {
    contents: '段落大綱',
    readingTime: '約 {minutes} 分鐘閱讀',
  },
  {
    'zh-CN': {
      contents: '段落大纲',
      readingTime: '约 {minutes} 分钟阅读',
    },
    en: {
      contents: 'Contents',
      readingTime: '~{minutes} min read',
    },
  },
)

function OutlineList({ entries }: { entries: readonly TocEntry[] }) {
  return (
    <ol className="reading-toc-list">
      {entries.map(entry => (
        <li key={entry.id} className={entry.level === 3 ? 'is-sub' : undefined}>
          <a href={`#${entry.id}`}>{entry.text}</a>
        </li>
      ))}
    </ol>
  )
}

export function ReadingOutline({
  entries,
  variant = 'responsive',
}: {
  entries: readonly TocEntry[]
  variant?: 'responsive' | 'desktop' | 'mobile'
}) {
  const { locale } = useUi()
  const c = readingOutlineCopy[locale]
  if (entries.length < 3) return null

  return (
    <>
      {variant !== 'mobile' && (
        <nav className="reading-toc" data-testid="reading-toc" aria-label={c.contents}>
          <h2>{c.contents}</h2>
          <OutlineList entries={entries} />
        </nav>
      )}
      {variant !== 'desktop' && (
        <Disclosure className="reading-toc-mobile" data-testid="reading-toc-mobile">
          <DisclosureSummary>{c.contents}</DisclosureSummary>
          <nav aria-label={c.contents}>
            <OutlineList entries={entries} />
          </nav>
        </Disclosure>
      )}
    </>
  )
}
