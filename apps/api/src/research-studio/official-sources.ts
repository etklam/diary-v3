import { createHash } from 'node:crypto'
import type { ResearchSourceRecord } from '@diary/contracts'
import {
  assertSourceOperation,
  sourcePermissionIsVerifiedAllowed,
  sourcePolicyToRecord,
  sourceUseFromPolicy,
  type ResearchSourcePolicy,
} from './source-policy.js'
import { SourceFetchError, type SourceFetcher } from './source-fetcher.js'
import {
  ResearchSourceError,
  eventWindow,
  optionalSourceDate,
  optionalText,
  publicationAvailability,
} from './source-helpers.js'

export type OfficialResearchSourceRole = 'issuer_ir' | 'event_calendar' | 'fund_holdings' | 'official_release'

export type OfficialResearchMetadata = {
  title?: string | null
  publishedAt?: string | null
  eventAt?: string | null
  holdingsAsOf?: string | null
  facts?: Readonly<Record<string, string | number | boolean | null>>
}

/** A source-specific extractor is explicit and bounded; no generic page parser is assumed. */
export type OfficialResearchSourceInput = {
  sourceId: string
  role: OfficialResearchSourceRole
  publisher: string
  url: string
  /** Owner email included in the User-Agent; required for BLS-hosted automated retrieval. */
  contact?: string
  policy: ResearchSourcePolicy
  extractMetadata: (document: string, input: { symbol: string; asOf: Date }) => OfficialResearchMetadata
  maxBytes?: number
  timeoutMs?: number
}

export const maxOfficialSourceContactLength = 254
export const officialSourceContactPattern =
  /^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?)+$/iu

export function officialSourceContact(value: string | undefined): string | null {
  if (value === undefined) return null
  const hasControlCharacter = [...value].some(character => {
    const code = character.codePointAt(0) ?? 0
    return code < 32 || (code >= 127 && code <= 159)
  })
  if (value.length > maxOfficialSourceContactLength || hasControlCharacter) {
    throw new ResearchSourceError(
      'SOURCE_CONTACT_INVALID',
      'Official source contact must be a single email address no longer than 254 characters.',
    )
  }
  const contact = value.trim()
  if (!contact) return null
  if (!officialSourceContactPattern.test(contact)) {
    throw new ResearchSourceError(
      'SOURCE_CONTACT_INVALID',
      'Official source contact must be a valid email address without header control characters.',
    )
  }
  return contact
}

export function isBlsHost(hostname: string): boolean {
  return hostname === 'bls.gov' || hostname.endsWith('.bls.gov')
}

export function normalizeOfficialMetadata(value: OfficialResearchMetadata): OfficialResearchMetadata {
  const facts: Record<string, string | number | boolean | null> = {}
  for (const [key, raw] of Object.entries(value.facts ?? {}).slice(0, 25)) {
    if (!/^[A-Za-z][A-Za-z0-9_.-]{0,79}$/u.test(key)) continue
    if (typeof raw === 'string') facts[key] = raw.slice(0, 1_000)
    else if (typeof raw === 'number' && Number.isFinite(raw)) facts[key] = raw
    else if (typeof raw === 'boolean' || raw === null) facts[key] = raw
  }
  return {
    title: optionalText(value.title, 500),
    publishedAt: optionalSourceDate(value.publishedAt),
    eventAt: optionalSourceDate(value.eventAt),
    holdingsAsOf: optionalSourceDate(value.holdingsAsOf),
    facts,
  }
}

export const officialSourceRoles: readonly OfficialResearchSourceRole[] = [
  'issuer_ir',
  'event_calendar',
  'fund_holdings',
  'official_release',
]

export function withUnconfiguredOfficialSourceRoles(
  evidence: readonly Record<string, unknown>[],
): Record<string, unknown>[] {
  const configuredRoles = new Set(
    evidence
      .map(item => item.role)
      .filter((role): role is OfficialResearchSourceRole =>
        officialSourceRoles.includes(role as OfficialResearchSourceRole),
      ),
  )
  return [
    ...evidence,
    ...officialSourceRoles
      .filter(role => !configuredRoles.has(role))
      .map(role => ({
        sourceId: null,
        role,
        status: 'N_A',
        title: null,
        publicationAt: null,
        eventAt: null,
        holdingsAsOf: null,
        metadata: null,
        reviewRequired: true,
        note: 'No approved direct-source URL and role-specific extractor are configured; this evidence remains unavailable.',
      })),
  ]
}

