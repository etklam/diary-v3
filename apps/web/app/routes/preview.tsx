import NewDiary from './new'
import { useState, useRef } from 'react'
import { useUi } from '../ui'
import { defineCopy } from '../locale-copy'
import { Markdown } from '../markdown'
import { markdownFixture } from '../markdown-fixture'

// Design-preview fixtures live with the preview route: no other surface
// renders them, so they stay out of the shared UI dictionary.
const previewCopy = defineCopy(
  {
    sampleTitle: '回檔之後，還要等什麼數據？',
    sampleBody: '原本預期需求會回溫；這週數據還看不出來，先留現金觀望。',
    sampleReflection: '股價反彈不等於基本面轉強。下次進場前，先寫好能驗證看法的條件。',
    sampleEvidence: '合成觀察：本週需求數據仍未見回溫。',
    emptyPreview: '顯示空狀態',
    previewQuick: '開啟快速記錄',
  },
  {
    'zh-CN': {
      sampleTitle: '回调之后，还要等什么数据？',
      sampleBody: '原本预期需求会回暖；本周数据还看不出来，先留现金观望。',
      sampleReflection: '股价反弹不等于基本面转强。下次进场前，先写好能验证看法的条件。',
      sampleEvidence: '合成观察：本周需求数据仍未见回暖。',
      emptyPreview: '显示空状态',
      previewQuick: '打开快速记录',
    },
    en: {
      sampleTitle: 'What data am I waiting for after the pullback?',
      sampleBody: 'Entered expecting demand to turn. This week’s numbers are still mixed, so I am holding cash.',
      sampleReflection:
        'A price bounce does not prove the thesis. Next time, write down the data needed to confirm it.',
      sampleEvidence: 'Synthetic observation: weekly demand numbers have not turned yet.',
      emptyPreview: 'Show empty state',
      previewQuick: 'Open quick diary',
    },
  },
)

export default function Preview() {
  const { t, ready, locale } = useUi()
  const c = previewCopy[locale]
  const dialog = useRef<HTMLDialogElement>(null)
  const [empty, setEmpty] = useState(false)
  const [surface, setSurface] = useState<'overview' | 'company' | 'review' | 'markdown'>('overview')
  return (
    <section>
      <dialog ref={dialog} className="quick-dialog" aria-labelledby="quick-title" data-testid="quick-diary-dialog">
        <button type="button" className="secondary dialog-close" onClick={() => dialog.current?.close()}>
          {t('close')}
        </button>
        <NewDiary quick />
      </dialog>
      <p className="preview-notice">{t('synthetic')}</p>
      <button
        disabled={!ready}
        data-testid="open-quick-diary"
        onClick={() => {
          dialog.current?.showModal()
          dialog.current?.querySelector('textarea')?.focus()
        }}
      >
        {c.previewQuick}
      </button>
      <div className="preview-nav" aria-label={t('preview')}>
        {(['overview', 'company', 'review'] as const).map(value => (
          <button className="secondary" aria-pressed={surface === value} onClick={() => setSurface(value)} key={value}>
            {t(value)}
          </button>
        ))}
        <button className="secondary" aria-pressed={surface === 'markdown'} onClick={() => setSurface('markdown')}>
          Markdown
        </button>
      </div>
      <label className="preview-empty">
        <input
          type="checkbox"
          data-testid="preview-empty"
          checked={empty}
          onChange={event => setEmpty(event.target.checked)}
        />
        {c.emptyPreview}
      </label>
      <header className="page-heading">
        <h1>{surface === 'markdown' ? 'Markdown' : t(surface)}</h1>
        <time>2026-09-05</time>
      </header>
      {empty ? (
        <p role="status">{t('empty')}</p>
      ) : surface === 'markdown' ? (
        <div className="diary-reading">
          <Markdown>{markdownFixture}</Markdown>
        </div>
      ) : surface === 'overview' ? (
        <div className="split">
          <div>
            <section className="agenda-section">
              <h2>{t('attention')}</h2>
              <div className="agenda-row">
                <span className="status-label">{t('due')}</span>
                <h3>{c.sampleTitle}</h3>
                <p>2026-09-04</p>
              </div>
            </section>
            <section className="agenda-section">
              <h2>{t('recent')}</h2>
              <h3>{c.sampleTitle}</h3>
              <p>{c.sampleBody}</p>
            </section>
          </div>
          <aside className="context-panel">
            <h2>DEMO</h2>
            <p>{t('quote')}</p>
            <p className="muted">{t('noQuote')}</p>
          </aside>
        </div>
      ) : surface === 'company' ? (
        <>
          <h2>DEMO</h2>
          <p className="muted">{t('quote')}</p>
          <div className="split">
            <section className="agenda-section">
              <h3>{t('current')}</h3>
              <p>{c.sampleBody}</p>
            </section>
            <section className="agenda-section">
              <h3>{t('evidence')}</h3>
              <time>2026-09-04</time>
              <p>{c.sampleEvidence}</p>
            </section>
          </div>
        </>
      ) : (
        <div className="split">
          <section className="agenda-section">
            <h2>{t('original')}</h2>
            <time>2026-09-04</time>
            <h3>{c.sampleTitle}</h3>
            <p>{c.sampleBody}</p>
          </section>
          <section className="agenda-section">
            <h2>{t('reflection')}</h2>
            <time>2026-09-05</time>
            <p>{c.sampleReflection}</p>
          </section>
        </div>
      )}
      <div className="table-scroll" tabIndex={0} role="region" aria-label={t('table')} data-testid="wide-table">
        <table>
          <caption>{t('table')}</caption>
          <thead>
            <tr>
              <th>Symbol</th>
              <th>{t('date')}</th>
              <th>{t('observation')}</th>
              <th>{t('source')}</th>
              <th>{t('assessment')}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th>DEMO</th>
              <td>2026-09-04</td>
              <td>{c.sampleBody}</td>
              <td>{t('synthetic')}</td>
              <td>{c.sampleReflection}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  )
}
