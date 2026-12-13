import type { Locale } from '../../locale-copy'
import { formatAmount, formatCount, formatDay, formatMarketValue, formatPercent } from '../../market-display'
import { localizeAllocationMode, localizePolicyExplanation, localizePolicyWarning } from '../../market-policy-copy'
import type { MarketRotationMonitorResponse } from '@diary/contracts/rotation-monitor'
import {
  breadthConfirmationDescriptions,
  marketStateDescriptions,
  type BreadthConditionValue,
  type RotationCopy,
} from './copy'

export function number(locale: string, value: number | null) {
  return formatAmount(locale, value)
}

/** A ratio in 0..1 from the rotation API; percentages are two decimals app-wide. */
export function percent(locale: string, value: number | null) {
  return value === null ? '—' : formatPercent(locale, value * 100)
}

export function date(locale: string, value: string | null) {
  return formatDay(value)
}

export function coverage(locale: Locale, value: number | null) {
  return formatPercent(locale, value)
}
export function wholePercent(locale: Locale, value: number | null) {
  return value === null ? null : formatPercent(locale, value * 100)
}

export function breadthSummary(value: BreadthConditionValue, ratio: number | null, locale: Locale, c: RotationCopy) {
  const pct = wholePercent(locale, ratio) ?? c.na
  if (locale === 'en') {
    switch (value) {
      case 'broad_participation':
        return `Broad participation with ${pct} of sectors above their 50-day SMA.`
      case 'constructive':
        return `Breadth is constructive at ${pct} above 50-day SMA.`
      case 'narrowing':
        return `Breadth is narrowing (${pct} above 50-day SMA).`
      case 'weak_breadth':
        return `Breadth is weak (${pct} above 50-day SMA).`
      case 'unknown':
        return 'Breadth data is insufficient.'
    }
  }
  if (locale === 'zh-TW') {
    switch (value) {
      case 'broad_participation':
        return `市場參與廣泛，${pct} 的板塊高於 50 日均線。`
      case 'constructive':
        return `板塊廣度具建設性，${pct} 高於 50 日均線。`
      case 'narrowing':
        return `板塊廣度收窄（${pct} 高於 50 日均線）。`
      case 'weak_breadth':
        return `板塊廣度偏弱（${pct} 高於 50 日均線）。`
      case 'unknown':
        return '板塊廣度資料不足。'
    }
  }
  switch (value) {
    case 'broad_participation':
      return `市场参与广泛，${pct} 的板块高于 50 日均线。`
    case 'constructive':
      return `板块广度具有建设性，${pct} 高于 50 日均线。`
    case 'narrowing':
      return `板块广度收窄（${pct} 高于 50 日均线）。`
    case 'weak_breadth':
      return `板块广度偏弱（${pct} 高于 50 日均线）。`
    case 'unknown':
      return '板块广度数据不足。'
  }
}

export function localizedSummary(data: MarketRotationMonitorResponse, c: RotationCopy, locale: Locale) {
  if (locale === 'en') return data.currentMarketSummary
  const parts = [
    marketStateDescriptions[locale][data.marketState],
    breadthSummary(data.breadthCondition, data.summary.above50d.ratio, locale, c),
  ]
  const confirmation = breadthConfirmationDescriptions[locale][data.breadthConfirmation]
  if (confirmation) parts.push(confirmation)
  if (data.topImproving.length)
    parts.push(`${c.leaders}：${data.topImproving.map(row => row.sectorName ?? row.symbol).join('、')}。`)
  if (data.bottomWeakening.length)
    parts.push(`${c.weakening}：${data.bottomWeakening.map(row => row.sectorName ?? row.symbol).join('、')}。`)
  if (data.summary.averageRsi !== null) parts.push(`${c.averageRsi}：${number(locale, data.summary.averageRsi)}。`)
  const beta = data.betaAllocation
  parts.push(
    `${c.suggestedPosture}：${localizeAllocationMode(beta.suggestedMode, locale)}。${localizePolicyExplanation(beta.explanation, locale)}`,
  )
  if (beta.warnings.length)
    parts.push(`${c.warnings}：${beta.warnings.map(warning => localizePolicyWarning(warning, locale)).join(' ')}`)
  return parts.join(' ')
}

export function signed(locale: string, value: number | null, digits = 2) {
  return formatMarketValue(locale, value, digits)
}

export function integer(locale: string, value: number | null) {
  return value === null ? '—' : formatCount(locale, value)
}
