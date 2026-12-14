import { useEffect, useState } from 'react'
import { subscribeAppEvent } from './app-events'
import { dispatchAppEvent } from './app-events'
import { Link } from 'react-router'
import { io } from 'socket.io-client'
import { priceAlertListResponseSchema, type PriceAlertResponse } from '@diary/contracts/price-alerts'
import { alertListResponseSchema, type AlertResponse } from '@diary/contracts/alerts'
import { ActionButton, Disclosure, DisclosureSummary, api, useUi } from './ui'
import { apiFailure } from './api-error'
import { CaptureEntry } from './capture-entry'
import { defineCopy } from './locale-copy'
import { useSessionState } from './session'

const reminderBannerCopy = defineCopy(
  {
    dueReminders: '已到期提醒',
    viewReminders: '查看提醒',
    triggeredPrices: '已觸發價格提醒',
    viewPrices: '查看價格提醒',
    showItems: '展開項目',
    dismiss: '忽略',
    snooze1d: '延後 1 天',
    openDiary: '開啟日記',
    actionFailed: '無法更新提醒狀態，請再試一次。',
  },
  {
    'zh-CN': {
      dueReminders: '已到期提醒',
      viewReminders: '查看提醒',
      triggeredPrices: '已触发价格提醒',
      viewPrices: '查看价格提醒',
      showItems: '展开项目',
      dismiss: '忽略',
      snooze1d: '延后 1 天',
      openDiary: '打开日记',
      actionFailed: '无法更新提醒状态，请再试一次。',
    },
    en: {
      dueReminders: 'Due reminders',
      viewReminders: 'View reminders',
      triggeredPrices: 'Triggered price alerts',
      viewPrices: 'View price alerts',
      showItems: 'Show items',
      dismiss: 'Dismiss',
      snooze1d: 'Snooze +1d',
      openDiary: 'Open diary',
      actionFailed: 'Could not update this reminder. Try again.',
    },
  },
)

/**
 * REST is the safety net behind the socket, not the primary channel: it
 * re-establishes the displayed state and refreshes the access cookie well
 * inside its hour-long life. While the socket is live a trigger arrives as an
 * event, so the poll runs slowly; a dropped socket falls back to the short
 * interval until it reconnects. Either way a known upcoming trigger still
 * pulls the next poll forward.
 */
const LIVE_POLL_MS = 300_000
const FALLBACK_POLL_MS = 60_000

