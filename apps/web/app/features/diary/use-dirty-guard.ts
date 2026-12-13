import { useEffect, type RefObject } from 'react'
import { useBlocker } from 'react-router'
import type { ConfirmRequest } from '../../ui'

type DirtyGuardOptions = {
  /** Current dirty state; held in a ref so navigation checks read the latest value. */
  dirtyRef: RefObject<boolean>
  /** `false` means the session is known signed out, where nothing is unsaved. */
  authenticated: boolean | null | undefined
  confirm: (request: ConfirmRequest) => Promise<boolean>
  title: string
  body: string
  confirmLabel: string
  /** A navigation that must be abandoned rather than prompted (for example, an in-flight save). */
  canNavigate?: () => boolean
}

/**
 * Ask before leaving a dirty authoring surface.
 *
 * `useBlocker` covers in-app navigation; `beforeunload` covers closing or
 * reloading the tab. Confirming clears the dirty ref before proceeding so the
 * guard cannot prompt again for the navigation it just allowed.
 */
export function useDirtyGuard({
  dirtyRef,
  authenticated,
  confirm,
  title,
  body,
  confirmLabel,
  canNavigate,
}: DirtyGuardOptions) {
  const blocker = useBlocker(() => dirtyRef.current && authenticated !== false)

  useEffect(() => {
    if (blocker.state !== 'blocked') return
    if (canNavigate !== undefined && !canNavigate()) {
      blocker.reset()
      return
    }
    void confirm({ title, body, confirm: confirmLabel, tone: 'danger' }).then(ok => {
      if (ok) {
        dirtyRef.current = false
        blocker.proceed?.()
      } else blocker.reset?.()
    })
  }, [blocker, confirm, title, body, confirmLabel, canNavigate])

  useEffect(() => {
    const before = (event: BeforeUnloadEvent) => {
      if (dirtyRef.current) {
        event.preventDefault()
        event.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', before)
    return () => window.removeEventListener('beforeunload', before)
  }, [dirtyRef])
}
