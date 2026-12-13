/**
 * The browser's custom application events, in one typed place.
 *
 * These names cross component boundaries that props cannot reach — the shell
 * sidebar, the command palette and the routed surface all need to hear that a
 * diary, reminder, price alert or watchlist changed. The strings are part of
 * the running contract (E2E tests dispatch them directly), so they stay
 * verbatim; only the untyped `Event` boilerplate moves here.
 */
export type AppEventName =
  | 'diary-quick-saved'
  | 'diary-reminders-changed'
  | 'diary-price-alerts-changed'
  | 'diary-saved'
  | 'diary-watchlist-changed'
  | 'diary-article-cache-invalidated'

export function dispatchAppEvent(name: AppEventName): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new Event(name))
}

export function subscribeAppEvent(name: AppEventName, listener: EventListener): () => void {
  if (typeof window === 'undefined') return () => {}
  window.addEventListener(name, listener)
  return () => window.removeEventListener(name, listener)
}
