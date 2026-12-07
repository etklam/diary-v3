import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { isEditableElement } from './authoring-metrics'
import { defineCopy } from './locale-copy'
import { useSessionState } from './session'
import { useUi } from './ui'
import './shortcuts-dialog.css'

export const OPEN_SHORTCUTS_EVENT = 'diary-open-shortcuts'

const shortcutsCopy = defineCopy(
  {
    title: '鍵盤快捷鍵',
    intro: '在工作區與編輯表單中可用的快速鍵（輸入法組字期間不會誤觸）。',
    close: '關閉',
    workspaceSection: '全域工作區',
    editorSection: '寫作與表單',
    chartSection: '圖表瀏覽',
    items: {
      palette: '開啟搜尋與快速前往面板',
      quickCapture: '開啟隨手筆記（快速記錄）',
      shortcutsHelp: '開啟鍵盤快捷鍵說明',
      submitForm: '送出並儲存目前表單',
      saveForm: '儲存目前編輯表單',
      bold: '套用或包裹 Markdown 粗體',
      preview: '切換 Markdown 預覽 / 編寫',
      chartStep: '切換前一根 / 後一根 K 線或曲線資料點',
    },
  },
  {
    'zh-CN': {
      title: '键盘快捷键',
      intro: '在工作区与编辑表单中可用的快捷键（输入法组字期间不会误触）。',
      close: '关闭',
      workspaceSection: '全局工作区',
      editorSection: '写作与表单',
      chartSection: '图表浏览',
      items: {
        palette: '打开搜索与快速前往面板',
        quickCapture: '打开随手笔记（快速记录）',
        shortcutsHelp: '打开键盘快捷键说明',
        submitForm: '提交并保存当前表单',
        saveForm: '保存当前编辑表单',
        bold: '应用或包裹 Markdown 粗体',
        preview: '切换 Markdown 预览 / 编写',
        chartStep: '切换前一根 / 后一根 K 线或曲线数据点',
      },
    },
    en: {
      title: 'Keyboard shortcuts',
      intro:
        'Shortcuts across workspace navigation, authoring forms, and interactive charts (paused while IME composes).',
      close: 'Close',
      workspaceSection: 'Workspace',
      editorSection: 'Authoring & forms',
      chartSection: 'Charts',
      items: {
        palette: 'Open Search & Go palette',
        quickCapture: 'Open Quick note dialog',
        shortcutsHelp: 'Open keyboard shortcuts reference',
        submitForm: 'Submit and save active form',
        saveForm: 'Save active form',
        bold: 'Toggle Markdown bold formatting',
        preview: 'Toggle Markdown preview',
        chartStep: 'Step previous / next bar or chart point',
      },
    },
  },
)

export function ShortcutsDialog() {
  const { locale } = useUi()
  const c = shortcutsCopy[locale]
  const session = useSessionState()
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLElement | null>(null)
  const headingId = useId()
  const [open, setOpen] = useState(false)

  const close = useCallback(() => {
    setOpen(false)
    if (dialog.current?.open) dialog.current.close()
    requestAnimationFrame(() => trigger.current?.focus())
  }, [])

  const show = useCallback(() => {
    trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setOpen(true)
  }, [])

  useEffect(() => {
    if (session.authenticated !== true) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return
      if (event.key !== '?') return
      if (isEditableElement(event.target) || isEditableElement(document.activeElement)) return
      if (document.querySelector('dialog[open]')) return
      event.preventDefault()
      show()
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener(OPEN_SHORTCUTS_EVENT, show)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener(OPEN_SHORTCUTS_EVENT, show)
    }
  }, [session.authenticated, show])

  useEffect(() => {
    if (open && dialog.current && !dialog.current.open) dialog.current.showModal()
  }, [open])

  useEffect(() => {
    if (session.authenticated === false) close()
  }, [session.authenticated, close])

  if (session.authenticated !== true) return null

  const groups = [
    {
      heading: c.workspaceSection,
      rows: [
        { keys: ['⌘ / Ctrl', 'K'], label: c.items.palette },
        { keys: ['⌘ / Ctrl', 'J'], label: c.items.quickCapture },
        { keys: ['?'], label: c.items.shortcutsHelp },
      ],
    },
    {
      heading: c.editorSection,
      rows: [
        { keys: ['⌘ / Ctrl', 'Enter'], label: c.items.submitForm },
        { keys: ['⌘ / Ctrl', 'S'], label: c.items.saveForm },
        { keys: ['⌘ / Ctrl', 'B'], label: c.items.bold },
        { keys: ['⌘ / Ctrl', 'Shift', 'P'], label: c.items.preview },
      ],
    },
    {
      heading: c.chartSection,
      rows: [{ keys: ['←', '→'], label: c.items.chartStep }],
    },
  ]

  return (
    <dialog
      ref={dialog}
      className="shortcuts-dialog"
      data-testid="shortcuts-dialog"
      aria-labelledby={headingId}
      onCancel={event => {
        event.preventDefault()
        close()
      }}
      onClick={event => {
        if (event.target === event.currentTarget) close()
      }}
    >
      <div className="shortcuts-panel">
        <header className="shortcuts-header">
          <div>
            <h2 id={headingId}>{c.title}</h2>
            <p className="muted">{c.intro}</p>
          </div>
          <button type="button" className="secondary button-compact" onClick={close}>
            {c.close}
          </button>
        </header>
        <div className="shortcuts-groups">
          {groups.map(group => (
            <section key={group.heading} className="shortcuts-group">
              <h3>{group.heading}</h3>
              <dl className="shortcuts-list">
                {group.rows.map(row => (
                  <div key={row.label} className="shortcuts-row">
                    <dt>{row.label}</dt>
                    <dd>
                      {row.keys.map((keyLabel, index) => (
                        <span key={keyLabel} className="shortcuts-key-pair">
                          {index > 0 && <span className="shortcuts-sep">+</span>}
                          <kbd>{keyLabel}</kbd>
                        </span>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
    </dialog>
  )
}
