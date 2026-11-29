import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { Link } from 'react-router'
import { tradeImportResponseSchema, type TradeImportResponse } from '@diary/contracts/export-import'
import {
  inferTradeCsvColumns,
  mapTradeCsvRows,
  parseCsvRecords,
  type TradeCsvColumnMapping,
  type TradeCsvField,
} from '@diary/domain/trade-csv'
import { apiFailure, FailureNotice, type Failure } from './api-error'
import { defineCopy } from './locale-copy'
import { formatAmount, formatCount, formatQuantity } from './market-display'
import { sessionFetch, signInPath } from './session'
import { ActionButton, Disclosure, DisclosureSummary, api, useUi } from './ui'

const CSV_FIELDS: readonly TradeCsvField[] = [
  'date',
  'symbol',
  'type',
  'quantity',
  'price',
  'strategy',
  'emotion',
  'notes',
]

const dataToolsCopy = defineCopy(
  {
    title: '資料匯出與批次匯入',
    intro: '匯出完整日記與全部交易紀錄備份，或透過 CSV 批次匯入歷史交易並自動建立／追加每日日記。',
    exportDiariesJson: '匯出日記（JSON）',
    exportDiariesMd: '匯出日記（Markdown）',
    exportAllTrades: '匯出全部交易（CSV）',
    exportReady: '已完成檔案準備並開始下載。',
    importTitle: '批次匯入交易 CSV',
    importHint: '必須對應日期、股票代號、買賣類型（BUY/SELL）、數量、價格欄位；策略、情緒與備註為選填。',
    fileLabel: '選擇 CSV 檔案',
    pasteLabel: '或直接貼上 CSV 內容',
    hasHeader: '第一列為欄位標題',
    unmapped: '未對應',
    columnPrefix: '第',
    columnSuffix: '欄',
    field_date: '日期*',
    field_symbol: '股票代號*',
    field_type: '買賣別*',
    field_quantity: '數量*',
    field_price: '成交價*',
    field_strategy: '策略',
    field_emotion: '情緒',
    field_notes: '備註',
    previewTitle: '預覽前幾筆可匯入資料',
    rowCount: '可匯入筆數',
    errorCount: '格式錯誤筆數',
    colDate: '日期',
    colSymbol: '代號',
    colType: '方向',
    colQuantity: '數量',
    colPrice: '價格',
    colStrategy: '策略',
    importAction: '確認匯入交易',
    importSuccess: '匯入完成：共寫入 {tx} 筆交易，新建 {created} 篇日記，追加 {appended} 篇日記。',
    clearCsv: '清除內容',
  },
  {
    'zh-CN': {
      title: '数据导出与批量导入',
      intro: '导出完整日记与全部交易记录备份，或通过 CSV 批量导入历史交易并自动创建/追加每日日记。',
      exportDiariesJson: '导出日记（JSON）',
      exportDiariesMd: '导出日记（Markdown）',
      exportAllTrades: '导出全部交易（CSV）',
      exportReady: '已完成文件准备并开始下载。',
      importTitle: '批量导入交易 CSV',
      importHint: '必须映射日期、股票代码、买卖类型（BUY/SELL）、数量、价格字段；策略、情绪与备注为选填。',
      fileLabel: '选择 CSV 文件',
      pasteLabel: '或直接粘贴 CSV 内容',
      hasHeader: '第一行为字段标题',
      unmapped: '未映射',
      columnPrefix: '第',
      columnSuffix: '列',
      field_date: '日期*',
      field_symbol: '股票代码*',
      field_type: '买卖别*',
      field_quantity: '数量*',
      field_price: '成交价*',
      field_strategy: '策略',
      field_emotion: '情绪',
      field_notes: '备注',
      previewTitle: '预览前几条可导入数据',
      rowCount: '可导入条数',
      errorCount: '格式错误条数',
      colDate: '日期',
      colSymbol: '代码',
      colType: '方向',
      colQuantity: '数量',
      colPrice: '价格',
      colStrategy: '策略',
      importAction: '确认导入交易',
      importSuccess: '导入完成：共写入 {tx} 笔交易，新建 {created} 篇日记，追加 {appended} 篇日记。',
      clearCsv: '清空内容',
    },
    en: {
      title: 'Export & batch import',
      intro:
        'Download full backups of your diaries and ledger transactions, or import historical trades from CSV into per-day diaries.',
      exportDiariesJson: 'Export diaries (JSON)',
      exportDiariesMd: 'Export diaries (Markdown)',
      exportAllTrades: 'Export all trades (CSV)',
      exportReady: 'Download started.',
      importTitle: 'Batch import trades from CSV',
      importHint:
        'Map date, symbol, type (BUY/SELL), quantity, and price columns; strategy, emotion, and notes are optional.',
      fileLabel: 'Choose CSV file',
      pasteLabel: 'Or paste CSV text',
      hasHeader: 'First row contains column headers',
      unmapped: 'Unmapped',
      columnPrefix: 'Column ',
      columnSuffix: '',
      field_date: 'Date*',
      field_symbol: 'Symbol*',
      field_type: 'Type*',
      field_quantity: 'Quantity*',
      field_price: 'Price*',
      field_strategy: 'Strategy',
      field_emotion: 'Emotion',
      field_notes: 'Notes',
      previewTitle: 'Preview rows to import',
      rowCount: 'Valid rows',
      errorCount: 'Row errors',
      colDate: 'Date',
      colSymbol: 'Symbol',
      colType: 'Type',
      colQuantity: 'Quantity',
      colPrice: 'Price',
      colStrategy: 'Strategy',
      importAction: 'Import trades',
      importSuccess: 'Imported {tx} trades ({created} diaries created, {appended} appended).',
      clearCsv: 'Clear',
    },
  },
)

