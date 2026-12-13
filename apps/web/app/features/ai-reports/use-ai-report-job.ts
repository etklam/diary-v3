import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  aiCapabilitiesSchema,
  aiConsentSchema,
  aiReportCancelResponseSchema,
  aiReportDetailSchema,
  aiReportListResponseSchema,
  aiReportMutationResponseSchema,
  aiReportPreviewSchema,
  type AiCapabilities,
  type AiReportDetail,
  type AiReportGenerateRequest,
  type AiReportStatus,
  type AiReportSummary,
} from '@diary/contracts/ai-reports'
import { api } from '../../api-client'
import { apiFailure, type Failure } from '../../api-error'
import { aiFailureText, type AiCopy } from '../../ai-copy'
import type { ConfirmRequest } from '../../ui'
import type { Locale } from '../../locale-copy'
import { useSessionState } from '../../session'
import { jobSettled, periodStarts } from './period-math'
import type { AiConsent, AiReportPreview, AiReportSource, PeriodType, RetainedSubmission } from './types'

type AiReportGenerateBody = AiReportGenerateRequest

type AiReportJobOptions = {
  authenticated: boolean | null
  viewerTimezone: string | undefined
  locale: Locale
  t: (key: 'failed' | 'connection') => string
  confirm: (request: ConfirmRequest) => Promise<boolean>
  copy: AiCopy
}

/**
 * All data and mutation state for the AI reports surface: capabilities,
 * consent, the period preview, the history list, the selected report and its
 * polling, and the retained idempotency key of an ambiguous submission.
 */
