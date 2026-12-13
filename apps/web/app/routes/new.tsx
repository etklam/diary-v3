import { calendarDateInTimezone } from '@diary/domain'
import { signInPath } from '../session'
import { useOptionalViewer } from '../shell-context'
import { useEffect, useState } from 'react'
import { diaryCopy } from '../diary-copy'
import { Link, useLocation } from 'react-router'
import { api, ErrorMessage, useUi } from '../ui'
import { DiaryEditor } from '../diary-editor'
import { buildCapturePath, parseCaptureContext } from '../capture-context'
export default function NewDiary({ quick = false }: { quick?: boolean } = {}) {
  const { t, locale } = useUi()
  const location = useLocation()
  const capture = parseCaptureContext(location.search)
  const [auth, setAuth] = useState<'loading' | 'ready' | 'unauthorized' | 'error'>('loading')
  const [date, setDate] = useState('')
  const [accountId, setAccountId] = useState('')
  const viewerContext = useOptionalViewer()
  const contextViewer = viewerContext?.viewer ?? null
  async function check() {
    setAuth('loading')
    if (viewerContext) {
      if (viewerContext.authenticated === false) {
        setAuth('unauthorized')
        return
      }
      if (contextViewer) {
        setAuth('ready')
        setDate(calendarDateInTimezone(new Date(), contextViewer.timezone))
        setAccountId(contextViewer.id)
      } else setAuth(viewerContext.viewerError ? 'error' : 'loading')
      return
    }
    try {
      const result = await api.GET('/api/auth/me')
      setAuth(result.response.ok ? 'ready' : result.response.status === 401 ? 'unauthorized' : 'error')
      if (result.data) {
        setDate(calendarDateInTimezone(new Date(), result.data.data.timezone))
        setAccountId(result.data.data.id)
      }
    } catch {
      setAuth('error')
    }
  }
  useEffect(() => {
    void check()
  }, [viewerContext, contextViewer?.id, contextViewer?.timezone])
  return (
    <section className={quick ? 'editor' : 'editor authoring-two-column'}>
      {location.state?.deleted && <p role="status">{diaryCopy[locale].deleted}</p>}
      <header>
        {quick ? <h2 id="quick-title">{t('quick')}</h2> : <h1>{t('newTitle')}</h1>}
        <p className="lede">{t('newHint')}</p>
      </header>
      {auth === 'loading' ? (
        <p role="status">{t('loading')}</p>
      ) : auth === 'unauthorized' ? (
        <div>
          <p>{t('loginRequired')}</p>
          <Link
            className="button"
            to={signInPath(
              buildCapturePath('new', capture.context, capture.date, capture.share, {
                open: capture.open,
                tradeType: capture.tradeType,
                tradePrice: capture.tradePrice,
              }),
            )}
          >
            {t('login')}
          </Link>
        </div>
      ) : auth === 'error' ? (
        <div>
          <ErrorMessage message={t('connection')} />
          <button onClick={() => void check()}>{t('retry')}</button>
        </div>
      ) : (
        <DiaryEditor
          quick={quick}
          accountId={accountId || undefined}
          captureContext={capture.context}
          captureIssue={capture.issue}
          initialOpenTransactions={capture.open === 'transactions'}
          initialTradePrefill={
            capture.open === 'transactions' && (capture.context?.symbol || capture.tradeType || capture.tradePrice)
              ? {
                  symbol: capture.context?.symbol ?? '',
                  type: capture.tradeType ?? 'BUY',
                  price: capture.tradePrice ?? '',
                }
              : undefined
          }
          initial={{
            date: capture.date ?? date,
            title: '',
            content: '',
            tags: [],
            thesis: null,
            risk: null,
            execution: null,
            stockSymbols: capture.context ? [capture.context.symbol] : [],
          }}
        />
      )}
    </section>
  )
}