type ExportKind = 'json' | 'markdown' | 'csv'

export function AccountDataTools() {
  const { locale, t } = useUi()
  const c = dataToolsCopy[locale]
  const [exportPending, setExportPending] = useState<ExportKind | null>(null)
  const [exportReady, setExportReady] = useState(false)
  const [exportError, setExportError] = useState<Failure | null>(null)
  const exportController = useRef<AbortController | null>(null)

  const [csvText, setCsvText] = useState('')
  const [hasHeader, setHasHeader] = useState(true)
  const [mappingOverrides, setMappingOverrides] = useState<Partial<TradeCsvColumnMapping>>({})
  const [importing, setImporting] = useState(false)
  const [importError, setImportError] = useState<Failure | null>(null)
  const [importResult, setImportResult] = useState<TradeImportResponse | null>(null)
  const importController = useRef<AbortController | null>(null)

  useEffect(
    () => () => {
      exportController.current?.abort()
      importController.current?.abort()
    },
    [],
  )

  const records = useMemo(() => parseCsvRecords(csvText), [csvText])
  const headers = useMemo(() => records[0] ?? [], [records])
  const inferredMapping = useMemo(
    () =>
      hasHeader
        ? inferTradeCsvColumns(headers)
        : {
            symbol: null,
            type: null,
            quantity: null,
            price: null,
            date: null,
            strategy: null,
            emotion: null,
            notes: null,
          },
    [hasHeader, headers],
  )
  const mapping = useMemo<TradeCsvColumnMapping>(
    () => ({
      symbol: mappingOverrides.symbol !== undefined ? mappingOverrides.symbol : inferredMapping.symbol,
      type: mappingOverrides.type !== undefined ? mappingOverrides.type : inferredMapping.type,
      quantity: mappingOverrides.quantity !== undefined ? mappingOverrides.quantity : inferredMapping.quantity,
      price: mappingOverrides.price !== undefined ? mappingOverrides.price : inferredMapping.price,
      date: mappingOverrides.date !== undefined ? mappingOverrides.date : inferredMapping.date,
      strategy: mappingOverrides.strategy !== undefined ? mappingOverrides.strategy : inferredMapping.strategy,
      emotion: mappingOverrides.emotion !== undefined ? mappingOverrides.emotion : inferredMapping.emotion,
      notes: mappingOverrides.notes !== undefined ? mappingOverrides.notes : inferredMapping.notes,
    }),
    [inferredMapping, mappingOverrides],
  )

  const parsedCsv = useMemo(() => {
    if (!records.length) return { rows: [], errors: [] }
    return mapTradeCsvRows(records, mapping, { hasHeader })
  }, [records, mapping, hasHeader])

  async function downloadFile(kind: ExportKind) {
    exportController.current?.abort()
    const controller = new AbortController()
    exportController.current = controller
    setExportPending(kind)
    setExportReady(false)
    setExportError(null)
    const path =
      kind === 'json'
        ? '/api/diaries/export?format=json'
        : kind === 'markdown'
          ? '/api/diaries/export?format=markdown'
          : '/api/stats/export-all-trades'
    const fallbackName = kind === 'json' ? 'diaries.json' : kind === 'markdown' ? 'diaries.md' : 'all-trades.csv'
    try {
      const response = await sessionFetch(path, { signal: controller.signal })
      if (!response.ok) {
        const body = await response.json().catch(() => null)
        if (!controller.signal.aborted) setExportError(apiFailure(body, t('failed')))
        return
      }
      const blob = await response.blob()
      if (controller.signal.aborted) return
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = response.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1] ?? fallbackName
      anchor.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setExportReady(true)
    } catch {
      if (!controller.signal.aborted) setExportError(apiFailure(null, t('connection')))
    } finally {
      if (!controller.signal.aborted) setExportPending(null)
    }
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    const text = await file.text()
    setCsvText(text)
    setMappingOverrides({})
    setImportError(null)
    setImportResult(null)
  }

  async function submitImport() {
    if (!parsedCsv.rows.length || importing) return
    importController.current?.abort()
    const controller = new AbortController()
    importController.current = controller
    setImporting(true)
    setImportError(null)
    setImportResult(null)
    try {
      const response = await api.POST('/api/stats/import-trades', {
        body: { trades: parsedCsv.rows },
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      const parsed = tradeImportResponseSchema.safeParse(response.data)
      if (!response.response.ok || !parsed.success) {
        setImportError(apiFailure(response.error, t('failed')))
        return
      }
      setImportResult(parsed.data)
    } catch {
      if (!controller.signal.aborted) setImportError(apiFailure(null, t('connection')))
    } finally {
      if (!controller.signal.aborted) setImporting(false)
    }
  }

  const maxCols = records.reduce((max, row) => Math.max(max, row.length), 0)

  return (
    <section id="account-data-tools" className="settings-data-tools" aria-labelledby="account-data-tools-title">
      <h2 id="account-data-tools-title">{c.title}</h2>
      <p className="muted">{c.intro}</p>
      <div className="actions">
        <ActionButton
          type="button"
          className="secondary"
          pending={exportPending === 'json'}
          disabled={exportPending !== null}
          onClick={() => void downloadFile('json')}
        >
          {c.exportDiariesJson}
        </ActionButton>
        <ActionButton
          type="button"
          className="secondary"
          pending={exportPending === 'markdown'}
          disabled={exportPending !== null}
          onClick={() => void downloadFile('markdown')}
        >
          {c.exportDiariesMd}
        </ActionButton>
        <ActionButton
          type="button"
          className="secondary"
          pending={exportPending === 'csv'}
          disabled={exportPending !== null}
          onClick={() => void downloadFile('csv')}
        >
          {c.exportAllTrades}
        </ActionButton>
      </div>
      {exportReady && <p role="status">{c.exportReady}</p>}
      {exportError && (
        <>
          <FailureNotice failure={exportError} />
          {exportError.code?.startsWith('AUTH_') && <Link to={signInPath('/settings')}>{t('login')}</Link>}
        </>
      )}
      <Disclosure className="settings-import-disclosure">
        <DisclosureSummary>{c.importTitle}</DisclosureSummary>
        <p className="muted">{c.importHint}</p>
        <div className="settings-import-inputs">
          <label>
            {c.fileLabel}
            <input type="file" accept=".csv,text/csv" onChange={event => void handleFileChange(event)} />
          </label>
          <label>
            {c.pasteLabel}
            <textarea
              rows={5}
              value={csvText}
              onChange={event => {
                setCsvText(event.target.value)
                setMappingOverrides({})
                setImportError(null)
                setImportResult(null)
              }}
            />
          </label>
          <label className="holiday-option">
            <input
              type="checkbox"
              checked={hasHeader}
              onChange={event => {
                setHasHeader(event.target.checked)
                setMappingOverrides({})
              }}
            />
            {c.hasHeader}
          </label>
        </div>
        {maxCols > 0 && (
          <div className="settings-import-mapping">
            {CSV_FIELDS.map(field => {
              const labelKey = `field_${field}` as const
              const currentIndex = mapping[field]
              return (
                <label key={field}>
                  {c[labelKey]}
                  <select
                    value={currentIndex === null ? '' : String(currentIndex)}
                    onChange={event => {
                      const raw = event.target.value
                      setMappingOverrides(prev => ({
                        ...prev,
                        [field]: raw === '' ? null : Number(raw),
                      }))
                    }}
                  >
                    <option value="">{c.unmapped}</option>
                    {Array.from({ length: maxCols }, (_, idx) => {
                      const headerName = hasHeader ? headers[idx]?.trim() : ''
                      const colLabel = headerName || `${c.columnPrefix}${idx + 1}${c.columnSuffix}`
                      return (
                        <option key={idx} value={String(idx)}>
                          {colLabel}
                        </option>
                      )
                    })}
                  </select>
                </label>
              )
            })}
          </div>
        )}
        {records.length > 0 && (
          <p className="muted">
            {c.rowCount}: <span className="figure">{formatCount(locale, parsedCsv.rows.length)}</span> · {c.errorCount}:{' '}
            <span className="figure">{formatCount(locale, parsedCsv.errors.length)}</span>
          </p>
        )}
        {parsedCsv.errors.length > 0 && (
          <ul className="settings-import-errors" role="status">
            {parsedCsv.errors.slice(0, 10).map(err => (
              <li key={`${err.rowNumber}:${err.code}`}>{err.message}</li>
            ))}
          </ul>
        )}
        {parsedCsv.rows.length > 0 && (
          <div className="settings-import-table">
            <p className="muted">{c.previewTitle}</p>
            <table>
              <thead>
                <tr>
                  <th>{c.colDate}</th>
                  <th>{c.colSymbol}</th>
                  <th>{c.colType}</th>
                  <th>{c.colQuantity}</th>
                  <th>{c.colPrice}</th>
                  <th>{c.colStrategy}</th>
                </tr>
              </thead>
              <tbody>
                {parsedCsv.rows.slice(0, 8).map((row, idx) => (
                  <tr key={`${row.symbol}-${row.date}-${idx}`}>
                    <td>{row.date}</td>
                    <td>{row.symbol}</td>
                    <td>{row.type}</td>
                    <td className="figure">{formatQuantity(locale, row.quantity)}</td>
                    <td className="figure">{formatAmount(locale, row.price)}</td>
                    <td>{row.strategy ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="actions">
          <ActionButton
            type="button"
            pending={importing}
            disabled={!parsedCsv.rows.length || importing}
            onClick={() => void submitImport()}
          >
            {c.importAction}
          </ActionButton>
          {csvText && (
            <button
              type="button"
              className="secondary"
              disabled={importing}
              onClick={() => {
                setCsvText('')
                setMappingOverrides({})
                setImportError(null)
                setImportResult(null)
              }}
            >
              {c.clearCsv}
            </button>
          )}
        </div>
        {importResult && (
          <p role="status">
            {c.importSuccess
              .replace('{tx}', formatCount(locale, importResult.importedTrades))
              .replace('{created}', formatCount(locale, importResult.createdDiaries))
              .replace('{appended}', formatCount(locale, importResult.updatedDiaries))}
          </p>
        )}
        {importError && <FailureNotice failure={importError} />}
      </Disclosure>
    </section>
  )
}
