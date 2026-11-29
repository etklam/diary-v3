import { useEffect, useId, useState } from 'react'
import { holdingsResponseSchema, recentStrategiesResponseSchema, type Holding } from '@diary/contracts/ledger'
import { changeInstantLocalValue, localTradeChoices, localTradeValue } from './trade-time'
import { api, Disclosure, DisclosureSummary, useUi } from './ui'
import { ledgerCopy, ledgerEmotions } from './ledger-copy'
import { useAccountSymbols } from './company-context-input'
import { formatAmount, formatQuantity } from './market-display'
import { getSessionRevision, useSessionState } from './session'
import './ledger.css'
export type BuyDraft = {
  key: string
  id?: string
  type: 'BUY' | 'SELL'
  symbol: string
  quantity: string
  price: string
  tradeDate: string
  notes: string
  strategy: string
  emotion: string
  instant: string
}

function useAccountStrategies(requested: boolean) {
  const session = useSessionState()
  const [loaded, setLoaded] = useState<{ revision: number; strategies: string[] } | null>(null)
  useEffect(() => {
    if (!requested || session.authenticated !== true) return
    const controller = new AbortController()
    const revision = session.revision
    api
      .GET('/api/stocks/strategies', { signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted || revision !== getSessionRevision() || !result.response.ok) return
        const parsed = recentStrategiesResponseSchema.safeParse(result.data)
        if (parsed.success) setLoaded({ revision, strategies: parsed.data.strategies })
      })
      .catch(() => {})
    return () => controller.abort()
  }, [requested, session.authenticated, session.revision])
  return session.authenticated === true && loaded?.revision === session.revision ? loaded.strategies : []
}

function useAccountHoldings(requested: boolean) {
  const session = useSessionState()
  const [loaded, setLoaded] = useState<{ revision: number; holdings: Holding[] } | null>(null)
  useEffect(() => {
    if (!requested || session.authenticated !== true) return
    const controller = new AbortController()
    const revision = session.revision
    api
      .GET('/api/stocks/holdings', { signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted || revision !== getSessionRevision() || !result.response.ok) return
        const parsed = holdingsResponseSchema.safeParse(result.data)
        if (parsed.success) setLoaded({ revision, holdings: parsed.data })
      })
      .catch(() => {})
    return () => controller.abort()
  }, [requested, session.authenticated, session.revision])
  return session.authenticated === true && loaded?.revision === session.revision ? loaded.holdings : []
}

function positiveDecimal(value: string): number | null {
  const trimmed = value.trim()
  if (!/^\d+(?:\.\d+)?$/.test(trimmed)) return null
  const num = Number(trimmed)
  return Number.isFinite(num) && num > 0 ? num : null
}

