import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { buildCompanyPath, type CaptureContext } from '../../capture-context'
import { quickCopy } from '../../quick-copy'
import { QuickReviewSchedule } from '../../quick-review-schedule'
import { useUi } from '../../ui'

/** What the saved state needs: the id and revision to schedule a review against,
 *  and the account zone the resolved day is named in (ticket 135). */
export type SavedDiary = { id: string; revision: number; timezone: string | null }

export function QuickSavedState({
  id,
  revision,
  timezone,
  captureContext,
  onNew,
  onNavigate,
}: {
  id: string
  revision: number
  timezone: string | null
  captureContext?: CaptureContext | null
  onNew: () => void
  onNavigate?: () => void
}) {
  const { locale } = useUi(),
    c = quickCopy[locale],
    openRef = useRef<HTMLAnchorElement>(null),
    companyPath = buildCompanyPath(captureContext)
  useEffect(() => {
    openRef.current?.focus()
  }, [id])
  // One filled action at the one moment the flow is finished; the rest stay quiet.
  return (
    <section className="quick-saved" role="status" aria-labelledby="quick-saved-title">
      <h2 id="quick-saved-title">{c.savedHeading}</h2>
      <p>{c.saved}</p>
      <div className="actions">
        <Link
          ref={openRef}
          className="button"
          to={`/diaries/${id}`}
          state={{ saved: true, captureContext }}
          onClick={onNavigate}
        >
          {c.openDiary}
        </Link>
        <Link className="button quiet-button" to={`/diaries/${id}/edit`} onClick={onNavigate}>
          {c.editDetails}
        </Link>
        <button type="button" className="quiet-button" onClick={onNew}>
          {c.newNote}
        </button>
        {companyPath && (
          <Link className="button quiet-button" to={companyPath} onClick={onNavigate}>
            {c.returnCompany}
          </Link>
        )}
      </div>
      <QuickReviewSchedule id={id} revision={revision} timezone={timezone} c={c} />
    </section>
  )
}