export async function collectOfficialResearchSources(input: {
  symbol: string
  asOf: Date
  sources: readonly OfficialResearchSourceInput[]
  fetcher: SourceFetcher
}): Promise<{ evidence: Record<string, unknown>[]; sources: ResearchSourceRecord[]; warnings: string[] }> {
  const evidence: Record<string, unknown>[] = []
  const sources: ResearchSourceRecord[] = []
  const warnings: string[] = []
  for (const configured of input.sources.slice(0, 10)) {
    if (configured.policy.sourceId !== configured.sourceId)
      throw new ResearchSourceError(
        'SOURCE_POLICY_ID_MISMATCH',
        'An official source policy must match its configured source ID.',
      )
    const url = new URL(configured.url)
    if (url.protocol !== 'https:')
      throw new ResearchSourceError('SOURCE_UNSAFE_ENDPOINT', 'Configured official research sources must use HTTPS.')
    const contact = officialSourceContact(configured.contact)
    if (isBlsHost(url.hostname) && !contact) {
      const note =
        'BLS-hosted automated retrieval was skipped; configure the source owner contact email before enabling this request.'
      sources.push(
        sourcePolicyToRecord(configured.policy, {
          requestedUrl: configured.url,
          resolvedUrl: null,
          publisher: configured.publisher,
          evidenceLocator: 'not_attempted:bls_owner_contact',
        }),
      )
      evidence.push({
        sourceId: configured.sourceId,
        role: configured.role,
        status: 'BLOCKED_BY_POLICY',
        requestedUrl: configured.url,
        title: null,
        publicationAt: null,
        eventAt: null,
        holdingsAsOf: null,
        metadata: null,
        reviewRequired: true,
        note,
      })
      warnings.push(`${configured.sourceId}: ${note}`)
      continue
    }
    try {
      assertSourceOperation(configured.policy, 'automated_fetch')
      assertSourceOperation(configured.policy, 'evidence_storage')
    } catch {
      const record = sourcePolicyToRecord(configured.policy, {
        requestedUrl: configured.url,
        resolvedUrl: null,
        title: null,
        retrievedAt: null,
        dataAsOf: null,
        evidenceLocator: 'not_attempted:source_policy',
      })
      sources.push(record)
      evidence.push({
        sourceId: configured.sourceId,
        role: configured.role,
        status: 'BLOCKED_BY_POLICY',
        title: null,
        publicationAt: null,
        eventAt: null,
        holdingsAsOf: null,
        metadata: null,
        reviewRequired: true,
      })
      warnings.push(
        `${configured.sourceId} was not fetched because an operation-specific source permission is unresolved or restricted.`,
      )
      continue
    }
    try {
      const { text, response } = await input.fetcher.text({
        url: configured.url,
        allowedBaseUrls: [url.origin],
        timeoutMs: configured.timeoutMs ?? 10_000,
        maxBytes: configured.maxBytes ?? 1_000_000,
        headers: {
          Accept: 'text/html, text/plain;q=0.9, application/json;q=0.8',
          'User-Agent': contact ? `ResearchStudio/1.0 (+mailto:${contact})` : 'ResearchStudio/1.0',
        },
      })
      const contentType = response.headers['content-type'] ?? response.headers['Content-Type'] ?? ''
      if (contentType && !/^(?:text\/|application\/(?:json|xml))/iu.test(contentType))
        throw new ResearchSourceError(
          'SOURCE_INVALID_RESPONSE',
          'The official source returned an unsupported content type.',
        )
      const metadata = normalizeOfficialMetadata(
        configured.extractMetadata(text, { symbol: input.symbol, asOf: input.asOf }),
      )
      const hash = createHash('sha256').update(text).digest('hex')
      const publicationStatus = publicationAvailability(metadata.publishedAt ?? null, input.asOf)
      const publicationAvailable = publicationStatus === 'AVAILABLE_AS_OF'
      const inferenceAllowed = sourcePermissionIsVerifiedAllowed(sourceUseFromPolicy(configured.policy).llmInference)
      const metadataAllowedForModel = publicationAvailable && inferenceAllowed
      const event = metadataAllowedForModel
        ? eventWindow(metadata.eventAt ?? null, input.asOf)
        : { timing: 'EVENT_TIME_UNKNOWN' as const, inside28dWindow: null }
      const withheldReason =
        publicationStatus === 'AFTER_AS_OF'
          ? 'The source publication is after the requested as-of; its title and facts are excluded from the historical model evidence.'
          : publicationStatus === 'UNKNOWN'
            ? 'Publication time is missing or not precise enough to establish availability at the requested as-of; source facts are excluded.'
            : !metadataAllowedForModel
              ? 'Source metadata is withheld because llm_inference permission is not verified as allowed.'
              : event.timing === 'EVENT_TIME_UNKNOWN'
                ? 'The event date is date-only or timezone-unknown, so no exact 28-day window claim is available.'
                : 'Publication time, event time, and holdings-as-of are separate fields; extraction is not human-verified.'
      const sourceRecord = sourcePolicyToRecord(configured.policy, {
        requestedUrl: configured.url,
        resolvedUrl: configured.url,
        publisher: configured.publisher,
        title: metadataAllowedForModel ? metadata.title : null,
        retrievedAt: response.retrievedAt,
        dataAsOf: metadataAllowedForModel ? (metadata.publishedAt ?? null) : null,
        readRange: `${configured.role}; bounded document retrieval`,
        evidenceLocator: `sha256:${hash}`,
        contentHash: hash,
      })
      sources.push(sourceRecord)
      evidence.push({
        sourceId: configured.sourceId,
        role: configured.role,
        status:
          publicationStatus === 'AFTER_AS_OF'
            ? 'FUTURE_PUBLICATION'
            : publicationStatus === 'UNKNOWN'
              ? 'PUBLICATION_TIME_UNKNOWN'
              : inferenceAllowed
                ? 'REVIEW_REQUIRED'
                : 'WITHHELD_BY_POLICY',
        requestedUrl: configured.url,
        resolvedUrl: configured.url,
        publisher: configured.publisher,
        title: metadataAllowedForModel ? metadata.title : null,
        retrievedAt: response.retrievedAt,
        contentHash: hash,
        publicationAt: metadataAllowedForModel ? metadata.publishedAt : null,
        eventAt: metadataAllowedForModel ? metadata.eventAt : null,
        holdingsAsOf: metadataAllowedForModel ? metadata.holdingsAsOf : null,
        eventTiming: event.timing,
        inside28dWindow: event.inside28dWindow,
        publicationAvailability: publicationStatus,
        metadata: metadataAllowedForModel ? metadata.facts : null,
        reviewRequired: true,
        note: withheldReason,
      })
      if (!publicationAvailable)
        warnings.push(
          `${configured.sourceId} source content was excluded because publication availability at the requested as-of is ${publicationStatus.toLowerCase()}.`,
        )
      else if (!metadataAllowedForModel)
        warnings.push(
          `${configured.sourceId} metadata was withheld from model evidence because llm_inference permission is not allowed.`,
        )
    } catch (error) {
      const code =
        error instanceof SourceFetchError || error instanceof ResearchSourceError
          ? error.code
          : 'SOURCE_EXTRACTION_FAILED'
      const record = sourcePolicyToRecord(configured.policy, {
        requestedUrl: configured.url,
        resolvedUrl: null,
        publisher: configured.publisher,
        title: null,
        retrievedAt: null,
        dataAsOf: null,
        evidenceLocator: `failed:${code}`,
      })
      sources.push(record)
      evidence.push({
        sourceId: configured.sourceId,
        role: configured.role,
        status: 'FAILED',
        requestedUrl: configured.url,
        title: null,
        publicationAt: null,
        eventAt: null,
        holdingsAsOf: null,
        metadata: null,
        reviewRequired: true,
        failureCode: code,
      })
      warnings.push(`${configured.sourceId} direct retrieval or extraction failed (${code}).`)
    }
  }
  if (input.sources.length > 10)
    warnings.push('Official source input limit is 10 per evidence preparation; excess entries were not attempted.')
  return { evidence, sources, warnings }
}
