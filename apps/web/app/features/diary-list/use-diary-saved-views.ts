import { useCallback, useEffect, useState, type FormEvent, type RefObject } from 'react'
import {
  diarySavedViewCreateRequestSchema,
  diarySavedViewListResponseSchema,
  diarySavedViewSchema,
  diarySavedViewUpdateRequestSchema,
} from '@diary/contracts/diary-saved-view'
import { api } from '../../api-client'
import { apiFailure, type Failure } from '../../api-error'
import type { DiaryLibraryCopy } from '../../diary-library-copy'
import { getSessionRevision } from '../../session'
import type { ConfirmRequest } from '../../ui'
import { queryFingerprint, savedViewKeys, type SavedView, type SavedViewQuery } from './saved-view-query'

type SavedViewsSession = { authenticated: boolean | null; revision: number }

type UseDiarySavedViewsOptions = {
  session: SavedViewsSession
  privateEpoch: RefObject<number>
  setParams: (next: URLSearchParams) => void
  currentViewQuery: SavedViewQuery
  currentViewFingerprint: string
  focusResults: RefObject<boolean>
  libraryCopy: DiaryLibraryCopy
  t: (key: 'failed' | 'connection') => string
  confirm: (request: ConfirmRequest) => Promise<boolean>
  /** Clear the route's own private result state when access is revoked. */
  onClearResults: () => void
}

/**
 * Saved-view list, selection and CRUD for the diary list.
 *
 * Reconciles ambiguous mutations by re-reading the list, and keeps every state
 * write scoped to the session epoch it began under.
 */
