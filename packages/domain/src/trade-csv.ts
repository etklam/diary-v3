import { TRADE_IMPORT_MAX_ROWS, tradeImportRowSchema, type TradeImportRow } from '@diary/contracts/export-import'

export type TradeCsvField = 'symbol' | 'type' | 'quantity' | 'price' | 'date' | 'strategy' | 'emotion' | 'notes'

export type TradeCsvColumnMapping = Record<TradeCsvField, number | null>

export interface TradeCsvRowError {
  rowNumber: number
  code: 'missing_required' | 'invalid_type' | 'invalid_date' | 'invalid_number' | 'validation_failed' | 'row_limit'
  message: string
}

export interface TradeCsvParseResult {
  rows: TradeImportRow[]
  errors: TradeCsvRowError[]
}

/** Parse RFC-4180 CSV text into rows of cell strings, stripping any UTF-8 BOM. */
export function parseCsvRecords(raw: string): string[][] {
  const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw
  const records: string[][] = []
  let row: string[] = []
  let cell = ''
  let inQuotes = false

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"'
          i += 1
        } else {
          inQuotes = false
        }
      } else {
        cell += ch
      }
      continue
    }

    if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(cell)
      cell = ''
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1
      row.push(cell)
      records.push(row)
      row = []
      cell = ''
    } else if (ch === '\n') {
      row.push(cell)
      records.push(row)
      row = []
      cell = ''
    } else {
      cell += ch
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell)
    records.push(row)
  }

  return records.filter(record => record.some(value => value.trim() !== ''))
}

const HEADER_ALIASES: Record<TradeCsvField, readonly string[]> = {
  symbol: ['symbol', 'ticker', 'stock', 'code', '代號', '代码', '股票代號', '股票代码', '標的', '标的'],
  type: ['type', 'side', 'action', 'direction', '買賣', '买卖', '方向', '交易類型', '交易类型', '類別', '类别'],
  quantity: ['quantity', 'qty', 'shares', 'units', '數量', '数量', '股數', '股数'],
  price: ['price', 'execprice', 'fillprice', 'unitprice', '價格', '价格', '成交價', '成交价', '單價', '单价'],
  date: [
    'date',
    'tradedate',
    'selldate',
    'datetime',
    'time',
    'timestamp',
    '日期',
    '交易日期',
    '成交日期',
    '時間',
    '时间',
  ],
  strategy: ['strategy', 'setup', '策略'],
  emotion: ['emotion', 'mood', '情緒', '情绪', '心態', '心态'],
  notes: ['notes', 'note', 'memo', 'comment', '備註', '备注', '筆記', '笔记'],
}

function normalizeHeader(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '')
}

/** Infer CSV column indices from header names across English and Chinese conventions. */
export function inferTradeCsvColumns(headers: readonly string[]): TradeCsvColumnMapping {
  const normalized = headers.map(normalizeHeader)
  const mapping: TradeCsvColumnMapping = {
    symbol: null,
    type: null,
    quantity: null,
    price: null,
    date: null,
    strategy: null,
    emotion: null,
    notes: null,
  }
  const used = new Set<number>()
  for (const field of Object.keys(HEADER_ALIASES) as TradeCsvField[]) {
    const aliases = HEADER_ALIASES[field]
    const exactIndex = normalized.findIndex((header, index) => !used.has(index) && aliases.includes(header))
    if (exactIndex >= 0) {
      mapping[field] = exactIndex
      used.add(exactIndex)
    }
  }
  return mapping
}

function parseTradeType(raw: string): 'BUY' | 'SELL' | null {
  const value = raw.trim().toUpperCase()
  if (value === 'BUY' || value === 'B' || value === '買' || value === '買入' || value === '买入') return 'BUY'
  if (value === 'SELL' || value === 'S' || value === '賣' || value === '賣出' || value === '卖出') return 'SELL'
  return null
}

function cleanDecimalCell(raw: string): string {
  return raw.trim().replace(/^\$/, '').replaceAll(',', '')
}

