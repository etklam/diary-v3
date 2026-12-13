import { useEffect, useRef, useState, type RefObject } from 'react'
import { Link } from 'react-router'
import { diarySummaryListResponseSchema, type DiarySummary } from '@diary/contracts/diary-summary'
import { apiFailure, FailureNotice, type Failure } from './api-error'
import { defineCopy } from './locale-copy'
import { api, useUi } from './ui'
import './workspace-forms.css'

export type PickerDiary = Pick<DiarySummary, 'id' | 'title' | 'date' | 'stockSymbols'>

const pickerCopy = defineCopy(
  {
    none: '未關聯日記。',
    pickerLinked: '已連結日記',
    pickerRemove: '移除關聯',
    pickerOpen: '選擇日記',
    pickerTitle: '選擇要關聯的日記',
    pickerCancel: '關閉',
    pickerSearch: '搜尋標題或內容',
    pickerSymbol: '股票代號',
    pickerFrom: '開始日期',
    pickerTo: '結束日期',
    pickerClear: '清除篩選',
    pickerLoading: '正在搜尋日記…',
    pickerEmpty: '找不到符合條件的日記。',
    pickerSelect: '選擇',
    pickerPage: '第',
    previous: '上一頁',
    next: '下一頁',
  },
  {
    'zh-CN': {
      none: '未关联日记。',
      pickerLinked: '已关联日记',
      pickerRemove: '移除关联',
      pickerOpen: '选择日记',
      pickerTitle: '选择要关联的日记',
      pickerCancel: '关闭',
      pickerSearch: '搜索标题或内容',
      pickerSymbol: '股票代码',
      pickerFrom: '开始日期',
      pickerTo: '结束日期',
      pickerClear: '清除筛选',
      pickerLoading: '正在搜索日记…',
      pickerEmpty: '找不到符合条件的日记。',
      pickerSelect: '选择',
      pickerPage: '第',
      previous: '上一页',
      next: '下一页',
    },
    en: {
      none: 'No diary linked.',
      pickerLinked: 'Linked diary',
      pickerRemove: 'Unlink',
      pickerOpen: 'Choose diary',
      pickerTitle: 'Choose a diary',
      pickerCancel: 'Close',
      pickerSearch: 'Search title or content',
      pickerSymbol: 'Ticker symbol',
      pickerFrom: 'From',
      pickerTo: 'To',
      pickerClear: 'Clear filters',
      pickerLoading: 'Searching diaries…',
      pickerEmpty: 'No matching diaries.',
      pickerSelect: 'Select',
      pickerPage: 'Page',
      previous: 'Previous',
      next: 'Next',
    },
  },
)

