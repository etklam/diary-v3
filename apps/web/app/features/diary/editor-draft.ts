import { canonicalDecimal, type LedgerTransactionResponse } from '@diary/contracts/ledger'
import type { DiaryResponse } from '@diary/contracts'
import type { AlertResponse } from '@diary/contracts/alerts'
import { createEmptyQuickNoteTemplateData, deriveQuickTitle, generateTemplateDraft } from '@diary/domain'
import { reminderDrafts, reminderInputs, type ReminderDraft } from '../../alert-fields'
import type { BuyDraft } from '../../buy-transaction-fields'
import { normalizeCaptureContext, type CaptureContext } from '../../capture-context'
import { readDraftEnvelope } from '../../draft-lifecycle'
import { parseCompanyContext } from '../../company-context-input'
import { instantEditFromInstant, resolveLocalTradeInstant } from '../../trade-time'

export type DiaryFields = {
  revision?: number
  alerts?: AlertResponse[]
  date: string
  title: string
  content: string
  tags: string[]
  thesis: string | null
  risk: string | null
  execution: string | null
  stockSymbols?: string[]
  reviewDueAt?: string | null
  transactions?: LedgerTransactionResponse[]
  reviewStatus?: 'none' | 'pending' | 'reviewed' | null
}
// Title is an optional override in both authoring paths. An empty one derives
// the dated label Quick Diary submits, through the same shared domain rule, so
// every body-assembly path here (create, update, date-conflict append and the
// write-recovery comparison) sends the identical title for identical writing.
export function diaryWriteTitle(title: string, content: string, date: string, locale: string) {
  return (
    title.trim() ||
    deriveQuickTitle(
      content,
      generateTemplateDraft({ templateKind: 'blank', date, locale, templateData: createEmptyQuickNoteTemplateData() })
        .title,
    )
  )
}

export function sameDiaryWrite(diary: DiaryResponse, body: Record<string, unknown>) {
  const scalarFields = ['content', 'date', 'thesis', 'risk', 'execution', 'reviewDueAt'] as const
  for (const field of scalarFields)
    if (body[field] !== undefined && (diary[field] ?? null) !== (body[field] ?? null)) return false
  if (typeof body.title === 'string' && diary.title !== body.title.trim()) return false
  if (Array.isArray(body.tags)) {
    const expected = [
      ...new Set(
        body.tags
          .filter((tag): tag is string => typeof tag === 'string')
          .map(tag => tag.trim())
          .filter(Boolean),
      ),
    ]
    if (JSON.stringify(diary.tags) !== JSON.stringify(expected)) return false
  }
  if (Array.isArray(body.stockSymbols)) {
    const expected = body.stockSymbols
      .filter((symbol): symbol is string => typeof symbol === 'string')
      .map(symbol => symbol.trim().toUpperCase())
    if (JSON.stringify(diary.stockSymbols ?? []) !== JSON.stringify(expected)) return false
  }
  if (body.alerts !== undefined) {
    if (!Array.isArray(body.alerts)) return false
    const expected = body.alerts.map(row => {
      if (!row || typeof row !== 'object') return null
      const value = row as Record<string, unknown>
      return { message: value.message, triggerAt: value.triggerAt, recurringMode: value.recurringMode ?? null }
    })
    const actual = reminderDrafts(diary.alerts ?? []).map(row => ({
      message: row.message,
      triggerAt: row.instant,
      recurringMode: row.mode || null,
    }))
    if (
      JSON.stringify(actual.map(row => JSON.stringify(row)).sort()) !==
      JSON.stringify(expected.map(row => JSON.stringify(row)).sort())
    )
      return false
  }
  if (body.transactions !== undefined) {
    if (!Array.isArray(body.transactions)) return false
    const expected = body.transactions.map(row => {
      if (!row || typeof row !== 'object') return null
      const value = row as Record<string, unknown>
      return {
        symbol: typeof value.symbol === 'string' ? value.symbol.trim().toUpperCase() : value.symbol,
        type: value.type,
        quantity: typeof value.quantity === 'string' ? canonicalDecimal(value.quantity) : value.quantity,
        price: typeof value.price === 'string' ? canonicalDecimal(value.price) : value.price,
        tradeDate: value.tradeDate,
        notes: value.notes ?? null,
        strategy: value.strategy ?? null,
        emotion: value.emotion ?? null,
      }
    })
    const actual = (diary.transactions ?? []).map(row => ({
      symbol: row.symbol.trim().toUpperCase(),
      type: row.type,
      quantity: canonicalDecimal(row.quantity),
      price: canonicalDecimal(row.price),
      tradeDate: row.tradeDate,
      notes: row.notes ?? null,
      strategy: row.strategy ?? null,
      emotion: row.emotion ?? null,
    }))
    if (
      JSON.stringify(actual.map(row => JSON.stringify(row)).sort()) !==
      JSON.stringify(expected.map(row => JSON.stringify(row)).sort())
    )
      return false
  }
  return true
}
// --- Canonical editable state -------------------------------------------------
// Dirty means "the normalized editable state differs from the last confirmed
// server baseline", where normalization mirrors the persisted write semantics
// (trimmed title, deduped tags, parsed symbols, resolved instants, null/empty
// collapse). Unresolvable input keeps a sentinel so it never reads as clean.