function parseDateCell(raw: string): { date: string; tradeDate: string; dateOnly: boolean } | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const slashOrDash = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(trimmed)
  if (slashOrDash) {
    const year = Number(slashOrDash[1])
    const month = Number(slashOrDash[2])
    const day = Number(slashOrDash[3])
    const probe = new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0))
    if (
      Number.isNaN(probe.getTime()) ||
      probe.getUTCFullYear() !== year ||
      probe.getUTCMonth() !== month - 1 ||
      probe.getUTCDate() !== day
    ) {
      return null
    }
    const date = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    // `tradeDate` is only a placeholder for the date-only form. The API
    // replaces it with an instant at noon in the account timezone, because a
    // UTC-midnight value renders as the previous day for negative offsets.
    return { date, tradeDate: `${date}T00:00:00.000Z`, dateOnly: true }
  }
  const parsed = new Date(trimmed)
  if (Number.isNaN(parsed.getTime())) return null
  const iso = parsed.toISOString()
  return { date: iso.slice(0, 10), tradeDate: iso, dateOnly: false }
}

function cellAt(record: readonly string[], index: number | null): string {
  if (index === null || index < 0 || index >= record.length) return ''
  return record[index] ?? ''
}

/** Map parsed CSV records into validated trade import rows and structured per-row errors. */
export function mapTradeCsvRows(
  records: readonly (readonly string[])[],
  mapping: TradeCsvColumnMapping,
  options: { hasHeader?: boolean } = {},
): TradeCsvParseResult {
  const startIndex = options.hasHeader === false ? 0 : 1
  const rows: TradeImportRow[] = []
  const errors: TradeCsvRowError[] = []

  for (let i = startIndex; i < records.length; i += 1) {
    const record = records[i]!
    const rowNumber = i + 1
    if (record.every(cell => cell.trim() === '')) continue
    if (rows.length >= TRADE_IMPORT_MAX_ROWS) {
      errors.push({
        rowNumber,
        code: 'row_limit',
        message: `Row ${rowNumber}: exceeds maximum ${TRADE_IMPORT_MAX_ROWS} rows per import`,
      })
      break
    }

    const rawSymbol = cellAt(record, mapping.symbol).trim()
    const rawType = cellAt(record, mapping.type)
    const rawQty = cleanDecimalCell(cellAt(record, mapping.quantity))
    const rawPrice = cleanDecimalCell(cellAt(record, mapping.price))
    const rawDate = cellAt(record, mapping.date)

    if (!rawSymbol || !rawType.trim() || !rawQty || !rawPrice || !rawDate.trim()) {
      errors.push({
        rowNumber,
        code: 'missing_required',
        message: `Row ${rowNumber}: missing required symbol, type, quantity, price, or date`,
      })
      continue
    }

    const type = parseTradeType(rawType)
    if (!type) {
      errors.push({
        rowNumber,
        code: 'invalid_type',
        message: `Row ${rowNumber}: unsupported trade type "${rawType.trim()}"`,
      })
      continue
    }

    const parsedDate = parseDateCell(rawDate)
    if (!parsedDate) {
      errors.push({
        rowNumber,
        code: 'invalid_date',
        message: `Row ${rowNumber}: invalid date "${rawDate.trim()}"`,
      })
      continue
    }

    const strategy = cellAt(record, mapping.strategy).trim()
    const emotion = cellAt(record, mapping.emotion).trim()
    const notes = cellAt(record, mapping.notes).trim()

    const candidate = tradeImportRowSchema.safeParse({
      symbol: rawSymbol,
      type,
      quantity: rawQty,
      price: rawPrice,
      date: parsedDate.date,
      tradeDate: parsedDate.tradeDate,
      ...(parsedDate.dateOnly ? { dateOnly: true } : {}),
      ...(strategy ? { strategy } : {}),
      ...(emotion ? { emotion } : {}),
      ...(notes ? { notes } : {}),
    })

    if (!candidate.success) {
      errors.push({
        rowNumber,
        code: 'validation_failed',
        message: `Row ${rowNumber}: ${candidate.error.issues[0]?.message ?? 'validation failed'}`,
      })
      continue
    }

    rows.push(candidate.data)
  }

  return { rows, errors }
}
