import { useEffect, useState } from 'react'
import { useSessionState } from './session'
import { subscribeAppEvent, type AppEventName } from './app-events'
import { invalidateReviewQueue, readReviewQueue } from './reviews-resource'

/**
 * How many reviews need attention now — overdue plus due today. Upcoming and
 * unscheduled items are deliberately excluded: a navigation badge is a count of
 * work waiting, not a backlog total.
 *
 * The queue endpoint computes every bucket in one snapshot, so the shared
 * resource asks for the overview's first page once and both surfaces keep what
 * they need from it. A short cache keeps a count that appears on every route
 * from turning into a request per navigation.
 */
const REFRESH_EVENTS: readonly AppEventName[] = ['diary-quick-saved', 'diary-reminders-changed']

/** Null until known, and null whenever the count cannot be read — a badge never
 * guesses, and a failed read leaves the navigation item unannotated. */
export function useReviewCount(): number | null {
  const session = useSessionState()
  const [count, setCount] = useState<number | null>(null)

  useEffect(() => {
    if (session.authenticated !== true) {
      setCount(null)
      return
    }
    let active = true
    const load = () => {
      readReviewQueue(session.revision)
        .then(result => {
          if (active) setCount(result.ok ? result.data.counts.overdue + result.data.counts.today : null)
        })
        .catch(() => {
          if (active) setCount(null)
        })
    }
    const refresh = () => {
      invalidateReviewQueue()
      load()
    }
    load()
    // A quick capture can schedule a review, and completing or rescheduling one
    // changes what is still waiting.
    const stops = REFRESH_EVENTS.map(event => subscribeAppEvent(event, refresh))
    return () => {
      active = false
      for (const stop of stops) stop()
    }
  }, [session.authenticated, session.revision])

  return count
}