export type FormState = {
  date: string
  title: string
  content: string
  tags: string[]
  thesis: string | null
  risk: string | null
  execution: string | null
}
type CanonicalTransaction = {
  id?: string
  type: 'BUY' | 'SELL'
  symbol: string
  quantity: string
  price: string
  tradeDate: string
  notes: string | null
  strategy: string | null
  emotion: string | null
}
type CanonicalAlert = { message: string; triggerAt: string; recurringMode: string | null }
export type EditableState = {
  date: string
  title: string
  content: string
  tags: string[]
  thesis: string | null
  risk: string | null
  execution: string | null
  stockSymbols: string[]
  reviewDueAt: string | null
  transactions: CanonicalTransaction[]
  alerts: CanonicalAlert[]
}
export type EditorSources = {
  form: FormState
  stockSymbols: string
  transactions: BuyDraft[]
  reviewTime: string
  reviewInstant: string
  reminders: ReminderDraft[]
}
const DECIMAL_INPUT = /^\d+(\.\d+)?$/
// Persisted ledger semantics: uppercase symbol and canonical decimal, with the
// UNRESOLVED sentinel for empty/invalid input so it never reads as saved.
function canonicalLedgerSymbol(value: string) {
  return value.trim().toUpperCase() || UNRESOLVED
}
function canonicalLedgerDecimal(value: string) {
  const trimmed = value.trim()
  return DECIMAL_INPUT.test(trimmed) && /[1-9]/.test(trimmed) ? canonicalDecimal(trimmed) : `${UNRESOLVED}${trimmed}`
}
const UNRESOLVED = '\0'

