import { useState } from 'react'
import { dispatchAppEvent } from './app-events'
import { calendarDateInTimezone } from '@diary/domain'
import { diaryReviewWorkflowResponseSchema } from '@diary/contracts/review'
import { ActionButton, api } from './ui'
import { apiFailure, FailureNotice, type Failure } from './api-error'
import { quickCopy } from './quick-copy'

export const REVIEW_PRESETS = [
  { key: 'week', days: 7, label: 'reviewWeek' },
  { key: 'month', days: 30, label: 'reviewMonth' },
  { key: 'quarter', days: 90, label: 'reviewQuarter' },
] as const

function deviceTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

export function QuickReviewSchedule({
  id,
  revision,
  timezone,
  c,
  onScheduled,
}: {
  id: string
  revision: number
  timezone: string | null
  c: (typeof quickCopy)['en']
  onScheduled?: (payload: { reviewDueAt: string; revision: number }) => void
}) {
  const [pending, setPending] = useState<string | null>(null)
  const [scheduled, setScheduled] = useState<string | null>(null)
  const [failure, setFailure] = useState<Failure | null>(null)

  async function schedule(preset: (typeof REVIEW_PRESETS)[number]) {
    setPending(preset.key)
    setFailure(null)
    const dueAt = new Date(Date.now() + preset.days * 86400000)
    const dueIso = dueAt.toISOString()
    try {
      const result = await api.PATCH('/api/diaries/{id}/review-schedule', {
        params: { path: { id } },
        body: { reviewDueAt: dueIso, expectedRevision: revision },
      })
      if (!result.response.ok) {
        setFailure(apiFailure(result.error, c.reviewScheduleFailed))
        return
      }
      const parsed = diaryReviewWorkflowResponseSchema.safeParse(result.data)
      const nextRevision = parsed.success ? parsed.data.revision : revision + 1
      const nextDueAt = parsed.success ? (parsed.data.review.reviewDueAt ?? dueIso) : dueIso
      setScheduled(timezone ? calendarDateInTimezone(dueAt, timezone) : calendarDateInTimezone(dueAt, deviceTimezone()))
      dispatchAppEvent('diary-reminders-changed')
      onScheduled?.({ reviewDueAt: nextDueAt, revision: nextRevision })
    } catch {
      setFailure(apiFailure(null, c.reviewScheduleFailed))
    } finally {
      setPending(null)
    }
  }

  if (scheduled)
    return (
      <p className="quick-saved-review-done" role="status" data-testid="quick-review-scheduled">
        {c.reviewScheduled} <time dateTime={scheduled}>{scheduled}</time>
      </p>
    )
  return (
    <div className="quick-saved-review">
      <p id="quick-review-label">{c.reviewSchedulePrompt}</p>
      <div className="actions" role="group" aria-labelledby="quick-review-label">
        {REVIEW_PRESETS.map(preset => (
          <ActionButton
            key={preset.key}
            type="button"
            className="quiet-button button-compact"
            data-testid={`quick-review-${preset.key}`}
            pending={pending === preset.key}
            disabled={pending !== null && pending !== preset.key}
            onClick={() => void schedule(preset)}
          >
            {c[preset.label]}
          </ActionButton>
        ))}
      </div>
      <FailureNotice failure={failure} id="quick-review-error" />
    </div>
  )
}
