import { useEffect, useState } from 'react'
import { defineCopy } from './locale-copy'
import { useUi } from './ui'

const copyMarkdownCopy = defineCopy(
  {
    copy: '複製 Markdown',
    copied: '已複製 Markdown',
    fallbackHint: '瀏覽器不允許自動複製，請從下方手動全選複製。',
    fallbackLabel: 'Markdown 原文',
  },
  {
    'zh-CN': {
      copy: '复制 Markdown',
      copied: '已复制 Markdown',
      fallbackHint: '浏览器不允许自动复制，请从下方手动全选复制。',
      fallbackLabel: 'Markdown 原文',
    },
    en: {
      copy: 'Copy Markdown',
      copied: 'Markdown copied',
      fallbackHint: 'Clipboard access is unavailable here. Select and copy the Markdown below.',
      fallbackLabel: 'Markdown source',
    },
  },
)

export function CopyMarkdownButton({
  markdown,
  className = 'quiet-button button-compact',
  testId,
}: {
  markdown: string
  className?: string
  testId?: string
}) {
  const { locale } = useUi()
  const c = copyMarkdownCopy[locale]
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')

  useEffect(() => {
    setState('idle')
  }, [markdown])

  useEffect(() => {
    if (state !== 'copied') return
    const timer = window.setTimeout(() => setState('idle'), 2500)
    return () => window.clearTimeout(timer)
  }, [state])

  async function handleCopy() {
    if (!markdown) return
    try {
      if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
        throw new Error('Clipboard unavailable')
      }
      await navigator.clipboard.writeText(markdown)
      setState('copied')
    } catch {
      setState('failed')
    }
  }

  return (
    <span className="copy-markdown-bar">
      <button type="button" className={className} data-testid={testId} onClick={() => void handleCopy()}>
        {state === 'copied' ? c.copied : c.copy}
      </button>
      {state === 'copied' && (
        <span className="sr-only" role="status">
          {c.copied}
        </span>
      )}
      {state === 'failed' && (
        <div className="copy-markdown-fallback" data-testid={testId ? `${testId}-fallback` : undefined}>
          <label>
            {c.fallbackLabel}
            <textarea
              aria-label={c.fallbackLabel}
              readOnly
              rows={6}
              value={markdown}
              onFocus={event => event.currentTarget.select()}
            />
          </label>
          <p className="muted" role="status">
            {c.fallbackHint}
          </p>
        </div>
      )}
    </span>
  )
}