function draftTransactionFromResponse(row: LedgerTransactionResponse): BuyDraft {
  const edit = instantEditFromInstant(row.tradeDate)
  return {
    key: row.id,
    id: row.id,
    type: row.type,
    symbol: row.symbol,
    quantity: row.quantity,
    price: row.price,
    tradeDate: edit.value,
    instant: edit.instant,
    notes: row.notes ?? '',
    strategy: row.strategy ?? '',
    emotion: row.emotion ?? '',
  }
}
export function editableFromDiary(diary: DiaryFields): EditorSources {
  const reviewEdit = diary.reviewDueAt ? instantEditFromInstant(diary.reviewDueAt) : { value: '', instant: '' }
  return {
    form: {
      date: diary.date,
      title: diary.title,
      content: diary.content,
      tags: diary.tags.length ? [...diary.tags] : [''],
      thesis: diary.thesis,
      risk: diary.risk,
      execution: diary.execution,
    },
    stockSymbols: (diary.stockSymbols ?? []).join(', '),
    transactions: diary.transactions?.map(draftTransactionFromResponse) ?? [],
    reviewTime: reviewEdit.value,
    reviewInstant: reviewEdit.instant,
    reminders: reminderDrafts(diary.alerts ?? []),
  }
}
export function editableFromResponse(diary: DiaryResponse): EditorSources {
  return editableFromDiary({
    ...diary,
    content: diary.content ?? '',
    thesis: diary.thesis ?? null,
    risk: diary.risk ?? null,
    execution: diary.execution ?? null,
    stockSymbols: diary.stockSymbols ?? [],
    reviewDueAt: diary.reviewDueAt ?? null,
    transactions: diary.transactions ?? [],
    alerts: diary.alerts ?? [],
  })
}
export function canonicalState(source: EditorSources): EditableState {
  const companies = parseCompanyContext(source.stockSymbols)
  return {
    date: source.form.date,
    title: source.form.title.trim(),
    content: source.form.content,
    tags: [...new Set(source.form.tags.map(tag => tag.trim()).filter(Boolean))],
    thesis: source.form.thesis || null,
    risk: source.form.risk || null,
    execution: source.form.execution || null,
    stockSymbols: companies.success ? (companies.data ?? []) : [source.stockSymbols],
    reviewDueAt: source.reviewTime
      ? (resolveLocalTradeInstant(source.reviewTime, source.reviewInstant) ?? `${UNRESOLVED}${source.reviewTime}`)
      : null,
    transactions: source.transactions.map(row => ({
      ...(row.id ? { id: row.id } : {}),
      type: row.type,
      symbol: canonicalLedgerSymbol(row.symbol),
      quantity: canonicalLedgerDecimal(row.quantity),
      price: canonicalLedgerDecimal(row.price),
      tradeDate: resolveLocalTradeInstant(row.tradeDate, row.instant) ?? `${UNRESOLVED}${row.tradeDate}`,
      notes: row.notes || null,
      strategy: row.strategy || null,
      emotion: row.emotion || null,
    })),
    alerts: reminderInputs(source.reminders).map(row => ({
      message: row.message,
      triggerAt: row.triggerAt || UNRESOLVED,
      recurringMode: row.recurringMode ?? null,
    })),
  }
}
function sameTransaction(a: CanonicalTransaction, b: CanonicalTransaction) {
  return (
    (a.id ?? null) === (b.id ?? null) &&
    a.type === b.type &&
    a.symbol === b.symbol &&
    a.quantity === b.quantity &&
    a.price === b.price &&
    a.tradeDate === b.tradeDate &&
    a.notes === b.notes &&
    a.strategy === b.strategy &&
    a.emotion === b.emotion
  )
}
export function sameTransactionCollection(a: CanonicalTransaction[], b: CanonicalTransaction[]) {
  return a.length === b.length && a.every((row, index) => sameTransaction(row, b[index]!))
}
export function sameAlerts(a: CanonicalAlert[], b: CanonicalAlert[]) {
  return (
    a.length === b.length &&
    a.every(
      (row, index) =>
        row.message === b[index]!.message &&
        row.triggerAt === b[index]!.triggerAt &&
        row.recurringMode === b[index]!.recurringMode,
    )
  )
}
export function sameEditable(a: EditableState, b: EditableState) {
  return (
    a.date === b.date &&
    a.title === b.title &&
    a.content === b.content &&
    a.thesis === b.thesis &&
    a.risk === b.risk &&
    a.execution === b.execution &&
    (a.reviewDueAt ?? null) === (b.reviewDueAt ?? null) &&
    a.tags.length === b.tags.length &&
    a.tags.every((tag, index) => tag === b.tags[index]) &&
    a.stockSymbols.length === b.stockSymbols.length &&
    a.stockSymbols.every((symbol, index) => symbol === b.stockSymbols[index]) &&
    sameTransactionCollection(a.transactions, b.transactions) &&
    sameAlerts(a.alerts, b.alerts)
  )
}
type StoredTransaction = {
  key?: string
  id?: string
  type?: string
  symbol?: string
  quantity?: string
  price?: string
  tradeDate?: string
  instant?: string
  notes?: string
  strategy?: string
  emotion?: string
}
type StoredReminder = { key?: string; message?: string; time?: string; instant?: string; mode?: string }
export type EditorDraft = {
  baseRevision?: number
  form?: {
    date?: string
    title?: string
    content?: string
    tags?: string[]
    thesis?: string | null
    risk?: string | null
    execution?: string | null
  }
  stockSymbols?: string
  transactions?: StoredTransaction[]
  reviewTime?: string
  reviewInstant?: string
  reminders?: StoredReminder[]
  captureContext?: CaptureContext
  uncertainAppend?: boolean
}

