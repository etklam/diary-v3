import { useCallback, useEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from 'react'
import { useBlocker } from 'react-router'
import { stockSymbolSchema } from '@diary/contracts/watchlist'
import { clearDraftEnvelope, readDraftEnvelope, useDraftLifecycle } from '../../draft-lifecycle'
import { sameTradePlanForm, tradePlanFields, type TradePlanForm } from '../../trade-plan-draft'
import type { ConfirmRequest } from '../../ui'

type PrefillConflict = { draft: TradePlanForm; prefill: Partial<TradePlanForm> }

type UseTradePlanDraftOptions = {
  id: string | undefined
  prefill: string | null
  params: URLSearchParams
  form: TradePlanForm
  setForm: Dispatch<SetStateAction<TradePlanForm>>
  dirty: boolean
  routeReady: boolean
  accountConfirmed: boolean
  accountId: string | null
  draftKey: string | null
  serverBaseline: TradePlanForm | null
  sessionAuthenticated: boolean | null
  allowNavigation: RefObject<boolean>
  confirm: (request: ConfirmRequest) => Promise<boolean>
  discardLabel: string
  discardConfirmLabel: string
}

function isTradePlanForm(value: unknown): value is TradePlanForm {
  return Boolean(
    value &&
    typeof value === 'object' &&
    tradePlanFields.every(key => typeof (value as Record<string, unknown>)[key] === 'string'),
  )
}

function readPositionSizingPrefill(raw: string | null): Partial<TradePlanForm> | null {
  if (!raw) return null
  try {
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object') return null
    const record = value as Record<string, unknown>
    const patch: Partial<TradePlanForm> = {}
    for (const key of ['symbol', 'status', 'entryPrice', 'maxPositionSize', 'notes'] as const) {
      if (typeof record[key] === 'string') patch[key] = record[key]
    }
    return Object.keys(patch).length ? patch : null
  } catch {
    return null
  }
}

function readQueryPrefill(params: URLSearchParams): Partial<TradePlanForm> | null {
  const patch: Partial<TradePlanForm> = {}
  const symbolRaw = params.get('symbol')
  if (symbolRaw) {
    const parsed = stockSymbolSchema.safeParse(symbolRaw)
    if (parsed.success) patch.symbol = parsed.data
  }
  for (const key of ['entryPrice', 'stopLoss', 'targetPrice'] as const) {
    const raw = params.get(key)?.trim()
    if (raw && /^\d+(?:\.\d{1,6})?$/.test(raw)) patch[key] = raw
  }
  return Object.keys(patch).length ? patch : null
}

/**
 * Draft persistence, restore/prefill reconciliation and the leave guard for the
 * trade plan form. The route owns fetching and saving; this hook owns the
 * device-local draft and the query/session-storage prefill it may collide with.
 */
export function useTradePlanDraft({
  id,
  prefill,
  params,
  form,
  setForm,
  dirty,
  routeReady,
  accountConfirmed,
  accountId,
  draftKey,
  serverBaseline,
  sessionAuthenticated,
  allowNavigation,
  confirm,
  discardLabel,
  discardConfirmLabel,
}: UseTradePlanDraftOptions) {
  const [restorable, setRestorable] = useState<TradePlanForm | null>(null)
  const [prefillConflict, setPrefillConflict] = useState<PrefillConflict | null>(null)
  const [draftStatus, setDraftStatus] = useState<'none' | 'saved' | 'unavailable'>('none')
  const initializedDraft = useRef<string | null>(null)

  const draftPaused = !routeReady || serverBaseline === null || Boolean(restorable || prefillConflict)
  const onDraftPersist = useCallback(
    (persisted: boolean) => {
      if (persisted) setDraftStatus('saved')
      else if (dirty) setDraftStatus('unavailable')
    },
    [dirty],
  )
  const { suppressDraft } = useDraftLifecycle({
    key: draftKey,
    value: form,
    dirty,
    paused: draftPaused,
    onPersist: onDraftPersist,
  })

  const blocker = useBlocker(
    () => !allowNavigation.current && Boolean(dirty) && sessionAuthenticated === true && routeReady,
  )
  useEffect(() => {
    if (blocker.state !== 'blocked') return
    void confirm({ title: discardLabel, confirm: discardConfirmLabel }).then(ok => {
      if (ok) {
        suppressDraft()
        blocker.proceed()
      } else blocker.reset()
    })
  }, [blocker, discardLabel, discardConfirmLabel, suppressDraft, confirm])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const leave = (event: BeforeUnloadEvent) => {
      if (dirty) {
        event.preventDefault()
        event.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', leave)
    return () => window.removeEventListener('beforeunload', leave)
  }, [dirty])

  useEffect(() => {
    if (
      !accountConfirmed ||
      !accountId ||
      !draftKey ||
      !serverBaseline ||
      !routeReady ||
      initializedDraft.current === draftKey
    )
      return
    initializedDraft.current = draftKey
    const draft = readDraftEnvelope(draftKey, isTradePlanForm)
    const sizing =
      !id && prefill === 'position-sizing' && typeof window !== 'undefined'
        ? readPositionSizingPrefill(sessionStorage.getItem('tradePlanPrefill'))
        : !id
          ? readQueryPrefill(params)
          : null
    if (draft && !sameTradePlanForm(draft, serverBaseline)) {
      if (sizing) setPrefillConflict({ draft, prefill: sizing })
      else setRestorable(draft)
    } else if (sizing) {
      setForm(current => ({ ...current, ...sizing }))
      if (prefill === 'position-sizing') sessionStorage.removeItem('tradePlanPrefill')
    }
  }, [accountConfirmed, accountId, draftKey, serverBaseline, routeReady, id, prefill, params, setForm])

  function applyDraft(value: TradePlanForm) {
    setForm(value)
    setRestorable(null)
    setPrefillConflict(null)
    setDraftStatus('saved')
  }
  function applyPrefill(value: Partial<TradePlanForm>) {
    setForm(current => ({ ...current, ...value }))
    setRestorable(null)
    setPrefillConflict(null)
    if (typeof window !== 'undefined') sessionStorage.removeItem('tradePlanPrefill')
  }
  function discardDraft() {
    if (draftKey) clearDraftEnvelope(draftKey)
    setRestorable(null)
    setPrefillConflict(null)
    setDraftStatus('none')
  }
  /** Clear restore/prefill state after a session or record switch. */
  const resetDraftState = useCallback(() => {
    initializedDraft.current = null
    setRestorable(null)
    setPrefillConflict(null)
  }, [])

  return {
    restorable,
    prefillConflict,
    draftStatus,
    setDraftStatus,
    suppressDraft,
    applyDraft,
    applyPrefill,
    discardDraft,
    resetDraftState,
  }
}