export function useDiarySavedViews({
  session,
  privateEpoch,
  setParams,
  currentViewQuery,
  currentViewFingerprint,
  focusResults,
  libraryCopy,
  t,
  confirm,
  onClearResults,
}: UseDiarySavedViewsOptions) {
  const [savedViews, setSavedViews] = useState<SavedView[]>([])
  const [savedViewsLoading, setSavedViewsLoading] = useState(true)
  const [savedViewsError, setSavedViewsError] = useState<Failure | null>(null)
  const [savedViewNotice, setSavedViewNotice] = useState<string | null>(null)
  const [savedViewName, setSavedViewName] = useState('')
  const [savedViewEditor, setSavedViewEditor] = useState<'save' | 'rename' | null>(null)
  const [savedViewPending, setSavedViewPending] = useState(false)
  const [savedViewsRetry, setSavedViewsRetry] = useState(0)
  const [activeSavedViewId, setActiveSavedViewId] = useState<string | null>(null)
  const [savedViewsSessionRevision, setSavedViewsSessionRevision] = useState<number | null>(null)

  const clearSavedViews = useCallback(() => {
    setSavedViews([])
    setSavedViewsError(null)
    setSavedViewNotice(null)
    setSavedViewName('')
    setSavedViewEditor(null)
    setSavedViewPending(false)
    setActiveSavedViewId(null)
    setSavedViewsSessionRevision(null)
  }, [])

  const clearPrivateResults = useCallback(() => {
    privateEpoch.current += 1
    clearSavedViews()
    onClearResults()
  }, [privateEpoch, clearSavedViews, onClearResults])

  const clearActiveView = useCallback(() => setActiveSavedViewId(null), [])

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    const requestEpoch = privateEpoch.current
    const requestSessionRevision = session.revision
    setSavedViewsLoading(true)
    if (session.authenticated === false) {
      clearPrivateResults()
      setSavedViewsLoading(false)
      return () => {
        active = false
        controller.abort()
      }
    }
    api
      .GET('/api/diaries/saved-views', { signal: controller.signal })
      .then(response => {
        if (!active || requestEpoch !== privateEpoch.current) return
        if (response.response.status === 401 || response.response.status === 403) {
          clearPrivateResults()
          setSavedViewsError(apiFailure(response.error, t('failed')))
          setSavedViewsLoading(false)
        } else if (requestSessionRevision !== getSessionRevision()) {
          return
        } else if (response.response.ok && response.data) {
          const parsed = diarySavedViewListResponseSchema.safeParse(response.data)
          if (parsed.success) {
            setSavedViews(parsed.data.views)
            setSavedViewsSessionRevision(requestSessionRevision)
            setSavedViewsError(null)
          } else setSavedViewsError(apiFailure(null, t('failed')))
        } else setSavedViewsError(apiFailure(response.error, t('failed')))
      })
      .catch(() => {
        if (active && requestSessionRevision === getSessionRevision())
          setSavedViewsError(apiFailure(null, t('connection')))
      })
      .finally(() => {
        if (active && requestSessionRevision === getSessionRevision()) setSavedViewsLoading(false)
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [savedViewsRetry, session.authenticated, session.revision, privateEpoch, clearPrivateResults])

  const sessionScopedSavedViews =
    session.authenticated === true && savedViewsSessionRevision === session.revision ? savedViews : []
  const selectedView =
    sessionScopedSavedViews.find(view => view.id === activeSavedViewId) ??
    sessionScopedSavedViews.find(view => queryFingerprint(view.query) === currentViewFingerprint) ??
    null
  const selectedViewIsDirty = selectedView !== null && queryFingerprint(selectedView.query) !== currentViewFingerprint

  function applySavedView(view: SavedView) {
    const next = new URLSearchParams()
    for (const key of savedViewKeys) {
      const value = view.query[key]
      if (value !== undefined && value !== '' && !(key === 'sortBy' && value === 'date-desc'))
        next.set(key, String(value))
    }
    focusResults.current = true
    setSavedViewNotice(null)
    setActiveSavedViewId(view.id)
    setParams(next)
  }

  async function reconcileSavedViews() {
    const requestEpoch = privateEpoch.current
    const requestSessionRevision = session.revision
    try {
      const response = await api.GET('/api/diaries/saved-views')
      if (requestEpoch !== privateEpoch.current || requestSessionRevision !== getSessionRevision()) return null
      if (response.response.status === 401 || response.response.status === 403) {
        clearPrivateResults()
        setSavedViewsError(apiFailure(response.error, t('failed')))
        return null
      }
      const parsed = response.response.ok ? diarySavedViewListResponseSchema.safeParse(response.data) : null
      if (!parsed?.success) {
        setSavedViewsError(apiFailure(response.error, t('failed')))
        return null
      }
      setSavedViews(parsed.data.views)
      setSavedViewsSessionRevision(requestSessionRevision)
      setSavedViewsError(null)
      return parsed.data.views
    } catch {
      setSavedViewsError(apiFailure(null, t('connection')))
      return null
    }
  }

  async function reconcileSavedViewMutation(successMessage: string, matches: (view: SavedView) => boolean) {
    const views = await reconcileSavedViews()
    const observed = views?.find(matches)
    if (!observed) {
      setSavedViewNotice(t('failed'))
      return false
    }
    setActiveSavedViewId(observed.id)
    setSavedViewEditor(null)
    setSavedViewName('')
    setSavedViewNotice(successMessage)
    return true
  }

  async function saveSavedView(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (savedViewPending) return
    const name = savedViewName.trim()
    if (!name) {
      setSavedViewNotice(libraryCopy.viewNameRequired)
      return
    }
    const renameTarget = savedViewEditor === 'rename' ? selectedView : null
    const isRename = renameTarget !== null
    const failedMessage = () => apiFailure(null, t('failed')).message
    setSavedViewPending(true)
    setSavedViewNotice(null)
    try {
      const response = isRename
        ? await api.PATCH('/api/diaries/saved-views/{id}', {
            params: { path: { id: renameTarget.id } },
            body: diarySavedViewUpdateRequestSchema.parse({ name }),
          })
        : await api.POST('/api/diaries/saved-views', {
            body: diarySavedViewCreateRequestSchema.parse({ name, query: currentViewQuery }),
          })
      if (!response.response.ok || !response.data) {
        if (response.response.status === 401 || response.response.status === 403) {
          clearPrivateResults()
          setSavedViewNotice(apiFailure(response.error, t('failed')).message)
          return
        }
        if (response.response.status >= 500 || response.response.status === 404) {
          await reconcileSavedViewMutation(isRename ? libraryCopy.viewUpdated : libraryCopy.viewSaved, view =>
            isRename
              ? view.id === renameTarget.id && view.name === name
              : view.name.toLocaleLowerCase() === name.toLocaleLowerCase() &&
                queryFingerprint(view.query) === queryFingerprint(currentViewQuery),
          )
          return
        }
        setSavedViewNotice(apiFailure(response.error, t('failed')).message)
        return
      }
      const parsed = diarySavedViewSchema.safeParse(response.data)
      if (!parsed.success) {
        await reconcileSavedViewMutation(isRename ? libraryCopy.viewUpdated : libraryCopy.viewSaved, view =>
          isRename
            ? view.id === renameTarget.id && view.name === name
            : view.name.toLocaleLowerCase() === name.toLocaleLowerCase() &&
              queryFingerprint(view.query) === queryFingerprint(currentViewQuery),
        )
        return
      }
      setSavedViews(views =>
        isRename ? views.map(view => (view.id === parsed.data.id ? parsed.data : view)) : [...views, parsed.data],
      )
      setActiveSavedViewId(parsed.data.id)
      setSavedViewEditor(null)
      setSavedViewName('')
      setSavedViewNotice(isRename ? libraryCopy.viewUpdated : libraryCopy.viewSaved)
    } catch {
      await reconcileSavedViewMutation(isRename ? libraryCopy.viewUpdated : libraryCopy.viewSaved, view =>
        isRename
          ? view.id === renameTarget.id && view.name === name
          : view.name.toLocaleLowerCase() === name.toLocaleLowerCase() &&
            queryFingerprint(view.query) === queryFingerprint(currentViewQuery),
      ).catch(() => setSavedViewNotice(failedMessage()))
    } finally {
      setSavedViewPending(false)
    }
  }

  async function updateSelectedView() {
    if (!selectedView || savedViewPending) return
    const selectedId = selectedView.id
    const updatedQueryFingerprint = queryFingerprint(currentViewQuery)
    setSavedViewPending(true)
    setSavedViewNotice(null)
    try {
      const response = await api.PATCH('/api/diaries/saved-views/{id}', {
        params: { path: { id: selectedId } },
        body: { query: currentViewQuery },
      })
      if (!response.response.ok || !response.data) {
        if (response.response.status === 401 || response.response.status === 403) {
          clearPrivateResults()
          setSavedViewNotice(apiFailure(response.error, t('failed')).message)
          return
        }
        if (response.response.status >= 500 || response.response.status === 404) {
          await reconcileSavedViewMutation(
            libraryCopy.viewUpdated,
            view => view.id === selectedId && queryFingerprint(view.query) === updatedQueryFingerprint,
          )
          return
        }
        setSavedViewNotice(apiFailure(response.error, t('failed')).message)
        return
      }
      const parsed = diarySavedViewSchema.safeParse(response.data)
      if (!parsed.success) {
        await reconcileSavedViewMutation(
          libraryCopy.viewUpdated,
          view => view.id === selectedId && queryFingerprint(view.query) === updatedQueryFingerprint,
        )
        return
      }
      setSavedViews(views => views.map(view => (view.id === parsed.data.id ? parsed.data : view)))
      setSavedViewNotice(libraryCopy.viewUpdated)
    } catch {
      await reconcileSavedViewMutation(
        libraryCopy.viewUpdated,
        view => view.id === selectedId && queryFingerprint(view.query) === updatedQueryFingerprint,
      )
    } finally {
      setSavedViewPending(false)
    }
  }

  async function deleteSelectedView() {
    if (!selectedView || savedViewPending) return
    const ok = await confirm({
      title: libraryCopy.remove,
      body: selectedView.name,
      confirm: libraryCopy.remove,
      tone: 'danger',
    })
    if (!ok) return
    const selectedId = selectedView.id
    setSavedViewPending(true)
    setSavedViewNotice(null)
    try {
      const response = await api.DELETE('/api/diaries/saved-views/{id}', { params: { path: { id: selectedId } } })
      if (!response.response.ok) {
        if (response.response.status === 401 || response.response.status === 403) {
          clearPrivateResults()
          setSavedViewNotice(apiFailure(response.error, t('failed')).message)
          return
        }
        if (response.response.status >= 500 || response.response.status === 404) {
          const views = await reconcileSavedViews()
          if (views && !views.some(view => view.id === selectedId)) {
            setActiveSavedViewId(null)
            setSavedViewNotice(libraryCopy.viewDeleted)
          } else setSavedViewNotice(t('failed'))
          return
        }
        setSavedViewNotice(apiFailure(response.error, t('failed')).message)
        return
      }
      setSavedViews(views => views.filter(view => view.id !== selectedId))
      setActiveSavedViewId(null)
      setSavedViewNotice(libraryCopy.viewDeleted)
    } catch {
      const views = await reconcileSavedViews()
      if (views && !views.some(view => view.id === selectedId)) {
        setActiveSavedViewId(null)
        setSavedViewNotice(libraryCopy.viewDeleted)
      } else setSavedViewNotice(t('failed'))
    } finally {
      setSavedViewPending(false)
    }
  }

  return {
    savedViewsLoading,
    savedViewsError,
    savedViewNotice,
    savedViewName,
    savedViewEditor,
    savedViewPending,
    sessionScopedSavedViews,
    selectedView,
    selectedViewIsDirty,
    setSavedViewEditor,
    setSavedViewName,
    setSavedViewNotice,
    setSavedViewsRetry,
    applySavedView,
    saveSavedView,
    updateSelectedView,
    deleteSelectedView,
    clearActiveView,
    clearPrivateResults,
  }
}
