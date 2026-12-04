import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { api, useUi } from '../ui'
import { diaryCopy } from '../diary-copy'
import { DiaryEditor, type DiaryFields } from '../diary-editor'
import { apiFailure, FailureNotice, type Failure } from '../api-error'
import { safeReturnPath, signInPath } from '../session'
export default function EditDiary() {
  const { id } = useParams()
  const location = useLocation()
  const { t, locale } = useUi()
  const labels = diaryCopy[locale]
  // The record id and the fields it produced travel together. Rendering an
  // editor for id=2 with id=1's fields let a save target the new id with the
  // old record's content and revision.
  const [entry, setEntry] = useState<{ id: string; fields: DiaryFields } | null>(null)
  const [error, setError] = useState<Failure | null>(null)
  const [accountId, setAccountId] = useState('')
  const requestEpoch = useRef(0)
  const rawReturnTo = new URLSearchParams(location.search).get('returnTo')
  const returnTo = rawReturnTo && safeReturnPath(rawReturnTo) === rawReturnTo ? rawReturnTo : null
  const focusSchedule = location.hash === '#review-schedule'
  async function load(targetId: string) {
    const epoch = ++requestEpoch.current
    setEntry(null)
    setError(null)
    if (!targetId) return
    try {
      const response = await api.GET('/api/diaries/{id}', { params: { path: { id: targetId } } })
      if (epoch !== requestEpoch.current) return
      if (response.response.ok && response.data) {
        const diary = response.data
        setEntry({
          id: targetId,
          fields: {
            ...diary,
            content: diary.content ?? '',
            thesis: diary.thesis ?? null,
            risk: diary.risk ?? null,
            execution: diary.execution ?? null,
          },
        })
        setAccountId(diary.userId)
      } else setError(apiFailure(response.error, t('failed')))
    } catch {
      if (epoch === requestEpoch.current) setError(apiFailure(null, t('connection')))
    }
  }
  useEffect(() => {
    void load(id ?? '')
    return () => {
      requestEpoch.current++
    }
  }, [id])
  const continuation = `/diaries/${id}/edit${returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : ''}${focusSchedule ? '#review-schedule' : ''}`
  return (
    <section className="editor authoring-two-column">
      <h1>{labels.edit}</h1>
      {error ? (
        <>
          <FailureNotice failure={error} />
          <button onClick={() => void load(id ?? '')}>{t('retry')}</button>
          <Link className="inline-link" to={signInPath(continuation)}>
            {t('login')}
          </Link>
        </>
      ) : entry && entry.id === id ? (
        <DiaryEditor
          key={entry.id}
          initial={entry.fields}
          id={entry.id}
          accountId={accountId || undefined}
          returnTo={returnTo}
          focusSchedule={focusSchedule}
        />
      ) : (
        <p role="status">{t('loading')}</p>
      )}
    </section>
  )
}