/** Socket events are hints; only REST establishes the displayed reminder state. */
export function ForegroundReminders() {
  const session = useSessionState(),
    { locale } = useUi()
  const c = reminderBannerCopy[locale]
  const [count, setCount] = useState(0)
  const [priceCount, setPriceCount] = useState(0)
  const [dueAlerts, setDueAlerts] = useState<AlertResponse[]>([])
  const [triggeredPrices, setTriggeredPrices] = useState<PriceAlertResponse[]>([])
  const [pendingAction, setPendingAction] = useState<{ id: string; kind: 'dismiss' | 'snooze' } | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  useEffect(() => {
    setCount(0)
    setPriceCount(0)
    setDueAlerts([])
    setTriggeredPrices([])
    setActionError(null)
    if (!session.authenticated) return
    let active = true,
      timer: ReturnType<typeof setTimeout> | undefined
    let request: AbortController | undefined
    const socket = io({
      autoConnect: false,
      withCredentials: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10_000,
    })
    async function restore(): Promise<boolean> {
      if (!active || document.visibilityState === 'hidden') return false
      request?.abort()
      const current = new AbortController()
      request = current
      if (timer) clearTimeout(timer)
      let nextTrigger = Number.POSITIVE_INFINITY
      try {
        const [diaryResult, priceResult] = await Promise.allSettled([
          api.GET('/api/alerts', { signal: current.signal }),
          api.GET('/api/stocks/alerts', { signal: current.signal }),
        ])
        if (!active || current.signal.aborted) return false
        const priceResponse = priceResult.status === 'fulfilled' ? priceResult.value : undefined
        const prices = priceAlertListResponseSchema.safeParse(priceResponse?.data)
        if (priceResponse?.response.ok && prices.success) {
          const uniquePrices = [
            ...new Map(prices.data.filter(row => row.isTriggered).map(row => [row.id, row])).values(),
          ]
          setPriceCount(uniquePrices.length)
          setTriggeredPrices(uniquePrices)
        }
        const response = diaryResult.status === 'fulfilled' ? diaryResult.value : undefined
        const parsed = alertListResponseSchema.safeParse(response?.data)
        if (response?.response.ok && parsed.success) {
          const now = Date.now(),
            unique = [...new Map(parsed.data.map(row => [row.id, row])).values()]
          const due = unique.filter(row => Date.parse(row.triggerAt) <= now)
          setCount(due.length)
          setDueAlerts(due)
          const next = unique.find(row => Date.parse(row.triggerAt) > now)
          if (next) nextTrigger = Date.parse(next.triggerAt) - now
          // A server disconnect requires explicit reconnection after REST refreshes cookies.
          if (!socket.connected && !socket.active) socket.connect()
        }
        // Reaching the API at all means the paired read did its job even if a
        // particular endpoint returned an error status.
        return diaryResult.status === 'fulfilled' || priceResult.status === 'fulfilled'
      } catch {
        /* REST retry remains scheduled; a transport hint is not delivery proof. */
        return false
      } finally {
        if (active && !current.signal.aborted) {
          const base = socket.connected ? LIVE_POLL_MS : FALLBACK_POLL_MS
          timer = setTimeout(() => void restore(), Math.max(250, Math.min(base, nextTrigger)))
        }
      }
    }
    const refresh = () => {
      void restore()
    }
    // `socket.connect()` emits `connect` asynchronously. Refreshing at the same
    // time aborts the first REST read when the event lands, so pair them: when
    // we start a connection, let it own one refresh and skip that event.
    let skipNextConnectRefresh = false
    const connectAndRefresh = () => {
      if (socket.connected) {
        refresh()
        return
      }
      skipNextConnectRefresh = true
      socket.connect()
      const paired = restore()
      // The paired `connect` event owns this refresh only while the immediate
      // read reaches the API. If it failed (API down), the next automatic
      // reconnect must refresh instead of consuming a stale skip flag.
      void paired.then(reached => {
        if (!reached && !socket.connected) skipNextConnectRefresh = false
      })
    }
    const connected = () => {
      if (skipNextConnectRefresh) {
        skipNextConnectRefresh = false
        return
      }
      refresh()
    }
    const disconnected = (reason: string) => {
      if (reason === 'io server disconnect') refresh()
    }
    const visibility = () => {
      if (document.visibilityState === 'hidden') {
        socket.disconnect()
        request?.abort()
        if (timer) clearTimeout(timer)
      } else connectAndRefresh()
    }
    socket.on('connect', connected)
    socket.on('alert:triggered', refresh)
    socket.on('alert:dismissed', refresh)
    socket.on('price-alert:triggered', refresh)
    socket.on('disconnect', disconnected)
    document.addEventListener('visibilitychange', visibility)
    const stopReminders = subscribeAppEvent('diary-reminders-changed', refresh)
    const stopPriceAlerts = subscribeAppEvent('diary-price-alerts-changed', refresh)
    if (document.visibilityState !== 'hidden') connectAndRefresh()
    return () => {
      active = false
      request?.abort()
      if (timer) clearTimeout(timer)
      socket.removeAllListeners()
      socket.disconnect()
      document.removeEventListener('visibilitychange', visibility)
      stopReminders()
      stopPriceAlerts()
    }
    // `revision` advances on every session event (including token refresh), but
    // the socket only needs rebuilding when the signed-in identity changes.
    // `authenticated` covers first hydration, expiry and explicit sign-out.
  }, [session.authenticated, session.identity])

  async function handleDismiss(id: string) {
    if (pendingAction) return
    setPendingAction({ id, kind: 'dismiss' })
    setActionError(null)
    try {
      const result = await api.PUT('/api/alerts/{id}/dismiss', { params: { path: { id } } })
      if (result.response.ok) {
        setDueAlerts(current => current.filter(row => row.id !== id))
        setCount(current => Math.max(0, current - 1))
        dispatchAppEvent('diary-reminders-changed')
      } else {
        setActionError(apiFailure(result.error, c.actionFailed).message)
      }
    } catch {
      setActionError(c.actionFailed)
    } finally {
      setPendingAction(null)
    }
  }

  async function handleSnooze1d(id: string) {
    if (pendingAction) return
    setPendingAction({ id, kind: 'snooze' })
    setActionError(null)
    try {
      const triggerAt = new Date(Date.now() + 86_400_000).toISOString()
      const result = await api.PUT('/api/alerts/{id}/snooze', { params: { path: { id } }, body: { triggerAt } })
      if (result.response.ok) {
        setDueAlerts(current => current.filter(row => row.id !== id))
        setCount(current => Math.max(0, current - 1))
        dispatchAppEvent('diary-reminders-changed')
      } else {
        setActionError(apiFailure(result.error, c.actionFailed).message)
      }
    } catch {
      setActionError(c.actionFailed)
    } finally {
      setPendingAction(null)
    }
  }

  if (!session.authenticated || (!count && !priceCount)) return null
  return (
    <>
      {count > 0 && (
        <aside className="foreground-reminders" aria-label={c.dueReminders}>
          <span role="status">
            {c.dueReminders}: {count}
          </span>{' '}
          <Link to="/alerts">{c.viewReminders}</Link>
          {dueAlerts.length > 0 && (
            <Disclosure className="foreground-reminders-detail">
              <DisclosureSummary>
                {c.showItems} ({Math.min(dueAlerts.length, 5)})
              </DisclosureSummary>
              {actionError && (
                <p className="error" role="alert">
                  {actionError}
                </p>
              )}
              <ul className="foreground-reminders-list">
                {dueAlerts.slice(0, 5).map(row => (
                  <li key={row.id}>
                    <span>{row.message}</span>{' '}
                    <Link to={`/diaries/${row.diaryId}`}>{row.diary?.title ?? c.openDiary}</Link>{' '}
                    <ActionButton
                      type="button"
                      className="secondary button-compact"
                      pending={pendingAction?.id === row.id && pendingAction.kind === 'snooze'}
                      disabled={pendingAction !== null}
                      onClick={() => void handleSnooze1d(row.id)}
                    >
                      {c.snooze1d}
                    </ActionButton>{' '}
                    <ActionButton
                      type="button"
                      className="quiet-button button-compact"
                      pending={pendingAction?.id === row.id && pendingAction.kind === 'dismiss'}
                      disabled={pendingAction !== null}
                      onClick={() => void handleDismiss(row.id)}
                    >
                      {c.dismiss}
                    </ActionButton>
                  </li>
                ))}
              </ul>
            </Disclosure>
          )}
        </aside>
      )}
      {priceCount > 0 && (
        <aside className="foreground-reminders" aria-label={c.triggeredPrices}>
          <span role="status">
            {c.triggeredPrices}: {priceCount}
          </span>{' '}
          <Link to="/stocks/alerts">{c.viewPrices}</Link>
          {triggeredPrices.length > 0 && (
            <Disclosure className="foreground-reminders-detail">
              <DisclosureSummary>
                {c.showItems} ({Math.min(triggeredPrices.length, 5)})
              </DisclosureSummary>
              <ul className="foreground-reminders-list">
                {triggeredPrices.slice(0, 5).map(row => (
                  <li key={row.id}>
                    <strong>
                      <Link to={`/stocks/${encodeURIComponent(row.symbol)}`}>{row.symbol}</Link>
                    </strong>{' '}
                    · {row.message ?? row.type} <CaptureEntry symbol={row.symbol} />{' '}
                    <Link to="/stocks/alerts">{c.viewPrices}</Link>
                  </li>
                ))}
              </ul>
            </Disclosure>
          )}
        </aside>
      )}
    </>
  )
}