export function BuyTransactionFields({
  value,
  onChange,
  pending,
  inSection = false,
}: {
  value: BuyDraft[]
  onChange: (value: BuyDraft[]) => void
  pending: boolean
  inSection?: boolean
}) {
  const { locale } = useUi()
  const l = ledgerCopy[locale]
  const id = useId()
  const [symbolsRequested, setSymbolsRequested] = useState(false)
  const [strategiesRequested, setStrategiesRequested] = useState(false)
  const hasSell = value.some(row => row.type === 'SELL')
  const symbols = useAccountSymbols(symbolsRequested)
  const strategies = useAccountStrategies(strategiesRequested)
  const holdings = useAccountHoldings(symbolsRequested || hasSell)
  const holdingsBySymbol = new Map(holdings.map(row => [row.symbol.toUpperCase(), row]))

  function update(index: number, field: Exclude<keyof BuyDraft, 'key' | 'id' | 'type'>, text: string) {
    onChange(
      value.map((row, i) => {
        if (i !== index) return row
        if (field === 'tradeDate') {
          const edit = changeInstantLocalValue({ value: row.tradeDate, instant: row.instant }, text)
          return { ...row, tradeDate: edit.value, instant: edit.instant }
        }
        return { ...row, [field]: text }
      }),
    )
  }
  return (
    <fieldset className="buy-fields" disabled={pending}>
      <legend className={inSection ? 'sr-only' : undefined}>{l.title}</legend>
      <p className="muted">{l.hint}</p>
      {!inSection && <p className="muted">{Intl.DateTimeFormat().resolvedOptions().timeZone}</p>}
      <datalist id={`${id}-symbols`}>
        {symbols.map(sym => (
          <option key={sym} value={sym} />
        ))}
      </datalist>
      <datalist id={`${id}-strategies`}>
        {strategies.map(strat => (
          <option key={strat} value={strat} />
        ))}
      </datalist>
      {value.map((row, index) => {
        const qtyNum = positiveDecimal(row.quantity)
        const priceNum = positiveDecimal(row.price)
        const total = qtyNum !== null && priceNum !== null ? qtyNum * priceNum : null
        const holding = row.symbol.trim() ? holdingsBySymbol.get(row.symbol.trim().toUpperCase()) : undefined
        const heldNum = holding ? positiveDecimal(holding.quantity) : null
        const overselling = row.type === 'SELL' && qtyNum !== null && heldNum !== null && qtyNum > heldNum
        return (
          <section className="buy-row" key={row.key} aria-label={`${row.type === 'BUY' ? l.buy : l.sell} ${index + 1}`}>
            <div className="buy-heading">
              <h3>
                {row.type === 'BUY' ? l.buy : l.sell} {index + 1}
              </h3>
              <button
                type="button"
                className="secondary"
                onClick={() => onChange(value.filter(item => item.key !== row.key))}
              >
                {l.remove} {index + 1}
              </button>
            </div>
            <label>
              {l.type}
              <select
                value={row.type}
                onChange={event =>
                  onChange(
                    value.map((item, i) =>
                      i === index ? { ...item, type: event.target.value === 'SELL' ? 'SELL' : 'BUY' } : item,
                    ),
                  )
                }
              >
                <option value="BUY">{l.buy}</option>
                <option value="SELL">{l.sell}</option>
              </select>
            </label>
            <div className="buy-grid">
              {(['symbol', 'quantity', 'price', 'tradeDate'] as const).map(field => (
                <label key={field}>
                  {l[field]}
                  <input
                    value={row[field]}
                    onFocus={field === 'symbol' ? () => setSymbolsRequested(true) : undefined}
                    onChange={e => update(index, field, e.target.value)}
                    required
                    list={field === 'symbol' ? `${id}-symbols` : undefined}
                    type={field === 'tradeDate' ? 'datetime-local' : 'text'}
                    inputMode={field === 'quantity' || field === 'price' ? 'decimal' : undefined}
                    maxLength={field === 'symbol' ? 20 : undefined}
                  />
                </label>
              ))}
            </div>
            {(total !== null || (row.type === 'SELL' && holding)) && (
              <div className="buy-row-summary">
                {total !== null && (
                  <span className="buy-row-total">
                    {l.tradeTotal}: {formatAmount(locale, total)}
                  </span>
                )}
                {row.type === 'SELL' && holding && (
                  <>
                    <span>
                      {l.heldStatus
                        .replace('{qty}', formatQuantity(locale, holding.quantity))
                        .replace('{avg}', formatAmount(locale, holding.avgCost))}
                    </span>
                    <button
                      type="button"
                      className="quiet-button button-compact"
                      onClick={() => update(index, 'quantity', holding.quantity)}
                    >
                      {l.sellAll}
                    </button>
                  </>
                )}
              </div>
            )}
            {overselling && holding && (
              <p className="buy-row-warning" role="status">
                {l.oversellWarning.replace('{qty}', formatQuantity(locale, holding.quantity))}
              </p>
            )}
            {localTradeChoices(row.tradeDate, row.instant).length > 1 && (
              <label>
                UTC
                <select required value={row.instant} onChange={e => update(index, 'instant', e.target.value)}>
                  <option value="">—</option>
                  {localTradeChoices(row.tradeDate, row.instant).map(instant => (
                    <option key={instant} value={instant}>
                      {instant}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <Disclosure>
              <DisclosureSummary>{l.details}</DisclosureSummary>
              <div className="buy-grid">
                <label>
                  {l.strategy}
                  <input
                    value={row.strategy}
                    maxLength={100}
                    list={`${id}-strategies`}
                    onFocus={() => setStrategiesRequested(true)}
                    onChange={e => update(index, 'strategy', e.target.value)}
                  />
                </label>
                <label>
                  {l.emotion}
                  <select value={row.emotion} onChange={e => update(index, 'emotion', e.target.value)}>
                    <option value="">—</option>
                    {Object.entries(ledgerEmotions[locale]).map(([key, label]) => (
                      <option value={key} key={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                {l.notes}
                <textarea
                  value={row.notes}
                  rows={2}
                  maxLength={10000}
                  onChange={e => update(index, 'notes', e.target.value)}
                />
              </label>
            </Disclosure>
          </section>
        )
      })}
      <p className="muted">{l.precision}</p>
      <div className="actions">
        {(['BUY', 'SELL'] as const).map(type => (
          <button
            key={type}
            type="button"
            className="secondary"
            disabled={value.length >= 100}
            onClick={() =>
              onChange([
                ...value,
                {
                  key: crypto.randomUUID(),
                  type,
                  symbol: '',
                  quantity: '',
                  price: '',
                  tradeDate: localTradeValue(new Date()),
                  instant: '',
                  notes: '',
                  strategy: '',
                  emotion: '',
                },
              ])
            }
          >
            {type === 'BUY' ? l.add : l.addSell}
          </button>
        ))}
      </div>
    </fieldset>
  )
}
