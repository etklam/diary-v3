import type { FormEvent } from 'react'
import { FailureNotice, type Failure } from '../../api-error'
import type { DiaryLibraryCopy } from '../../diary-library-copy'
import type { SavedView } from './saved-view-query'

type SavedViewsBarProps = {
  libraryCopy: DiaryLibraryCopy
  t: (key: 'cancel' | 'retry') => string
  selectedView: SavedView | null
  selectedViewIsDirty: boolean
  sessionScopedSavedViews: SavedView[]
  savedViewsLoading: boolean
  savedViewPending: boolean
  savedViewEditor: 'save' | 'rename' | null
  savedViewName: string
  savedViewNotice: string | null
  savedViewsError: Failure | null
  onApplyView: (view: SavedView) => void
  onClearActiveView: () => void
  onOpenSave: () => void
  onOpenRename: () => void
  onUpdate: () => void
  onDelete: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onNameChange: (value: string) => void
  onClearNotice: () => void
  onCancelEditor: () => void
  onRetry: () => void
}

/** Saved-view selection, rename/update/delete and the save editor. */
export function SavedViewsBar({
  libraryCopy,
  t,
  selectedView,
  selectedViewIsDirty,
  sessionScopedSavedViews,
  savedViewsLoading,
  savedViewPending,
  savedViewEditor,
  savedViewName,
  savedViewNotice,
  savedViewsError,
  onApplyView,
  onClearActiveView,
  onOpenSave,
  onOpenRename,
  onUpdate,
  onDelete,
  onSubmit,
  onNameChange,
  onClearNotice,
  onCancelEditor,
  onRetry,
}: SavedViewsBarProps) {
  return (
    <section className="diary-library-view-toolbar" aria-label={libraryCopy.savedViews}>
      <div className="diary-library-view-select">
        <label>
          {libraryCopy.chooseView}
          <select
            value={selectedView?.id ?? ''}
            onChange={event => {
              const view = sessionScopedSavedViews.find(item => item.id === event.target.value)
              if (view) onApplyView(view)
              else onClearActiveView()
            }}
            disabled={savedViewsLoading || savedViewPending}
          >
            <option value="">
              {sessionScopedSavedViews.length ? libraryCopy.chooseView : libraryCopy.noSavedViews}
            </option>
            {sessionScopedSavedViews.map(view => (
              <option key={view.id} value={view.id}>
                {view.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="actions diary-library-view-actions">
        <button
          type="button"
          className="secondary"
          onClick={() => {
            onOpenSave()
            onNameChange('')
            onClearNotice()
          }}
          disabled={savedViewsLoading || savedViewPending}
        >
          {libraryCopy.saveView}
        </button>
        {selectedView && (
          <>
            {selectedViewIsDirty && (
              <button type="button" className="secondary" onClick={onUpdate} disabled={savedViewPending}>
                {libraryCopy.update}
              </button>
            )}
            <button
              type="button"
              className="secondary"
              onClick={() => {
                onOpenRename()
                onNameChange(selectedView.name)
                onClearNotice()
              }}
              disabled={savedViewPending}
            >
              {libraryCopy.rename}
            </button>
            <button type="button" className="secondary danger-button" onClick={onDelete} disabled={savedViewPending}>
              {libraryCopy.remove}
            </button>
          </>
        )}
      </div>
      {selectedViewIsDirty && (
        <p className="diary-library-view-dirty" role="status">
          {libraryCopy.viewDirty}
        </p>
      )}
      {savedViewEditor && (
        <form className="diary-library-view-editor" onSubmit={onSubmit}>
          <label>
            {libraryCopy.viewName}
            <input
              value={savedViewName}
              maxLength={80}
              autoFocus
              onChange={event => onNameChange(event.target.value)}
            />
          </label>
          <div className="actions">
            <button type="submit" disabled={savedViewPending}>
              {savedViewEditor === 'rename' ? libraryCopy.rename : libraryCopy.save}
            </button>
            <button type="button" className="secondary" onClick={onCancelEditor} disabled={savedViewPending}>
              {t('cancel')}
            </button>
          </div>
        </form>
      )}
      {savedViewNotice && (
        <p className="diary-library-view-notice" role="status" aria-live="polite">
          {savedViewNotice}
        </p>
      )}
      {savedViewsError && (
        <div className="diary-library-view-error">
          <FailureNotice failure={savedViewsError} />
          <button type="button" className="secondary" onClick={onRetry}>
            {t('retry')}
          </button>
        </div>
      )}
      <p className="muted diary-library-view-hint">{libraryCopy.viewLimit}</p>
    </section>
  )
}