export function DiaryPicker({
  value,
  onChange,
  triggerRef,
}: {
  value: PickerDiary | null
  onChange: (diary: PickerDiary | null) => void
  triggerRef?: RefObject<HTMLButtonElement | null>
}) {
  const { locale, t } = useUi()
  const c = pickerCopy[locale]
  const dialog = useRef<HTMLDialogElement>(null)
  const localTrigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [symbol, setSymbol] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [page, setPage] = useState(1)
  const [result, setResult] = useState<ReturnType<typeof diarySummaryListResponseSchema.parse> | null>(null)
  const [error, setError] = useState<Failure | null>(null)
  const [loading, setLoading] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const composing = useRef(false)
  const translate = useRef(t)
  translate.current = t

  function assignTriggerRef(node: HTMLButtonElement | null) {
    localTrigger.current = node
    if (triggerRef) triggerRef.current = node
  }

  useEffect(() => {
    if (open) {
      if (!dialog.current?.open) dialog.current?.showModal()
    } else if (dialog.current?.open) {
      dialog.current.close()
      localTrigger.current?.focus()
    }
  }, [open])

  useEffect(() => {
    if (!open || composing.current) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      setLoading(true)
      setError(null)
      api
        .GET('/api/diaries/summary', {
          params: {
            query: {
              page,
              limit: 20,
              sortBy: 'date-desc',
              ...(search.trim() ? { search: search.trim() } : {}),
              ...(symbol.trim() ? { symbol: symbol.trim() } : {}),
              ...(dateFrom ? { dateFrom } : {}),
              ...(dateTo ? { dateTo } : {}),
            },
          },
          signal: controller.signal,
        })
        .then(response => {
          if (controller.signal.aborted) return
          if (response.response.ok && response.data) {
            const parsed = diarySummaryListResponseSchema.safeParse(response.data)
            if (parsed.success) setResult(parsed.data)
            else setError({ message: translate.current('failed'), code: 'SYS_VALIDATION_ERROR', fields: [] })
          } else setError(apiFailure(response.error, translate.current('failed')))
        })
        .catch(() => {
          if (!controller.signal.aborted) setError(apiFailure(null, translate.current('connection')))
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false)
        })
    }, 300)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [open, page, search, symbol, dateFrom, dateTo, refresh])

  function openPicker() {
    setResult(null)
    setError(null)
    setLoading(true)
    setPage(1)
    setOpen(true)
  }
  function closePicker() {
    setOpen(false)
  }
  function updateQuery(setter: (value: string) => void, next: string) {
    setter(next)
    setPage(1)
    setResult(null)
    setError(null)
    setLoading(true)
  }
  function clearFilters() {
    setSearch('')
    setSearchInput('')
    setSymbol('')
    setDateFrom('')
    setDateTo('')
    setPage(1)
    setResult(null)
    setError(null)
    setLoading(true)
  }
  function retryPicker() {
    setResult(null)
    setError(null)
    setLoading(true)
    setRefresh(value => value + 1)
  }
  function select(diary: DiarySummary) {
    onChange({ id: diary.id, title: diary.title, date: diary.date, stockSymbols: diary.stockSymbols })
    closePicker()
  }

  return (
    <div className="diary-picker">
      {value ? (
        <div className="linked-diary">
          <span className="muted">{c.pickerLinked}</span>
          <Link to={`/diaries/${value.id}`}>
            {value.title} · {value.date}
          </Link>
          <button type="button" className="secondary" onClick={() => onChange(null)}>
            {c.pickerRemove}
          </button>
        </div>
      ) : (
        <p className="muted">{c.none}</p>
      )}
      <button ref={assignTriggerRef} type="button" className="secondary" onClick={openPicker}>
        {c.pickerOpen}
      </button>
      <dialog
        ref={dialog}
        className="plan-dialog"
        aria-labelledby="diary-picker-title"
        onCancel={event => {
          event.preventDefault()
          closePicker()
        }}
      >
        <header className="plan-dialog-header">
          <h2 id="diary-picker-title">{c.pickerTitle}</h2>
          <button type="button" className="secondary" onClick={closePicker}>
            {c.pickerCancel}
          </button>
        </header>
        <div className="picker-filters">
          <label>
            {c.pickerSearch}
            <input
              type="search"
              value={searchInput}
              maxLength={500}
              onCompositionStart={() => {
                composing.current = true
              }}
              onCompositionEnd={event => {
                composing.current = false
                const next = event.currentTarget.value
                setSearchInput(next)
                updateQuery(setSearch, next)
              }}
              onChange={event => {
                const next = event.target.value
                setSearchInput(next)
                if (!composing.current) updateQuery(setSearch, next)
              }}
            />
          </label>
          <label>
            {c.pickerSymbol}
            <input value={symbol} maxLength={20} onChange={event => updateQuery(setSymbol, event.target.value)} />
          </label>
          <label>
            {c.pickerFrom}
            <input type="date" value={dateFrom} onChange={event => updateQuery(setDateFrom, event.target.value)} />
          </label>
          <label>
            {c.pickerTo}
            <input type="date" value={dateTo} onChange={event => updateQuery(setDateTo, event.target.value)} />
          </label>
          <button type="button" className="secondary" onClick={clearFilters}>
            {c.pickerClear}
          </button>
        </div>
        <div className="picker-results" aria-busy={loading}>
          {loading && <p role="status">{c.pickerLoading}</p>}
          {error && (
            <>
              <FailureNotice failure={error} id="diary-picker-error" />
              <button type="button" className="secondary" onClick={retryPicker}>
                {t('retry')}
              </button>
            </>
          )}
          {!loading && !error && result?.data.length === 0 && <p role="status">{c.pickerEmpty}</p>}
          {!loading && result && result.data.length > 0 && (
            <ul className="picker-list">
              {result.data.map(diary => (
                <li key={diary.id}>
                  <div>
                    <strong>{diary.title}</strong>
                    <time dateTime={diary.date}>{diary.date}</time>
                    {diary.stockSymbols.length > 0 && <span className="muted">{diary.stockSymbols.join(', ')}</span>}
                  </div>
                  <button type="button" disabled={loading} onClick={() => select(diary)}>
                    {c.pickerSelect}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {!loading && result && result.pagination.totalPages > 0 && (
          <nav className="plan-pagination" aria-label={c.pickerTitle}>
            <button
              type="button"
              className="secondary"
              disabled={loading || page <= 1}
              onClick={() => setPage(current => current - 1)}
            >
              {c.previous}
            </button>
            <span>
              {c.pickerPage} {page} / {result.pagination.totalPages}
            </span>
            <button
              type="button"
              className="secondary"
              disabled={loading || page >= result.pagination.totalPages}
              onClick={() => setPage(current => current + 1)}
            >
              {c.next}
            </button>
          </nav>
        )}
      </dialog>
    </div>
  )
}