export function readEditorDraft(key: string): EditorDraft | null {
  try {
    const value = readDraftEnvelope<EditorDraft>(key)
    if (!value || typeof value !== 'object') return null
    const draft: EditorDraft = {}
    if (typeof value.baseRevision === 'number' && Number.isInteger(value.baseRevision) && value.baseRevision > 0)
      draft.baseRevision = value.baseRevision
    if (value.form && typeof value.form === 'object') {
      const form: EditorDraft['form'] = {}
      for (const field of ['date', 'title', 'content'] as const)
        if (typeof value.form[field] === 'string') form[field] = value.form[field]
      for (const field of ['thesis', 'risk', 'execution'] as const)
        if (typeof value.form[field] === 'string' || value.form[field] === null) form[field] = value.form[field]
      if (Array.isArray(value.form.tags))
        form.tags = value.form.tags.filter((tag): tag is string => typeof tag === 'string')
      draft.form = form
    }
    if (typeof value.stockSymbols === 'string') draft.stockSymbols = value.stockSymbols
    if (Array.isArray(value.transactions))
      draft.transactions = value.transactions.filter(row => row && typeof row === 'object').slice(0, 100)
    if (typeof value.reviewTime === 'string') draft.reviewTime = value.reviewTime
    if (typeof value.reviewInstant === 'string') draft.reviewInstant = value.reviewInstant
    if (Array.isArray(value.reminders))
      draft.reminders = value.reminders.filter(row => row && typeof row === 'object').slice(0, 50)
    const captureContext = normalizeCaptureContext(value.captureContext)
    if (captureContext) draft.captureContext = captureContext
    if (value.uncertainAppend === true) draft.uncertainAppend = true
    const hasWriting = draft.form && (draft.form.content || draft.form.title)
    return hasWriting || draft.transactions?.length || draft.reminders?.length || draft.reviewTime ? draft : null
  } catch {
    return null
  }
}
function stringOr<T extends string>(value: unknown, fallback: T, maxLength = 10000): string | T {
  return typeof value === 'string' && value.length <= maxLength ? value : fallback
}
export function mergeDraft(
  base: EditorSources,
  draft: EditorDraft,
  missingStockSymbols = base.stockSymbols,
): EditorSources {
  const form = draft.form ?? {}
  const tags = Array.isArray(form.tags)
    ? form.tags.filter((tag): tag is string => typeof tag === 'string')
    : base.form.tags
  return {
    form: {
      date: stringOr(form.date, base.form.date, 10),
      title: stringOr(form.title, base.form.title, 500),
      content: stringOr(form.content, base.form.content, 500_000),
      tags,
      thesis: typeof form.thesis === 'string' || form.thesis === null ? form.thesis : base.form.thesis,
      risk: typeof form.risk === 'string' || form.risk === null ? form.risk : base.form.risk,
      execution: typeof form.execution === 'string' || form.execution === null ? form.execution : base.form.execution,
    },
    stockSymbols:
      typeof draft.stockSymbols === 'string'
        ? stringOr(draft.stockSymbols, missingStockSymbols, 300)
        : missingStockSymbols,
    transactions: Array.isArray(draft.transactions)
      ? draft.transactions.map(row => ({
          key: stringOr(row.key, crypto.randomUUID(), 64),
          id: typeof row.id === 'string' && row.id ? row.id : undefined,
          type: row.type === 'SELL' ? 'SELL' : 'BUY',
          symbol: stringOr(row.symbol, '', 20),
          quantity: stringOr(row.quantity, ''),
          price: stringOr(row.price, ''),
          tradeDate: stringOr(row.tradeDate, '', 40),
          instant: stringOr(row.instant, '', 40),
          notes: stringOr(row.notes, ''),
          strategy: stringOr(row.strategy, '', 100),
          emotion: stringOr(row.emotion, '', 20),
        }))
      : base.transactions,
    reviewTime: stringOr(draft.reviewTime, base.reviewTime, 40),
    reviewInstant: stringOr(draft.reviewInstant, base.reviewInstant, 40),
    reminders: Array.isArray(draft.reminders)
      ? draft.reminders.map(row => ({
          key: stringOr(row.key, crypto.randomUUID(), 64),
          message: stringOr(row.message, '', 500),
          time: stringOr(row.time, '', 40),
          instant: stringOr(row.instant, '', 40),
          mode: row.mode === 'WEEK' || row.mode === 'MONTH' ? row.mode : '',
        }))
      : base.reminders,
  }
}
// A draft identical to the confirmed baseline offers nothing to restore.
export function restorableDraft(
  draft: EditorDraft | null,
  baseline: EditableState,
  initial: DiaryFields,
  missingStockSymbols?: string,
): EditorDraft | null {
  if (!draft) return null
  // An uncertain append is a write-recovery record even when its editable
  // fields happen to equal the confirmed baseline. Keep it visible so the user
  // can inspect or discard the attempt instead of replaying it after reload.
  if (draft.uncertainAppend) return draft
  const merged = canonicalState(mergeDraft(editableFromDiary(initial), draft, missingStockSymbols))
  return sameEditable(merged, baseline) ? null : draft
}