export function useAiReportJob({ authenticated, viewerTimezone, locale, t, confirm, copy: c }: AiReportJobOptions) {
  const session = useSessionState()
  // Guards for async completions: the outlet remounts on session change, and
  // unmounted surfaces must never write back late responses.
  const mountedRef = useRef(true)
  const sessionRevRef = useRef(session.revision)
  sessionRevRef.current = session.revision
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      previewAbort.current?.abort()
    }
  }, [])
  const alive = (revision: number) => mountedRef.current && sessionRevRef.current === revision
  const [attempt, setAttempt] = useState(0)
  const [listAttempt, setListAttempt] = useState(0)
  const [pageFailure, setPageFailure] = useState<Failure | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [pending, setPending] = useState<'consent' | 'withdraw' | 'generate' | 'cancel' | 'delete' | null>(null)

  const [capabilities, setCapabilities] = useState<AiCapabilities | null>(null)
  const [denied, setDenied] = useState(false)
  const [consent, setConsent] = useState<AiConsent | null>(null)
  const [timezone, setTimezone] = useState<string | null>(null)

  const [periodType, setPeriodType] = useState<PeriodType>('weekly')
  const [startChoice, setStartChoice] = useState<string | null>(null)
  const [preview, setPreview] = useState<AiReportPreview | null>(null)
  const [previewPending, setPreviewPending] = useState(false)
  const [previewFailure, setPreviewFailure] = useState<Failure | null>(null)
  // A network failure leaves the exact submitted request ambiguous; the same
  // idempotency key and body are retained for a retry of that one logical
  // submission, never for a new explicit request.
  const [retained, setRetained] = useState<RetainedSubmission | null>(null)

  const [list, setList] = useState<{ items: AiReportSummary[]; nextCursor: string | null } | null>(null)
  const [listDenied, setListDenied] = useState(false)
  const [listFailure, setListFailure] = useState<Failure | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [detail, setDetail] = useState<AiReportDetail | null>(null)
  const [detailPending, setDetailPending] = useState(false)
  const [detailDenied, setDetailDenied] = useState(false)

  const translate = useRef(t)
  translate.current = t
  const previewAbort = useRef<AbortController | null>(null)
  const accessDeniedRef = useRef(false)
  const activeIdRef = useRef<string | null>(null)
  const capabilityRequestRef = useRef(0)
  // Deduplicates the capability refresh triggered when a polled job first settles.
  const settledRefreshRef = useRef<string | null>(null)
  const starts = useMemo(() => (timezone ? periodStarts(periodType, timezone) : []), [periodType, timezone])
  // Default target is the last finished period (index 1); index 0 is the partial current one.
  const effectiveStart = startChoice ?? starts[1] ?? starts[0] ?? null
  const detailStatus: AiReportStatus | null = detail && detail.id === selectedId ? detail.status : null
  const consentCurrent = !!(
    capabilities?.recipientRevision &&
    consent?.acceptedAt &&
    !consent.revokedAt &&
    consent.recipientRevision === capabilities.recipientRevision
  )
  // Any unrevoked acceptance stays withdrawable, even when the recipient revision has moved on.
  const consentAccepted = !!(consent?.acceptedAt && !consent.revokedAt)
  // Active-job state merges the selected detail (freshest, from polling) with its history summary,
  // so a stale running badge can never keep locking Generate after the job settles.
  const selectedSummary = list?.items.find(item => item.id === selectedId) ?? null
  const selectedStatus = detailStatus ?? selectedSummary?.status ?? null
  const activeJob = selectedStatus === 'queued' || selectedStatus === 'running'
  // Cancel targets the report actually in flight, even when a finished one is selected.
  const listedActiveId =
    activeJob && selectedId !== null ? selectedId : (list?.items.find(item => !jobSettled(item.status))?.id ?? null)
  if (listedActiveId) activeIdRef.current = listedActiveId
  else if (detail && jobSettled(detail.status) && detail.id === activeIdRef.current) activeIdRef.current = null
  const activeJobId = listedActiveId ?? activeIdRef.current

  const clearRevokedContent = useCallback(() => {
    accessDeniedRef.current = true
    previewAbort.current?.abort()
    setList(null)
    setDetail(null)
    setPreview(null)
    setRetained(null)
    setListDenied(true)
    setDetailDenied(true)
    setPreviewPending(false)
    setDetailPending(false)
  }, [])

  /** Refresh capability/quota without clearing preview or selection; never writes back across a session epoch. */
  const refreshCapabilities = useCallback(() => {
    const revision = sessionRevRef.current
    const request = ++capabilityRequestRef.current
    api
      .GET('/api/ai/capabilities')
      .then(result => {
        if (!mountedRef.current || sessionRevRef.current !== revision || capabilityRequestRef.current !== request)
          return
        const parsed = aiCapabilitiesSchema.safeParse(result.data)
        if (result.response.ok && parsed.success) {
          setCapabilities(parsed.data)
          if (parsed.data.reason === 'AI_ACCESS_DENIED') clearRevokedContent()
        }
      })
      .catch(() => undefined)
    api
      .GET('/api/ai/consent')
      .then(result => {
        if (!mountedRef.current || sessionRevRef.current !== revision || capabilityRequestRef.current !== request)
          return
        const parsed = aiConsentSchema.nullable().safeParse(result.data)
        if (result.response.ok && parsed.success) setConsent(parsed.data)
      })
      .catch(() => undefined)
  }, [clearRevokedContent])

  // Bootstrap: capabilities, consent and display timezone, re-read per session epoch.
  // Private endpoints are only queried once the outlet confirms an authenticated session;
  // querying earlier fires a spurious 401 that would flag the page as denied.
  useEffect(() => {
    if (authenticated !== true) return
    const controller = new AbortController()
    const capabilityRequest = ++capabilityRequestRef.current
    accessDeniedRef.current = false
    activeIdRef.current = null
    previewAbort.current?.abort()
    setCapabilities(null)
    setDenied(false)
    setConsent(null)
    setTimezone(null)
    setPageFailure(null)
    setNotice(null)
    setPreview(null)
    setPreviewPending(false)
    setPreviewFailure(null)
    setRetained(null)
    setSelectedId(null)
    setDetail(null)
    setDetailDenied(false)
    setStartChoice(null)
    setPeriodType('weekly')
    setList(null)
    setListDenied(false)
    api
      .GET('/api/ai/capabilities', { signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted || accessDeniedRef.current || capabilityRequest !== capabilityRequestRef.current)
          return
        const parsed = aiCapabilitiesSchema.safeParse(result.data)
        if (result.response.ok && parsed.success) setCapabilities(parsed.data)
        else if (result.response.status === 403) setDenied(true)
        else setPageFailure(apiFailure(result.error, translate.current('failed')))
      })
      .catch(() => {
        if (!controller.signal.aborted) setPageFailure({ message: translate.current('connection'), fields: [] })
      })
    api
      .GET('/api/ai/consent', { signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted || capabilityRequest !== capabilityRequestRef.current) return
        const parsed = aiConsentSchema.nullable().safeParse(result.data)
        if (result.response.ok && parsed.success) setConsent(parsed.data)
      })
      .catch(() => undefined)
    // The shell already resolved the viewer, including the account timezone.
    if (viewerTimezone) setTimezone(viewerTimezone)
    return () => controller.abort()
  }, [attempt, session.revision, authenticated, viewerTimezone])

  // History list; kept separate so generating never resets the whole page.
  useEffect(() => {
    if (authenticated !== true) return
    const controller = new AbortController()
    setList(null)
    setListFailure(null)
    setListDenied(false)
    api
      .GET('/api/ai/reports', { params: { query: { limit: 20 } }, signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted || accessDeniedRef.current) return
        const parsed = aiReportListResponseSchema.safeParse(result.data)
        if (result.response.ok && parsed.success)
          setList({ items: parsed.data.data, nextCursor: parsed.data.nextCursor })
        else if (result.response.status === 403) clearRevokedContent()
        else setListFailure(apiFailure(result.error, translate.current('failed')))
      })
      .catch(() => {
        if (!controller.signal.aborted) setListFailure({ message: translate.current('connection'), fields: [] })
      })
    return () => controller.abort()
  }, [listAttempt, session.revision, authenticated, clearRevokedContent])

  // A stored preview encodes the request locale; switching languages invalidates it
  // and any in-flight preview answer would install a stale scope.
  useEffect(() => {
    previewAbort.current?.abort()
    setPreview(null)
    setPreviewPending(false)
    setPreviewFailure(null)
    // Ambiguous submissions retain their original locale and body for exact replay.
    setNotice(null)
  }, [locale])

  // Selected report; polls only while the job is non-terminal, the tab is
  // visible and this session epoch is still current.
  useEffect(() => {
    if (!selectedId) {
      setDetail(null)
      setDetailDenied(false)
      return
    }
    if (listDenied || detailDenied) return
    const controller = new AbortController()
    setDetailPending(true)
    setDetailDenied(false)
    const load = () => {
      api
        .GET('/api/ai/reports/{id}', { params: { path: { id: selectedId } }, signal: controller.signal })
        .then(result => {
          if (controller.signal.aborted || accessDeniedRef.current) return
          setDetailPending(false)
          const parsed = aiReportDetailSchema.safeParse(result.data)
          if (result.response.ok && parsed.success) {
            setDetail(parsed.data)
            if (jobSettled(parsed.data.status)) {
              setNotice(null)
              // Fold the terminal outcome into the history summary so a stale running badge
              // (here or in derived active-job state) never keeps Generate locked.
              setList(current =>
                current &&
                current.items.some(item => item.id === parsed.data!.id && item.status !== parsed.data!.status)
                  ? {
                      ...current,
                      items: current.items.map(item => (item.id === parsed.data!.id ? parsed.data! : item)),
                    }
                  : current,
              )
              const stamp = `${parsed.data.id}:${parsed.data.status}`
              if (settledRefreshRef.current !== stamp) {
                settledRefreshRef.current = stamp
                refreshCapabilities()
              }
            }
          }
          // Revoked access: drop private content, stop polling indicators, keep only the safe id.
          else if (result.response.status === 403) clearRevokedContent()
          else {
            if (result.response.status === 404) {
              if (activeIdRef.current === selectedId) activeIdRef.current = null
              setList(current =>
                current ? { ...current, items: current.items.filter(item => item.id !== selectedId) } : current,
              )
            }
            setDetail(null)
            setPageFailure(apiFailure(result.error, translate.current('failed')))
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setDetailPending(false)
            setPageFailure({ message: translate.current('connection'), fields: [] })
          }
        })
    }
    load()
    let timer: number | undefined
    if (detailStatus === 'queued' || detailStatus === 'running') {
      timer = window.setInterval(() => {
        if (document.visibilityState === 'visible') load()
      }, 5000)
    }
    return () => {
      controller.abort()
      if (timer !== undefined) window.clearInterval(timer)
    }
  }, [selectedId, detailStatus, session.revision, refreshCapabilities, listDenied, detailDenied, clearRevokedContent])

  // Keep the outstanding job current even while the owner reads another revision.
  useEffect(() => {
    if (!activeJobId || activeJobId === selectedId || listDenied || detailDenied) return
    const controller = new AbortController()
    const load = async () => {
      try {
        const result = await api.GET('/api/ai/reports/{id}', {
          params: { path: { id: activeJobId } },
          signal: controller.signal,
        })
        if (controller.signal.aborted || accessDeniedRef.current) return
        if (result.response.status === 403) {
          clearRevokedContent()
          return
        }
        if (result.response.status === 404) {
          activeIdRef.current = null
          setList(current =>
            current ? { ...current, items: current.items.filter(item => item.id !== activeJobId) } : current,
          )
          refreshCapabilities()
          return
        }
        const parsed = aiReportDetailSchema.safeParse(result.data)
        if (!result.response.ok || !parsed.success) return
        setList(current =>
          current
            ? { ...current, items: current.items.map(item => (item.id === activeJobId ? parsed.data : item)) }
            : current,
        )
        if (jobSettled(parsed.data.status)) {
          activeIdRef.current = null
          refreshCapabilities()
        }
      } catch {
        /* The next visible poll can recover a transient read failure. */
      }
    }
    void load()
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load()
    }, 5000)
    return () => {
      controller.abort()
      window.clearInterval(timer)
    }
  }, [activeJobId, selectedId, listDenied, detailDenied, clearRevokedContent, refreshCapabilities])

  function choosePeriodType(next: PeriodType) {
    previewAbort.current?.abort()
    setPeriodType(next)
    setStartChoice(null)
    setPreview(null)
    setPreviewPending(false)
    setPreviewFailure(null)
  }

  function chooseStart(next: string) {
    previewAbort.current?.abort()
    setStartChoice(next)
    setPreview(null)
    setPreviewPending(false)
    setPreviewFailure(null)
  }

  async function runPreview() {
    if (!effectiveStart || retained) return
    const controller = new AbortController()
    previewAbort.current?.abort()
    previewAbort.current = controller
    setPreviewPending(true)
    setPreviewFailure(null)
    setNotice(null)
    // A fresh scope check supersedes any ambiguous generate attempt tied to the old one.
    const revision = sessionRevRef.current
    try {
      const result = await api.POST('/api/ai/reports/preview', {
        body: { periodType, periodStart: effectiveStart, locale },
        signal: controller.signal,
      })
      if (!alive(revision) || controller.signal.aborted) return
      const parsed = aiReportPreviewSchema.safeParse(result.data)
      if (!result.response.ok || !parsed.success) {
        setPreview(null)
        setPreviewFailure(apiFailure(result.error, t('failed')))
        return
      }
      setPreview(parsed.data)
      refreshCapabilities()
    } catch {
      if (!controller.signal.aborted && alive(revision)) {
        setPreview(null)
        setPreviewFailure({ message: t('connection'), fields: [] })
      }
    } finally {
      if (!controller.signal.aborted && alive(revision)) setPreviewPending(false)
    }
  }

  async function acceptConsent() {
    if (!capabilities?.recipientRevision || !capabilities.disclosureVersion) return
    setPending('consent')
    setPageFailure(null)
    const revision = sessionRevRef.current
    try {
      const result = await api.PUT('/api/ai/consent', {
        body: { recipientRevision: capabilities.recipientRevision, disclosureVersion: capabilities.disclosureVersion },
      })
      if (!alive(revision)) return
      const parsed = aiConsentSchema.safeParse(result.data)
      if (!result.response.ok || !parsed.success) setPageFailure(apiFailure(result.error, t('failed')))
      else {
        setConsent(parsed.data)
        refreshCapabilities()
      }
    } catch {
      if (alive(revision)) setPageFailure({ message: t('connection'), fields: [] })
    } finally {
      if (alive(revision)) setPending(null)
    }
  }

  async function withdrawConsent() {
    if (!(await confirm({ title: c.consentWithdrawConfirm, confirm: c.consentWithdraw, tone: 'danger' }))) return
    setPending('withdraw')
    setPageFailure(null)
    const revision = sessionRevRef.current
    try {
      const result = await api.DELETE('/api/ai/consent')
      if (!alive(revision)) return
      if (!result.response.ok) {
        setPageFailure(apiFailure(result.error, t('failed')))
        return
      }
      const parsed = aiConsentSchema.nullable().safeParse(result.data)
      setConsent(parsed.success ? parsed.data : null)
      setNotice(c.consentWithdrawn)
      setPreview(null)
      refreshCapabilities()
    } catch {
      if (alive(revision)) setPageFailure({ message: t('connection'), fields: [] })
    } finally {
      if (alive(revision)) setPending(null)
    }
  }

  async function generate() {
    if (retained && retained.id !== null) return
    // An ambiguous attempt (network loss, 5xx, unreadable success) is replayed verbatim:
    // same body, same idempotency key — the server deduplicates it without charging quota again.
    const retry = retained?.id === null ? retained : null
    if (!retry && !preview) return
    // The contract is authoritative: the submitted period and locale come from the confirmed
    // preview, never from form controls the user may have changed since.
    const body: AiReportGenerateBody = retry?.body ?? {
      periodType: preview!.period.periodType,
      periodStart: preview!.period.periodStart,
      locale: preview!.locale,
      confirmedRecipientRevision: preview!.recipientRevision,
      previewFingerprint: preview!.previewFingerprint,
    }
    const fingerprint = retry?.fingerprint ?? JSON.stringify(body)
    const key = retry?.key ?? crypto.randomUUID()
    setPending('generate')
    setPageFailure(null)
    setNotice(null)
    const revision = sessionRevRef.current
    try {
      const result = await api.POST('/api/ai/reports', { params: { header: { 'Idempotency-Key': key } }, body })
      if (!alive(revision)) return
      const parsed = aiReportMutationResponseSchema.safeParse(result.data)
      if (!result.response.ok) {
        // A 5xx leaves the outcome unknown: keep body+key so a retry replays the same job.
        if (result.response.status >= 500) setRetained({ id: null, body, key, fingerprint })
        else setRetained(null)
        setPageFailure(apiFailure(result.error, t('failed')))
        return
      }
      if (!parsed.success) {
        setRetained({ id: null, body, key, fingerprint })
        setPageFailure(apiFailure(result.error, t('failed')))
        return
      }
      setRetained(null)
      setNotice(parsed.data.reused ? c.generateReused : c.generateQueued)
      if (!jobSettled(parsed.data.data.status)) activeIdRef.current = parsed.data.data.id
      setSelectedId(parsed.data.data.id)
      setListAttempt(value => value + 1)
      refreshCapabilities()
    } catch {
      if (alive(revision)) {
        setRetained({ id: null, body, key, fingerprint })
        setPageFailure({ message: t('connection'), fields: [] })
      }
    } finally {
      if (alive(revision)) setPending(null)
    }
  }

  /** Regeneration re-previews the selected report's own period and locale; never the top form controls. */
  async function regenerateSelected() {
    if (retained?.id === null) return
    const report = detail
    const prior = retained?.id ? retained : null
    const reportId = prior?.id ?? report?.id
    if (!reportId || (!prior && !report)) return
    if (!prior && !(await confirm({ title: c.regenerateConfirm, confirm: c.regenerate }))) return
    setPending('generate')
    setPageFailure(null)
    setNotice(null)
    const revision = sessionRevRef.current
    let body: AiReportGenerateBody | undefined
    let fingerprint: string | undefined
    let key: string | undefined
    try {
      if (prior) {
        ;({ body, key, fingerprint } = prior)
      } else {
        const scope = {
          periodType: report!.period.periodType,
          periodStart: report!.period.periodStart,
          locale: report!.locale,
        }
        const previewResult = await api.POST('/api/ai/reports/preview', { body: scope })
        if (!alive(revision)) return
        const previewParsed = aiReportPreviewSchema.safeParse(previewResult.data)
        if (!previewResult.response.ok || !previewParsed.success) {
          setPageFailure(apiFailure(previewResult.error, t('failed')))
          return
        }
        body = {
          ...scope,
          confirmedRecipientRevision: previewParsed.data.recipientRevision,
          previewFingerprint: previewParsed.data.previewFingerprint,
        }
        fingerprint = JSON.stringify(body)
        key = crypto.randomUUID()
      }
      if (body === undefined || key === undefined || fingerprint === undefined) return
      const result = await api.POST('/api/ai/reports/{id}/regenerate', {
        params: { path: { id: reportId }, header: { 'Idempotency-Key': key } },
        body,
      })
      if (!alive(revision)) return
      const parsed = aiReportMutationResponseSchema.safeParse(result.data)
      if (!result.response.ok) {
        if (result.response.status >= 500) setRetained({ id: reportId, body, key, fingerprint })
        else setRetained(null)
        setPageFailure(apiFailure(result.error, t('failed')))
        return
      }
      if (!parsed.success) {
        setRetained({ id: reportId, body, key, fingerprint })
        setPageFailure(apiFailure(result.error, t('failed')))
        return
      }
      setRetained(null)
      if (!jobSettled(parsed.data.data.status)) activeIdRef.current = parsed.data.data.id
      setNotice(parsed.data.reused ? c.generateReused : c.generateQueued)
      setSelectedId(parsed.data.data.id)
      setListAttempt(value => value + 1)
      refreshCapabilities()
    } catch {
      if (alive(revision) && body && key && fingerprint) {
        setRetained({ id: reportId, body, key, fingerprint })
        setPageFailure({ message: t('connection'), fields: [] })
      }
    } finally {
      if (alive(revision)) setPending(null)
    }
  }

  async function cancelJob() {
    // Always targets the report actually in flight, not whichever one is selected.
    const id = activeJobId
    if (!id) return
    if (!(await confirm({ title: c.cancelConfirm, confirm: c.cancelJob, tone: 'danger' }))) return
    setPending('cancel')
    setPageFailure(null)
    const revision = sessionRevRef.current
    try {
      const result = await api.POST('/api/ai/reports/{id}/cancel', { params: { path: { id } } })
      if (!alive(revision)) return
      const parsed = aiReportCancelResponseSchema.safeParse(result.data)
      if (!result.response.ok || !parsed.success) {
        setPageFailure(apiFailure(result.error, t('failed')))
        return
      }
      setNotice(c.cancelDone)
      if (jobSettled(parsed.data.status)) activeIdRef.current = null
      setDetail(current => (current && current.id === id ? { ...current, status: parsed.data.status } : current))
      setList(current =>
        current
          ? {
              ...current,
              items: current.items.map(item => (item.id === id ? { ...item, status: parsed.data.status } : item)),
            }
          : current,
      )
      if (jobSettled(parsed.data.status)) refreshCapabilities()
    } catch {
      if (alive(revision)) setPageFailure({ message: t('connection'), fields: [] })
    } finally {
      if (alive(revision)) setPending(null)
    }
  }

  async function deleteReport() {
    const id = selectedId
    if (!id) return
    if (!(await confirm({ title: c.deleteConfirm, confirm: c.deleteReport, tone: 'danger' }))) return
    setPending('delete')
    setPageFailure(null)
    const revision = sessionRevRef.current
    try {
      const result = await api.DELETE('/api/ai/reports/{id}', { params: { path: { id } } })
      if (!alive(revision)) return
      if (!result.response.ok) {
        setPageFailure(apiFailure(result.error, t('failed')))
        return
      }
      setNotice(c.deleteDone)
      if (activeIdRef.current === id) activeIdRef.current = null
      setSelectedId(null)
      setDetail(null)
      setList(current => (current ? { ...current, items: current.items.filter(item => item.id !== id) } : current))
      if (!accessDeniedRef.current) setListAttempt(value => value + 1)
      refreshCapabilities()
    } catch {
      if (alive(revision)) setPageFailure({ message: t('connection'), fields: [] })
    } finally {
      if (alive(revision)) setPending(null)
    }
  }

  async function loadMoreHistory() {
    if (!list?.nextCursor) return
    const revision = sessionRevRef.current
    try {
      const result = await api.GET('/api/ai/reports', { params: { query: { limit: 20, cursor: list.nextCursor } } })
      if (!alive(revision) || accessDeniedRef.current) return
      if (result.response.status === 403) {
        clearRevokedContent()
        return
      }
      const parsed = aiReportListResponseSchema.safeParse(result.data)
      if (!result.response.ok || !parsed.success) {
        setListFailure(apiFailure(result.error, t('failed')))
        return
      }
      setList(current =>
        current
          ? {
              items: [
                ...current.items,
                ...parsed.data.data.filter(item => !current.items.some(known => known.id === item.id)),
              ],
              nextCursor: parsed.data.nextCursor,
            }
          : current,
      )
    } catch {
      if (alive(revision)) setListFailure({ message: t('connection'), fields: [] })
    }
  }

  const selectReport = useCallback((id: string) => {
    setSelectedId(id)
    setNotice(null)
    setPageFailure(null)
    setDetailDenied(false)
  }, [])

  // No grant is one state however it is learned: capabilities answers 200 with
  // AI_ACCESS_DENIED for an account that never had one, while a revocation
  // mid-session arrives as a 403 on the list or the detail. All of them mean the
  // same thing to the reader, so they render one region and no generate path.
  const accessDenied = denied || listDenied || detailDenied || capabilities?.reason === 'AI_ACCESS_DENIED'
  // `reason` is a stable error code from the server; map it to localized text.
  const gateLine =
    !accessDenied && capabilities && !capabilities.canGenerate
      ? (aiFailureText(capabilities.reason ?? undefined, locale) ?? c.gateLocked)
      : null
  // A granted account with no reports is not the same state as a denied one: it
  // gets the first-run region, and the history column that has nothing to list
  // does not render at all.
  const firstRun = !accessDenied && list !== null && list.items.length === 0 && !listFailure
  const showReport = detail !== null && detail.id === selectedId

  return {
    pageFailure,
    notice,
    pending,
    capabilities,
    consent,
    timezone,
    periodType,
    startChoice,
    preview,
    previewPending,
    previewFailure,
    retained,
    list,
    listFailure,
    listDenied,
    selectedId,
    detail,
    detailPending,
    detailDenied,
    starts,
    effectiveStart,
    consentCurrent,
    consentAccepted,
    selectedStatus,
    activeJob,
    activeJobId,
    accessDenied,
    gateLine,
    firstRun,
    showReport,
    retryPage: () => setAttempt(value => value + 1),
    choosePeriodType,
    chooseStart,
    runPreview,
    acceptConsent,
    withdrawConsent,
    generate,
    regenerateSelected,
    cancelJob,
    deleteReport,
    loadMoreHistory,
    selectReport,
  }
}

export type AiReportJob = ReturnType<typeof useAiReportJob>
export type { AiReportSource }
