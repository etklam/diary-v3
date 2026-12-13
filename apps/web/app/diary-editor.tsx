import { AlertFields, reminderCopy, reminderInputs } from './alert-fields'
import { dispatchAppEvent } from './app-events'
import { alertDraftSchema } from '@diary/contracts/alerts'
import { CompanyContextInput, companyContextCopy, parseCompanyContext } from './company-context-input'
import { ReviewScheduling, reviewScheduleCopy } from './review-scheduling'
import { localTradeValue, resolveLocalTradeInstant } from './trade-time'
import { ledgerTransactionInputSchema, ledgerTransactionUpdateInputSchema } from '@diary/contracts/ledger'
import { BuyTransactionFields } from './buy-transaction-fields'
import { ledgerCopy } from './ledger-copy'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { ActionButton, api, Disclosure, DisclosureSummary, useConfirm, useUi } from './ui'
import { signInPath, useSessionState, wasExplicitSignOut } from './session'
import { NO_AUTOMATIC_SESSION_RETRY_HEADER } from '@diary/api-client'
import { apiFailure, FailureNotice, invalidField, type Failure } from './api-error'
import { diaryCopy } from './diary-copy'
import { Markdown } from './markdown'
import './diary-editor.css'
import { diaryResponseSchema, type CreateDiaryRequest, type DiaryResponse } from '@diary/contracts'
import { quickSnippets } from '@diary/domain'
import { buildCapturePath, normalizeCaptureContext, type CaptureContext } from './capture-context'
import { CaptureNotice } from './capture-notice'
import { useDraftLifecycle, writeDraftEnvelope } from './draft-lifecycle'
import { useRecentTags } from './recent-tags'
import { VoiceCapture } from './quick-capture-tools'
import { quickCopy } from './quick-copy'
import {
  applyMarkdownFormat,
  onFormSubmitShortcut,
  onMarkdownShortcut,
  TagField,
  WritingToolbar,
  authoringCopy,
  joinTags,
  splitTags,
  type MarkdownFormatAction,
} from './authoring-controls'
import { isDefiniteAppendNoWrite } from './features/diary/append-recovery'
import {
  canonicalState,
  diaryWriteTitle,
  editableFromDiary,
  editableFromResponse,
  mergeDraft,
  readEditorDraft,
  restorableDraft,
  sameAlerts,
  sameDiaryWrite,
  sameEditable,
  sameTransactionCollection,
  type DiaryFields,
  type EditorDraft,
  type EditableState,
  type FormState,
} from './features/diary/editor-draft'
import { useCustomSnippets } from './features/diary/use-custom-snippets'
import { useDirtyGuard } from './features/diary/use-dirty-guard'

export type { DiaryFields, EditorSources } from './features/diary/editor-draft'
export { canonicalState, diaryWriteTitle, sameEditable, sameTransactionCollection } from './features/diary/editor-draft'

type DisableableControl =
  | HTMLButtonElement
  | HTMLFieldSetElement
  | HTMLInputElement
  | HTMLSelectElement
  | HTMLTextAreaElement

const writeRecoveryCopy = {
  'zh-TW': {
    uncertain: '儲存結果未能確認。伺服器可能已有不同版本；本地內容仍保留。請先載入最新版本，再決定是否繼續編輯。',
    revisionConflict: '伺服器版本已更新；你目前的本地內容仍保留。載入伺服器版本前，這篇日記不會再次送出。',
    storageUnavailable: '無法在裝置上保留這次追加的安全標記。請保持此頁開啟並稍後再試。',
    loadLatest: '載入最新版本',
    loadServerVersion: '重新載入伺服器版本',
  },
  'zh-CN': {
    uncertain: '保存结果无法确认。服务器可能已有不同版本；本地内容仍保留。请先加载最新版本，再决定是否继续编辑。',
    revisionConflict: '服务器版本已更新；你目前的本地内容仍保留。载入服务器版本前，这篇日记不会再次提交。',
    storageUnavailable: '无法在设备上保留这次追加的安全标记。请保持此页打开并稍后重试。',
    loadLatest: '加载最新版本',
    loadServerVersion: '重新加载服务器版本',
  },
  en: {
    uncertain:
      'The save result could not be confirmed. The server may have a different version; your entries remain here. Load the latest version before editing further.',
    revisionConflict:
      'The server version has changed. Your local entries are still here, and this Diary will not be submitted again until you load the server version.',
    storageUnavailable: 'This append could not be protected on the device. Keep this page open and try again later.',
    loadLatest: 'Load latest version',
    loadServerVersion: 'Reload server version',
  },
} as const
function editorContinuationPath(id: string, returnTo: string | null | undefined, focusSchedule: boolean) {
  return `/diaries/${id}/edit${returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : ''}${focusSchedule ? '#review-schedule' : ''}`
}

/**
 * A deferred editor region. Eight always-open sections of equal weight made the
 * writing one block among many; a region that already holds content opens
 * itself, and an unused one costs a single line.
 */
