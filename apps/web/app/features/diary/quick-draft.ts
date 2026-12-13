import { recentClosedTradeSchema } from '@diary/contracts/ledger'
import { createEmptyQuickNoteTemplateData, type QuickNoteTemplateData, type QuickNoteTemplateKind } from '@diary/domain'
import { normalizeCaptureContext, type CaptureContext } from '../../capture-context'

export type Draft = {
  date: string
  title: string
  content: string
  tags: string
  stockSymbols: string
  kind: QuickNoteTemplateKind
  data: QuickNoteTemplateData
  mode: 'create' | 'append'
  titleTouched: boolean
  contentTouched: boolean
  applied: string
  captureContext?: CaptureContext
  uncertain?: boolean
}
export function empty(date: string, stockSymbols = '', captureContext?: CaptureContext, content = ''): Draft {
  return {
    date,
    title: '',
    content,
    tags: '',
    stockSymbols: stockSymbols.trim(),
    kind: 'blank',
    data: createEmptyQuickNoteTemplateData(),
    mode: 'create',
    titleTouched: false,
    /* Shared text is the author's own content: a template must never overwrite it. */ contentTouched: Boolean(content),
    applied: '',
    ...(captureContext ? { captureContext } : {}),
  }
}
export function draftValueForStorage(form: Draft, uncertain = false): Draft {
  return uncertain ? { ...form, uncertain: true } : form
}
export function readDraft(key: string): Draft | null {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (
      !saved ||
      typeof saved.at !== 'number' ||
      Date.now() - saved.at > 86400000 ||
      saved.at > Date.now() ||
      !saved.value
    )
      return null
    const v = saved.value
    if (
      typeof v.content !== 'string' ||
      typeof v.title !== 'string' ||
      typeof v.tags !== 'string' ||
      typeof v.date !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(v.date) ||
      !['blank', 'trading', 'reflection', 'observation'].includes(v.kind) ||
      !v.data ||
      typeof v.data !== 'object'
    )
      return null
    const data = createEmptyQuickNoteTemplateData()
    for (const field of [
      'tradingType',
      'symbols',
      'marketMood',
      'note',
      'marketCondition',
      'goodPoints',
      'improvePoints',
      'topic',
      'observationType',
      'observationContent',
      'action',
    ] as const) {
      if (typeof v.data[field] === 'string') data[field] = v.data[field]
    }
    data.rating = Number.isInteger(v.data.rating) && v.data.rating >= 0 && v.data.rating <= 5 ? v.data.rating : 0
    data.noRashTrading = v.data.noRashTrading === true
    data.relatedTrades = Array.isArray(v.data.relatedTrades)
      ? v.data.relatedTrades.flatMap((trade: Record<string, unknown>) => {
          if (!trade || typeof trade !== 'object') return []
          const candidate = { ...trade }
          for (const field of ['sellQuantity', 'realizedPnL', 'realizedPnLPct'])
            if (typeof candidate[field] === 'number' && Number.isFinite(candidate[field]))
              candidate[field] = String(candidate[field])
          const parsed = recentClosedTradeSchema.safeParse(candidate)
          return parsed.success ? [parsed.data] : []
        })
      : []
    const captureContext = normalizeCaptureContext(v.captureContext)
    return {
      date: v.date,
      title: v.title,
      content: v.content,
      tags: v.tags,
      stockSymbols:
        typeof v.stockSymbols === 'string'
          ? v.stockSymbols
          : Array.isArray(v.stockSymbols)
            ? v.stockSymbols.filter((value: unknown) => typeof value === 'string').join(', ')
            : '',
      kind: v.kind,
      data,
      mode: v.mode === 'append' ? 'append' : 'create',
      titleTouched: v.titleTouched === true,
      contentTouched: v.contentTouched === true,
      applied: typeof v.applied === 'string' ? v.applied : '',
      ...(captureContext ? { captureContext } : {}),
      ...(v.uncertain === true ? { uncertain: true } : {}),
    }
  } catch {
    return null
  }
}
