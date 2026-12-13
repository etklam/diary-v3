import type { AiCapabilities } from '@diary/contracts/ai-reports'
import type { AiCopy } from '../../ai-copy'
import type { AiConsent } from './types'

type ConsentPanelProps = {
  copy: AiCopy
  capabilities: AiCapabilities
  consent: AiConsent | null
  consentCurrent: boolean
  consentAccepted: boolean
  pending: string | null
  dateFmt: Intl.DateTimeFormat
  onAccept: () => void
  onWithdraw: () => void
}

/** Recipient disclosure and the accept/withdraw controls for AI report generation. */
export function ConsentPanel({
  copy: c,
  capabilities,
  consent,
  consentCurrent,
  consentAccepted,
  pending,
  dateFmt,
  onAccept,
  onWithdraw,
}: ConsentPanelProps) {
  if (capabilities.recipientRevision === null) return null
  return (
    <section className="ai-consent" aria-labelledby="ai-consent-title">
      <h3 id="ai-consent-title">{c.consentTitle}</h3>
      <p>
        <strong>{c.consentRecipient}:</strong> {capabilities.recipientName ?? '—'}
      </p>
      {capabilities.disclosureText && <p className="ai-disclosure">{capabilities.disclosureText}</p>}
      {!consentCurrent && (
        <button
          type="button"
          className="secondary"
          data-testid="ai-consent-accept"
          disabled={pending !== null}
          onClick={onAccept}
        >
          {c.consentAccept}
        </button>
      )}
      {consentAccepted && (
        <p className="muted">
          {consentCurrent && (
            <>
              {c.consentCurrent.replace(
                '{date}',
                consent?.acceptedAt ? dateFmt.format(new Date(consent.acceptedAt)) : '—',
              )}{' '}
            </>
          )}
          <button type="button" className="button-compact secondary" disabled={pending !== null} onClick={onWithdraw}>
            {c.consentWithdraw}
          </button>
        </p>
      )}
    </section>
  )
}