function EditorSection({
  id,
  title,
  note,
  initialOpen,
  children,
}: {
  id: string
  title: string
  note?: string
  initialOpen: boolean
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(initialOpen)
  useEffect(() => {
    if (initialOpen) setOpen(true)
  }, [initialOpen])
  return (
    <Disclosure
      className="authoring-section"
      data-testid={`editor-section-${id}`}
      open={open}
      onToggle={event => setOpen(event.currentTarget.open)}
    >
      <DisclosureSummary>
        <span className="authoring-summary-row">
          <span>{title}</span>
          {note && <span className="authoring-section-note">{note}</span>}
        </span>
      </DisclosureSummary>
      {children}
    </Disclosure>
  )
}
export type TradePrefill = { symbol: string; type: 'BUY' | 'SELL'; price: string }
type HandoffPayload = {
  date?: string
  title?: string
  content?: string
  tags?: string[]
  stockSymbols?: string
  thesis?: string
  transactions?: Array<{ type?: string; symbol?: string; price?: string }>
}

function readDiaryHandoff(): HandoffPayload | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = sessionStorage.getItem('diary-full-handoff')
    if (!raw) return null
    sessionStorage.removeItem('diary-full-handoff')
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as HandoffPayload) : null
  } catch {
    return null
  }
}
export function DiaryEditor({
  initial,
  id,
  accountId,
  quick = false,
  captureContext,
  captureIssue,
  returnTo,
  focusSchedule = false,
  initialOpenTransactions = false,
  initialTradePrefill,
}: {
  initial: DiaryFields
  id?: string
  accountId?: string
  quick?: boolean
  captureContext?: CaptureContext | null
  captureIssue?: import('./capture-context').CaptureContextIssue | null
  returnTo?: string | null
  focusSchedule?: boolean
  initialOpenTransactions?: boolean
  initialTradePrefill?: TradePrefill
}) {
  const { t, locale } = useUi()
  const confirm = useConfirm()
  const labels = diaryCopy[locale]
  const session = useSessionState()
  const sessionRef = useRef(session)
  sessionRef.current = session
  const navigate = useNavigate()
  const captureRef = useRef(normalizeCaptureContext(captureContext))
  const [reminders, setReminders] = useState(() => editableFromDiary(initial).reminders)
  const revisionRef = useRef<number>(initial.revision ?? 1)
  const [form, setForm] = useState(() => editableFromDiary(initial).form)
  const [preview, setPreview] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<Failure | null>(null)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'failed'>('idle')
  const savingRef = useRef(false)
  const [transactions, setTransactions] = useState(() => {
    const base = editableFromDiary(initial).transactions
    if (base.length > 0 || id || quick || !initialTradePrefill) return base
    return [
      {
        key: 'prefill-trade-1',
        type: initialTradePrefill.type,
        symbol: initialTradePrefill.symbol,
        quantity: '',
        price: initialTradePrefill.price,
        tradeDate: localTradeValue(new Date()),
        instant: '',
        notes: '',
        strategy: '',
        emotion: '',
      },
    ]
  })
  const [transactionError, setTransactionError] = useState('')
  const [stockSymbols, setStockSymbols] = useState(() => editableFromDiary(initial).stockSymbols)
  const [reviewTime, setReviewTime] = useState(() => editableFromDiary(initial).reviewTime)
  const [reviewInstant, setReviewInstant] = useState(() => editableFromDiary(initial).reviewInstant)
  const [recoveryState, setRecoveryState] = useState<'conflict' | 'unavailable' | null>(null)
  const [recoveryDiary, setRecoveryDiary] = useState<DiaryResponse | null>(null)
  const [dateConflict, setDateConflict] = useState<DiaryResponse | null>(null)
  const [snippetId, setSnippetId] = useState(quickSnippets[0]?.id ?? 'default-1')
  const { snippets: customSnippets } = useCustomSnippets(accountId ?? null)
  const [handoffApplied, setHandoffApplied] = useState(false)
  const handoffChecked = useRef(false)
  useEffect(() => {
    if (id || quick || handoffChecked.current) return
    handoffChecked.current = true
    const payload = readDiaryHandoff()
    if (!payload) return
    setForm(current => ({
      ...current,
      ...(payload.date ? { date: payload.date } : {}),
      ...(payload.title ? { title: payload.title } : {}),
      ...(payload.content ? { content: payload.content } : {}),
      ...(payload.tags?.length ? { tags: payload.tags } : {}),
      ...(payload.thesis ? { thesis: payload.thesis } : {}),
    }))
    if (payload.stockSymbols) setStockSymbols(payload.stockSymbols)
    if (payload.tags?.length) setTagText(joinTags(payload.tags))
    if (payload.transactions?.length) {
      setTransactions(
        payload.transactions.map((item, idx) => ({
          key: `handoff-trade-${idx + 1}`,
          type: item.type === 'SELL' ? 'SELL' : 'BUY',
          symbol: item.symbol ?? '',
          quantity: '',
          price: item.price ?? '',
          tradeDate: localTradeValue(new Date()),
          instant: '',
          notes: '',
          strategy: '',
          emotion: '',
        })),
      )
    }
    setHandoffApplied(true)
  }, [id, quick])
  const active = useRef(true)
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])
  const draftKey = accountId && !quick ? `diary-editor-draft:${accountId}:${id ?? 'new'}` : null
  const baselineReference = useMemo(() => canonicalState(editableFromDiary(initial)), [initial])
  const [baseline, setBaseline] = useState<EditableState>(baselineReference)
  const baselineRef = useRef(baseline)
  baselineRef.current = baseline
  const sources = useMemo(
    () => ({ form, stockSymbols, transactions, reviewTime, reviewInstant, reminders }),
    [form, stockSymbols, transactions, reviewTime, reviewInstant, reminders],
  )
  const sourcesRef = useRef(sources)
  sourcesRef.current = sources
  const untouchedPrefillStub =
    !id &&
    !quick &&
    transactions.length === 1 &&
    transactions[0]!.key === 'prefill-trade-1' &&
    !transactions[0]!.quantity.trim() &&
    transactions[0]!.price.trim() === (initialTradePrefill?.price ?? '').trim() &&
    !transactions[0]!.notes.trim() &&
    !transactions[0]!.strategy.trim() &&
    !transactions[0]!.emotion
  const dirty = useMemo(() => {
    const effective = untouchedPrefillStub ? { ...sources, transactions: [] } : sources
    return !sameEditable(canonicalState(effective), baseline)
  }, [sources, baseline, untouchedPrefillStub])
  const alertsDirty = useMemo(() => !sameAlerts(canonicalState(sources).alerts, baseline.alerts), [sources, baseline])
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty
  const [restorable, setRestorable] = useState<EditorDraft | null>(() =>
    restorableDraft(readEditorDraft(draftKey ?? ''), baselineReference, initial, id ? undefined : ''),
  )
  const [appendUncertain, setAppendUncertain] = useState(false)
  const contentRef = useRef<HTMLTextAreaElement>(null)
  const caretState = useRef<{ start: number; end: number; top: number } | null>(null)
  const previewSectionRef = useRef<HTMLElement | null>(null)
  const previewVisited = useRef(false)
  const incomingKey = useRef(buildCapturePath('new', captureContext, initial.date))
  const [recentTags, rememberTags] = useRecentTags(accountId ?? '')
  const a = authoringCopy[locale]
  const [tagText, setTagText] = useState(() => joinTags(editableFromDiary(initial).form.tags))
  const pushedTags = useRef(form.tags)
  useEffect(() => {
    if (form.tags === pushedTags.current) return
    pushedTags.current = form.tags
    setTagText(joinTags(form.tags))
  }, [form.tags])
  function changeTags(value: string) {
    setTagText(value)
    const parsed = splitTags(value),
      tags = parsed.length ? parsed : ['']
    pushedTags.current = tags
    setForm(current => ({ ...current, tags }))
  }
  // Stable identity so unrelated renders (save state, focus, preview) do not
  // restart the 600ms draft-persistence debounce.
  const draftValue = useMemo(
    () => ({
      ...sources,
      ...(id ? { baseRevision: revisionRef.current } : {}),
      ...(captureRef.current ? { captureContext: captureRef.current } : {}),
      ...(appendUncertain ? { uncertainAppend: true } : {}),
    }),
    [sources, id, appendUncertain],
  )
  const { flushDraft, suppressDraft } = useDraftLifecycle({
    key: draftKey,
    value: draftValue,
    dirty,
    paused: Boolean(restorable),
  })
  const appendLocked = appendUncertain || Boolean(restorable?.uncertainAppend)
  useDirtyGuard({
    dirtyRef,
    authenticated: session.authenticated,
    confirm,
    title: labels.discardTitle,
    body: labels.discard,
    confirmLabel: labels.discardConfirm,
    canNavigate: () => !pending,
  })
  useEffect(() => {
    const nextKey = buildCapturePath('new', captureContext, initial.date)
    if (nextKey === incomingKey.current) return
    if (dirtyRef.current) return
    incomingKey.current = nextKey
    const nextContext = normalizeCaptureContext(captureContext)
    captureRef.current = nextContext
    if (restorable) return
    const next = editableFromDiary(initial)
    setForm(next.form)
    setReminders(next.reminders)
    setTransactions(next.transactions)
    setStockSymbols(next.stockSymbols)
    setReviewTime(next.reviewTime)
    setReviewInstant(next.reviewInstant)
    const confirmed = canonicalState(next)
    baselineRef.current = confirmed
    setBaseline(confirmed)
    // The revision belongs to the record whose fields were just adopted. It
    // used to be captured only at mount, so switching records could send the
    // previous record's expectedRevision with the new content.
    revisionRef.current = initial.revision ?? 1
    setSaveState('idle')
    setError(null)
  }, [captureContext, initial.date, initial.revision, restorable])
  // Draft persistence is shared with Review for TTL, debounce, pause, flush,
  // and explicit-sign-out ordering. Payload and merge rules remain local here.
  // Returning from preview restores the exact caret, scroll offset and focus.
  useEffect(() => {
    if (preview) {
      previewSectionRef.current?.focus()
      return
    }
    if (!previewVisited.current) return
    const element = contentRef.current
    if (!element) return
    const caret = caretState.current
    const target = caret ?? { start: element.value.length, end: element.value.length, top: element.scrollTop }
    element.focus()
    element.setSelectionRange(target.start, target.end)
    element.scrollTop = target.top
  }, [preview])
  useEffect(() => {
    if (!focusSchedule || restorable) return
    const frame = window.requestAnimationFrame(() => {
      const input = document.getElementById('review-schedule-input')
      if (input instanceof HTMLElement) {
        input.scrollIntoView({ block: 'center' })
        input.focus()
      }
    })
    return () => window.cancelAnimationFrame(frame)
  }, [focusSchedule, restorable])
  useEffect(() => {
    if (!appendLocked || dateConflict || !form.date) return
    let active = true
    void api
      .GET('/api/diaries/by-date', { params: { query: { date: form.date } } })
      .then(result => {
        if (!active || !result.response.ok) return
        const parsed = diaryResponseSchema.safeParse(result.data)
        if (parsed.success && parsed.data) setDateConflict(parsed.data)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [appendLocked, dateConflict, form.date])
  function clearDraft() {
    if (draftKey) suppressDraft()
  }
  function change(field: Exclude<keyof FormState, 'tags'>, value: string) {
    if (field === 'date') setDateConflict(null)
    setForm(current => ({ ...current, [field]: value }))
  }
  function restoreDraft() {
    const draft = restorable!
    const merged = mergeDraft(sourcesRef.current, draft, id ? sourcesRef.current.stockSymbols : '')
    const uncertain = Boolean(draft.uncertainAppend)
    const revisionConflict = Boolean(id && !uncertain && (draft.baseRevision ?? 1) !== revisionRef.current)
    if (revisionConflict) revisionRef.current = draft.baseRevision ?? 1
    captureRef.current = normalizeCaptureContext(draft.captureContext)
    setForm(merged.form)
    setStockSymbols(merged.stockSymbols)
    setTransactions(merged.transactions)
    setReviewTime(merged.reviewTime)
    setReviewInstant(merged.reviewInstant)
    setReminders(merged.reminders)
    setAppendUncertain(uncertain)
    setRecoveryState(uncertain ? 'unavailable' : null)
    setRecoveryDiary(null)
    setSaveState(revisionConflict ? 'failed' : 'idle')
    setError(
      revisionConflict
        ? { message: writeRecoveryCopy[locale].revisionConflict, code: 'DIARY_REVISION_CONFLICT', fields: [] }
        : uncertain
          ? { message: writeRecoveryCopy[locale].uncertain, code: 'DIARY_WRITE_UNCERTAIN', fields: [] }
          : null,
    )
    setRestorable(null)
  }
  function discardDraft() {
    const next = editableFromDiary(initial)
    captureRef.current = normalizeCaptureContext(captureContext)
    setForm(next.form)
    setReminders(next.reminders)
    setTransactions(next.transactions)
    setStockSymbols(next.stockSymbols)
    setReviewTime(next.reviewTime)
    setReviewInstant(next.reviewInstant)
    const confirmed = canonicalState(next)
    baselineRef.current = confirmed
    dirtyRef.current = false
    setBaseline(confirmed)
    setSaveState('idle')
    setError(null)
    setRecoveryState(null)
    setRecoveryDiary(null)
    setDateConflict(null)
    setAppendUncertain(false)
    setRestorable(null)
    clearDraft()
  }
  function togglePreview() {
    if (!preview) {
      const element = contentRef.current
      if (element)
        caretState.current = { start: element.selectionStart, end: element.selectionEnd, top: element.scrollTop }
      previewVisited.current = true
      setPreview(true)
    } else setPreview(false)
  }
  function formatContent(action: MarkdownFormatAction) {
    const area = contentRef.current
    const start = area?.selectionStart ?? form.content.length
    const end = area?.selectionEnd ?? form.content.length
    const result = applyMarkdownFormat(form.content, start, end, action)
    change('content', result.value)
    window.requestAnimationFrame(() => {
      const current = contentRef.current
      if (!current) return
      current.focus()
      current.setSelectionRange(result.selectionStart, result.selectionEnd)
    })
  }
  function insertSnippet() {
    const item = [...quickSnippets, ...customSnippets].find(entry => entry.id === snippetId)
    if (!item) return
    const addition = item.content.trim()
    if (!addition) return
    change('content', form.content.trim() ? `${form.content.trimEnd()}\n\n${addition}` : addition)
  }
  async function readLatest(): Promise<DiaryResponse | null> {
    try {
      const result = id
        ? await api.GET('/api/diaries/{id}', { params: { path: { id } } })
        : await api.GET('/api/diaries/by-date', { params: { query: { date: sources.form.date } } })
      if (!result.response.ok) return null
      const parsed = diaryResponseSchema.safeParse(result.data)
      return parsed.success ? parsed.data : null
    } catch {
      return null
    }
  }
  async function readByDate(date: string): Promise<DiaryResponse | null> {
    try {
      const result = await api.GET('/api/diaries/by-date', { params: { query: { date } } })
      if (!result.response.ok) return null
      const parsed = diaryResponseSchema.safeParse(result.data)
      return parsed.success ? parsed.data : null
    } catch {
      return null
    }
  }
  function conflictChanges() {
    const tags = form.tags.map(tag => tag.trim()).filter(Boolean)
    const parsedCompanies = parseCompanyContext(stockSymbols)
    const alerts = reminderInputs(reminders)
    const original = [form.thesis, form.risk, form.execution].filter(value => Boolean(value?.trim())).length
    return {
      tags,
      companies: parsedCompanies.success ? (parsedCompanies.data ?? []) : [],
      alerts,
      original,
      hasSchedule: Boolean(reviewTime),
      hasTransactions: untouchedPrefillStub ? 0 : transactions.length,
    }
  }
  function appendCopy(
    existing: DiaryResponse,
    parsedTransactions: NonNullable<CreateDiaryRequest['transactions']>,
    alerts: NonNullable<CreateDiaryRequest['alerts']>,
    companies: string[],
    tags: string[],
    reviewDueAt: string | null,
  ): CreateDiaryRequest {
    return {
      title: diaryWriteTitle(existing.title, form.content, existing.date, locale),
      content: form.content.trim(),
      date: existing.date,
      appendToToday: true,
      ...(tags.length ? { tags } : {}),
      ...(companies.length ? { stockSymbols: companies } : {}),
      ...(form.thesis?.trim() ? { thesis: form.thesis.trim() } : {}),
      ...(form.risk?.trim() ? { risk: form.risk.trim() } : {}),
      ...(form.execution?.trim() ? { execution: form.execution.trim() } : {}),
      ...(reviewDueAt ? { reviewDueAt } : {}),
      ...(parsedTransactions.length ? { transactions: parsedTransactions } : {}),
      ...(alerts.length ? { alerts } : {}),
    }
  }
  function writeAppendMarker(uncertain: boolean) {
    if (!draftKey || wasExplicitSignOut()) return false
    const value = {
      ...sourcesRef.current,
      ...(captureRef.current ? { captureContext: captureRef.current } : {}),
      ...(uncertain ? { uncertainAppend: true } : {}),
    }
    return writeDraftEnvelope(draftKey, value)
  }
  function liveWrite(revision: number) {
    return (
      active.current &&
      sessionRef.current.revision === revision &&
      sessionRef.current.authenticated !== false &&
      !wasExplicitSignOut()
    )
  }
  function markAppendUncertain(latest: DiaryResponse | null) {
    setAppendUncertain(true)
    setSaveState('failed')
    setRecoveryDiary(latest)
    setRecoveryState(latest ? 'conflict' : 'unavailable')
    setError({ message: writeRecoveryCopy[locale].uncertain, code: 'DIARY_WRITE_UNCERTAIN', fields: [] })
  }
  async function inspectAppendUncertainty(date: string, revision: number) {
    const latest = await readByDate(date)
    if (!liveWrite(revision)) return
    if (latest) {
      setRecoveryDiary(latest)
      setRecoveryState('conflict')
    }
  }
  async function appendConflict() {
    const existing = dateConflict
    if (!existing || savingRef.current || appendLocked || recoveryState) return
    setTransactionError('')
    const companies = parseCompanyContext(stockSymbols)
    if (!companies.success) {
      setError({ message: companyContextCopy[locale].invalid, fields: ['stockSymbols'] })
      return
    }
    const alerts = reminderInputs(reminders)
    if (!alerts.every(row => alertDraftSchema.safeParse(row).success) || alerts.length > 50) {
      setTransactionError(reminderCopy[locale].invalid)
      return
    }
    const reviewDueAt = reviewTime ? (resolveLocalTradeInstant(reviewTime, reviewInstant) ?? null) : null
    if (reviewTime && !reviewDueAt) {
      setTransactionError(reviewScheduleCopy[locale].invalid)
      return
    }
    const effectiveTransactions = untouchedPrefillStub ? [] : transactions
    const parsedTransactions: NonNullable<CreateDiaryRequest['transactions']> = []
    for (const row of effectiveTransactions) {
      const instant = resolveLocalTradeInstant(row.tradeDate, row.instant)
      if (!instant) {
        setTransactionError(ledgerCopy[locale].dateInvalid)
        return
      }
      const parsed = ledgerTransactionInputSchema.safeParse({
        symbol: row.symbol,
        type: row.type,
        quantity: row.quantity,
        price: row.price,
        tradeDate: instant,
        notes: row.notes || null,
        strategy: row.strategy || null,
        emotion: row.emotion || null,
      })
      if (!parsed.success) {
        setTransactionError(ledgerCopy[locale].invalid)
        return
      }
      parsedTransactions.push(parsed.data)
    }
    const tags = form.tags.map(tag => tag.trim()).filter(Boolean),
      body = appendCopy(existing, parsedTransactions, alerts, companies.data ?? [], tags, reviewDueAt),
      writeRevision = sessionRef.current.revision
    if (!liveWrite(writeRevision)) {
      setError({ message: writeRecoveryCopy[locale].uncertain, code: 'DIARY_WRITE_UNCERTAIN', fields: [] })
      return
    }
    if (!writeAppendMarker(true)) {
      setSaveState('failed')
      setError({ message: writeRecoveryCopy[locale].storageUnavailable, code: 'SYS_INTERNAL_ERROR', fields: [] })
      return
    }
    setAppendUncertain(true)
    setPending(true)
    savingRef.current = true
    setSaveState('saving')
    setError(null)
    setRecoveryState(null)
    setRecoveryDiary(null)
    try {
      const result = await api.POST('/api/diaries', { headers: { [NO_AUTOMATIC_SESSION_RETRY_HEADER]: '1' }, body })
      if (!liveWrite(writeRevision)) return
      if (result.response.ok && result.data && typeof result.data.id === 'string') {
        if (liveWrite(writeRevision)) rememberTags(tags)
        const confirmed = canonicalState(sourcesRef.current)
        baselineRef.current = confirmed
        dirtyRef.current = false
        setBaseline(confirmed)
        setAppendUncertain(false)
        clearDraft()
        dispatchAppEvent('diary-reminders-changed')
        navigate(`/diaries/${result.data.id}`, { state: { saved: true, captureContext: captureRef.current } })
        return
      }
      const failure = apiFailure(result.error, t('failed'))
      if (result.response.ok || result.response.status >= 500 || !isDefiniteAppendNoWrite(failure)) {
        markAppendUncertain(null)
        void inspectAppendUncertainty(existing.date, writeRevision)
        return
      }
      if (!writeAppendMarker(false)) {
        markAppendUncertain(null)
        return
      }
      setAppendUncertain(false)
      setSaveState('failed')
      setError(failure)
    } catch {
      if (liveWrite(writeRevision)) {
        markAppendUncertain(null)
        void inspectAppendUncertainty(existing.date, writeRevision)
      }
    } finally {
      if (active.current) {
        setPending(false)
        savingRef.current = false
      }
    }
  }
  function applyLatest(latest: DiaryResponse) {
    const next = editableFromResponse(latest)
    revisionRef.current = latest.revision
    setForm(next.form)
    setReminders(next.reminders)
    setTransactions(next.transactions)
    setStockSymbols(next.stockSymbols)
    setReviewTime(next.reviewTime)
    setReviewInstant(next.reviewInstant)
    const confirmed = canonicalState(next)
    baselineRef.current = confirmed
    dirtyRef.current = false
    setBaseline(confirmed)
    setSaveState('idle')
    setError(null)
    setAppendUncertain(false)
    clearDraft()
  }
  async function loadLatest() {
    setPending(true)
    const latest = recoveryDiary ?? (await readLatest())
    if (!latest) {
      setPending(false)
      setRecoveryState('unavailable')
      return
    }
    if (!id) {
      if (!flushDraft()) {
        setPending(false)
        setError({ message: writeRecoveryCopy[locale].uncertain, code: 'SYS_INTERNAL_ERROR', fields: [] })
        return
      }
      dirtyRef.current = false
      setPending(false)
      setError(null)
      navigate(`/diaries/${latest.id}/edit`)
      return
    }
    applyLatest(latest)
    setRecoveryDiary(null)
    setRecoveryState(null)
    setPending(false)
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    // One in-flight write per editor; blocks same-frame double submits that
    // outrun the disabled-button re-render. Server-side date uniqueness is the
    // final duplicate guard.
    if (savingRef.current || recoveryState || error?.code === 'DIARY_REVISION_CONFLICT') return
    setSaveState('failed') // Client-side validation failures keep the failed status if they return early.
    setTransactionError('')
    const alerts = reminderInputs(reminders)
    if (alertsDirty && (!alerts.every(row => alertDraftSchema.safeParse(row).success) || alerts.length > 50)) {
      setTransactionError(reminderCopy[locale].invalid)
      return
    }
    const companies = parseCompanyContext(stockSymbols)
    if (!companies.success) {
      setError({ message: companyContextCopy[locale].invalid, fields: ['stockSymbols'] })
      return
    }
    const reviewDueAt = reviewTime ? resolveLocalTradeInstant(reviewTime, reviewInstant) : null
    if (reviewTime && !reviewDueAt) {
      setTransactionError(reviewScheduleCopy[locale].invalid)
      return
    }
    const effectiveTransactions = untouchedPrefillStub ? [] : transactions
    const parsedTransactions = []
    for (const row of effectiveTransactions) {
      const instant = resolveLocalTradeInstant(row.tradeDate, row.instant)
      if (!instant) {
        setTransactionError(ledgerCopy[locale].dateInvalid)
        return
      }
      const parsed = (id ? ledgerTransactionUpdateInputSchema : ledgerTransactionInputSchema).safeParse({
        ...(id && row.id ? { id: row.id } : {}),
        symbol: row.symbol,
        type: row.type,
        quantity: row.quantity,
        price: row.price,
        tradeDate: instant,
        notes: row.notes || null,
        strategy: row.strategy || null,
        emotion: row.emotion || null,
      })
      if (!parsed.success) {
        setTransactionError(ledgerCopy[locale].invalid)
        return
      }
      parsedTransactions.push(parsed.data)
    }
    const controls = Array.from(event.currentTarget.elements).filter(
      (element): element is DisableableControl =>
        'disabled' in element &&
        !element.disabled &&
        !(element instanceof HTMLButtonElement && element.type === 'submit'),
    )
    controls.forEach(control => {
      control.disabled = true
    })
    const transactionState = untouchedPrefillStub ? [] : canonicalState(sources).transactions
    const writeTransactions = !id || !sameTransactionCollection(transactionState, baselineRef.current.transactions)
    setPending(true)
    savingRef.current = true
    setSaveState('saving')
    setError(null)
    setRecoveryState(null)
    setRecoveryDiary(null)
    setDateConflict(null)
    const body = {
      ...form,
      title: diaryWriteTitle(form.title, form.content, form.date, locale),
      ...(alertsDirty ? { alerts } : {}),
      reviewDueAt,
      stockSymbols: companies.data ?? [],
      tags: form.tags.map(tag => tag.trim()).filter(Boolean),
      thesis: form.thesis || null,
      risk: form.risk || null,
      execution: form.execution || null,
      ...(writeTransactions ? { transactions: parsedTransactions } : {}),
    }
    const writeRevision = sessionRef.current.revision
    const finishConfirmed = (diary: DiaryResponse) => {
      if (!liveWrite(writeRevision)) return
      revisionRef.current = diary.revision
      const confirmed = canonicalState(editableFromResponse(diary))
      baselineRef.current = confirmed
      dirtyRef.current = false
      setBaseline(confirmed)
      if (liveWrite(writeRevision)) rememberTags(body.tags ?? [])
      clearDraft()
      dispatchAppEvent('diary-reminders-changed')
      navigate(returnTo ?? `/diaries/${diary.id}`, { state: { saved: true, captureContext: captureRef.current } })
    }
    try {
      const result = id
        ? await api.PUT('/api/v2/diaries/{id}', {
            params: { path: { id } },
            body: { ...body, expectedRevision: revisionRef.current },
          })
        : await api.POST('/api/diaries', { body })
      if (!liveWrite(writeRevision)) return
      if (result.response.ok && result.data) {
        finishConfirmed(result.data)
        return
      }
      const failure = apiFailure(result.error, t('failed'))
      setSaveState('failed')
      setError(
        failure.code === 'DIARY_REVISION_CONFLICT'
          ? { ...failure, message: writeRecoveryCopy[locale].revisionConflict }
          : failure,
      )
      if (failure.code === 'DIARY_ALREADY_EXISTS') {
        const conflictDate = form.date
        const conflict = await readByDate(conflictDate)
        if (liveWrite(writeRevision) && sourcesRef.current.form.date === conflictDate && conflict)
          setDateConflict(conflict)
      }
    } catch {
      const latest = await readLatest()
      if (!liveWrite(writeRevision)) return
      if (latest && sameDiaryWrite(latest, body)) {
        finishConfirmed(latest)
      } else {
        setSaveState('failed')
        setRecoveryDiary(latest)
        setRecoveryState(latest ? 'conflict' : id ? 'unavailable' : null)
        setError({ message: writeRecoveryCopy[locale].uncertain, code: 'DIARY_WRITE_UNCERTAIN', fields: [] })
      }
    } finally {
      controls.forEach(control => {
        control.disabled = false
      })
      setPending(false)
      savingRef.current = false
    }
  }
  function field(name: 'title' | 'date' | 'thesis' | 'risk' | 'execution', label: string, className?: string) {
    const multiline = name === 'thesis' || name === 'risk' || name === 'execution'
    const shared = {
      name,
      className,
      value: form[name] ?? '',
      onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => change(name, event.target.value),
      'aria-invalid': invalidField(error, name),
      'aria-describedby': error ? 'form-error' : undefined,
    }
    return (
      <label>
        {label}
        {multiline ? (
          <textarea {...shared} rows={3} maxLength={10000} />
        ) : (
          <input
            {...shared}
            type={name === 'date' ? 'date' : 'text'}
            required={name === 'date'}
            maxLength={name === 'title' ? 500 : undefined}
          />
        )}
      </label>
    )
  }
  const changes = conflictChanges()
  function toggleRecentTag(tag: string) {
    setForm(current => {
      const currentTags = current.tags.map(value => value.trim()).filter(Boolean)
      const next = currentTags.includes(tag) ? currentTags.filter(value => value !== tag) : [...currentTags, tag]
      return { ...current, tags: next.length ? next : [''] }
    })
  }
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const submitBlocked =
    pending ||
    Boolean(recoveryState) ||
    Boolean(dateConflict) ||
    appendLocked ||
    error?.code === 'DIARY_REVISION_CONFLICT' ||
    !form.content.trim()
  return (
    <form onSubmit={save} onKeyDown={event => onFormSubmitShortcut(event, submitBlocked)} aria-busy={pending}>
      <CaptureNotice context={captureContext} issue={captureIssue} />
      {restorable && (
        <div className="editor-restore" role="status">
          <button type="button" onClick={restoreDraft}>
            {labels.restoreDraft}
          </button>
          <button type="button" className="secondary" onClick={discardDraft}>
            {labels.discardDraft}
          </button>
        </div>
      )}
      <fieldset className="editor-controls" disabled={pending || appendLocked}>
        <div className="authoring-grid">
          <section
            className="authoring-writing"
            aria-labelledby="editor-writing-title"
            onKeyDown={event =>
              onMarkdownShortcut(event, {
                canFormat: !preview && event.target === contentRef.current,
                onFormat: formatContent,
                onTogglePreview: togglePreview,
              })
            }
          >
            <h2 id="editor-writing-title" className="editor-writing-title">
              {t('content')}
            </h2>
            <WritingToolbar
              preview={preview}
              onTogglePreview={togglePreview}
              onFormat={formatContent}
              text={form.content}
            >
              <VoiceCapture
                compact
                append={text => change('content', [form.content, text].filter(Boolean).join(' ').trim())}
              />
            </WritingToolbar>
            {preview ? (
              <section ref={previewSectionRef} tabIndex={-1} className="authoring-preview" aria-label={a.previewRegion}>
                <Markdown>{form.content}</Markdown>
              </section>
            ) : (
              <label className="editor-content-field">
                <span className="sr-only">{t('content')}</span>
                <textarea
                  ref={contentRef}
                  name="content"
                  className="editor-content"
                  rows={quick ? 6 : 13}
                  required
                  value={form.content}
                  onChange={event => change('content', event.target.value)}
                  aria-invalid={invalidField(error, 'content')}
                  aria-describedby={error ? 'content-hint form-error' : 'content-hint'}
                />
              </label>
            )}
            <p id="content-hint" className="muted">
              {t('contentHint')}
            </p>
          </section>
          <div className="authoring-aside">
            <div className="editor-meta">{field('date', t('date'))}</div>
            {field('title', t('diaryTitle'), 'title-input')}
            <CompanyContextInput
              value={stockSymbols}
              onChange={setStockSymbols}
              invalid={invalidField(error, 'stockSymbols')}
            />
            {!quick && (
              <>
                <TagField
                  id="editor-tags"
                  value={tagText}
                  onChange={changeTags}
                  recent={recentTags}
                  selected={form.tags.map(tag => tag.trim()).filter(Boolean)}
                  onToggle={toggleRecentTag}
                  invalid={invalidField(error, 'tags')}
                  errorId={error ? 'form-error' : undefined}
                />
                <Disclosure className="quick-snippets">
                  <DisclosureSummary>
                    <span className="authoring-summary-row">{quickCopy[locale].snippets}</span>
                  </DisclosureSummary>
                  <div className="authoring-field">
                    <label htmlFor="editor-snippet">{quickCopy[locale].snippets}</label>
                    <select id="editor-snippet" value={snippetId} onChange={event => setSnippetId(event.target.value)}>
                      {[...quickSnippets, ...customSnippets].map(item => (
                        <option value={item.id} key={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="actions">
                    <button type="button" className="secondary button-compact" onClick={insertSnippet}>
                      {quickCopy[locale].insert}
                    </button>
                  </div>
                </Disclosure>
              </>
            )}
          </div>
          {!quick && (
            <section className="authoring-fields editor-sections" aria-label={labels.moreRegions}>
              <p className="muted editor-timezone">
                {labels.timezoneNote} {timezone}
              </p>
              <EditorSection
                id="original"
                title={labels.original}
                initialOpen={Boolean(initial.thesis || initial.risk || initial.execution)}
              >
                <div className="editor-section-body">
                  {field('thesis', labels.thesis)}
                  {field('risk', labels.risk)}
                  {field('execution', labels.execution)}
                </div>
              </EditorSection>
              <EditorSection
                id="transactions"
                title={ledgerCopy[locale].title}
                initialOpen={Boolean(initial.transactions?.length) || initialOpenTransactions || handoffApplied}
              >
                <BuyTransactionFields inSection value={transactions} pending={pending} onChange={setTransactions} />
              </EditorSection>
              <EditorSection
                id="review"
                title={reviewScheduleCopy[locale].review}
                initialOpen={Boolean(initial.reviewDueAt) || focusSchedule}
              >
                <ReviewScheduling
                  inSection
                  value={reviewTime}
                  instant={reviewInstant}
                  autoFocus={focusSchedule && !restorable}
                  onChange={(value, instant) => {
                    setReviewTime(value)
                    setReviewInstant(instant)
                  }}
                />
              </EditorSection>
              <EditorSection
                id="reminders"
                title={reminderCopy[locale].title}
                initialOpen={Boolean(initial.alerts?.length)}
              >
                <AlertFields
                  inSection
                  value={reminders}
                  pending={pending}
                  editing={Boolean(id)}
                  onChange={setReminders}
                />
              </EditorSection>
            </section>
          )}
          <div className="authoring-footer">
            {transactionError && (
              <p className="error" role="alert">
                {transactionError}
              </p>
            )}
            {invalidField(error, 'transactions') && <p className="error">{ledgerCopy[locale].oversell}</p>}
            <FailureNotice
              focusField
              failure={error}
              messageOverride={
                dateConflict && error?.code === 'DIARY_ALREADY_EXISTS'
                  ? labels.conflictTitle
                  : error?.code === 'DIARY_REVISION_CONFLICT'
                    ? writeRecoveryCopy[locale].revisionConflict
                    : undefined
              }
            />
          </div>
        </div>
      </fieldset>
      {dateConflict && (
        <section className="editor-conflict" role="region" aria-labelledby="diary-conflict-title">
          <h2 id="diary-conflict-title">{labels.conflictTitle}</h2>
          <p>
            {labels.conflictExisting}: <strong>{dateConflict.title}</strong> ·{' '}
            <time dateTime={dateConflict.date}>{dateConflict.date}</time>
          </p>
          <p>{labels.conflictDraft}</p>
          <ul>
            <li>{labels.conflictKeep}</li>
            <li>{labels.conflictContent}</li>
            {changes.tags.length > 0 && <li>{labels.conflictTags}</li>}
            {changes.companies.length > 0 && <li>{labels.conflictCompanies}</li>}
            {changes.original > 0 && <li>{labels.conflictOriginal}</li>}
            {changes.hasSchedule && <li>{labels.conflictSchedule}</li>}
            {changes.hasTransactions > 0 && <li>{labels.conflictTransactions}</li>}
            {changes.alerts.length > 0 && <li>{labels.conflictAlerts}</li>}
          </ul>
          <div className="actions" role="group" aria-label={labels.conflictTitle}>
            <button
              type="button"
              onClick={() => void appendConflict()}
              disabled={pending || appendLocked || Boolean(recoveryState)}
            >
              {labels.conflictAppend}
            </button>
            <Link
              className="inline-link"
              to={`/diaries/${dateConflict.id}/edit`}
              onClick={event => {
                if (pending) {
                  event.preventDefault()
                  return
                }
                if (!flushDraft()) {
                  event.preventDefault()
                  setError({ message: writeRecoveryCopy[locale].uncertain, code: 'SYS_INTERNAL_ERROR', fields: [] })
                } else dirtyRef.current = false
              }}
            >
              {labels.conflictEdit}
            </Link>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setDateConflict(null)
                if (!appendLocked) setError(null)
              }}
            >
              {labels.conflictCancel}
            </button>
          </div>
        </section>
      )}
      {(error?.code === 'AUTH_TOKEN_INVALID' || error?.code === 'AUTH_UNAUTHORIZED') && (
        <p className="editor-signin">
          <Link
            className="button secondary"
            to={signInPath(
              id
                ? editorContinuationPath(id, returnTo, focusSchedule)
                : buildCapturePath('new', captureRef.current, form.date),
            )}
          >
            {t('login')}
          </Link>
        </p>
      )}
      {error?.code === 'DIARY_REVISION_CONFLICT' && (
        <div className="actions" role="group" aria-label={writeRecoveryCopy[locale].loadServerVersion}>
          <button type="button" className="secondary" onClick={() => void loadLatest()} disabled={pending}>
            {writeRecoveryCopy[locale].loadServerVersion}
          </button>
        </div>
      )}
      {recoveryState && (
        <div className="actions" role="group" aria-label={writeRecoveryCopy[locale].loadLatest}>
          <button type="button" className="secondary" onClick={() => void loadLatest()} disabled={pending}>
            {writeRecoveryCopy[locale].loadLatest}
          </button>
          <button type="button" className="secondary" onClick={discardDraft} disabled={pending}>
            {labels.discardDraft}
          </button>
        </div>
      )}
      <div className="editor-footer">
        <span
          className={
            saveState === 'failed'
              ? 'save-status is-failed'
              : saveState === 'saving'
                ? 'save-status is-saving'
                : dirty
                  ? 'save-status is-dirty'
                  : 'save-status'
          }
          data-testid="save-status"
          role="status"
        >
          {saveState === 'saving'
            ? labels.statusSaving
            : saveState === 'failed'
              ? labels.statusFailed
              : dirty
                ? labels.statusDirty
                : ''}
        </span>
        <div className="actions">
          <span className="quick-submit-shortcut">
            {quickCopy[locale].submitShortcut} <kbd>⌘ / Ctrl Enter</kbd>
          </span>
          {id && (
            <button type="button" className="secondary" onClick={() => navigate(returnTo ?? `/diaries/${id}`)}>
              {labels.cancel}
            </button>
          )}
          <ActionButton
            type="submit"
            pending={pending}
            disabled={
              Boolean(recoveryState) ||
              Boolean(dateConflict) ||
              appendLocked ||
              error?.code === 'DIARY_REVISION_CONFLICT' ||
              !form.content.trim()
            }
          >
            {t('save')}
          </ActionButton>
        </div>
      </div>
    </form>
  )
}
