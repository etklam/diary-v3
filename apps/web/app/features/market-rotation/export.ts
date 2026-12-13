import type { MarketRotationMonitorResponse, MarketRotationMonitorRow } from '@diary/contracts/rotation-monitor'
import type { RotationFilterKey, RotationSortField, RotationSortOrder } from '@diary/domain/market-rotation/view'
import type { Locale } from '../../locale-copy'
import { marketDirection } from '../../market-display'
import {
  breadthConditionLabels,
  breadthConfirmationLabels,
  filterLabels,
  maStatusLabels,
  rowLabel,
  sortFieldLabels,
  stateLabel,
  type RotationCopy,
} from './copy'
import { date, integer, number, signed } from './format'
import { trendText } from './sparkline'

export type RotationExportContext = {
  data: MarketRotationMonitorResponse
  filteredRows: MarketRotationMonitorRow[]
  locale: Locale
  c: RotationCopy
  summaryText: string
  filter: RotationFilterKey
  sortField: RotationSortField
  sortOrder: RotationSortOrder
}

function exportRows({ filteredRows, locale, c }: RotationExportContext) {
  return filteredRows.map(
    row =>
      [
        row.symbol,
        row.sectorName ?? row.name,
        number(locale, row.lastPrice),
        number(locale, row.rsi14),
        signed(locale, row.rsiDelta2W, 1),
        integer(locale, row.rotationRank),
        signed(locale, row.rankDelta2W, 0),
        signed(locale, row.twoWeekPerformancePct, 2),
        trendText(locale, row, c.insufficient),
        signed(locale, row.percentFromHigh, 2),
        maStatusLabels[locale][row.maStatus],
        rowLabel(row, c, locale),
      ] as const,
  )
}

function exportHeaders(c: RotationCopy) {
  return [
    c.symbol,
    c.name,
    c.price,
    c.rsi,
    c.rsiDelta,
    c.rank,
    c.rankDelta,
    c.performance,
    c.trend,
    c.fromHigh,
    c.maStatus,
    c.signal,
  ]
}

function exportMetadata({ data, locale, c, summaryText, filter, sortField, sortOrder }: RotationExportContext) {
  return data
    ? [
        [c.currentSummary, summaryText],
        [c.marketState, stateLabel(data.marketState, locale)],
        [c.breadthCondition, breadthConditionLabels[locale][data.breadthCondition]],
        [c.breadthConfirmation, breadthConfirmationLabels[locale][data.breadthConfirmation]],
        [c.asOf, date(locale, data.asOfDate)],
        [c.comparison, date(locale, data.comparisonDate)],
        [c.scope, c[data.rankScope]],
        [c.filter, c[filterLabels[filter]]],
        [c.sortBy, `${c[sortFieldLabels[sortField]]} · ${sortOrder === 'asc' ? c.sortAscending : c.sortDescending}`],
        [c.marketStateAsOf, date(locale, data.marketStateAsOfDate)],
        [c.summaryAsOf, date(locale, data.summaryAsOfDate)],
      ]
    : [[c.currentSummary, c.unavailable]]
}

function csvCell(value: string | number | null | undefined) {
  return `"${String(value ?? '—').replaceAll('"', '""')}"`
}

function copyCell(value: string) {
  return value.replace(/[\t\r\n]+/g, ' ').trim()
}

function escapeXml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

function textUnits(value: string) {
  return Array.from(value).reduce((total, character) => total + (/[⺀-鿿豈-﫿＀-￯]/u.test(character) ? 2 : 1), 0)
}

function wrapText(value: string, maxWidth: number, measure: (text: string) => number = text => textUnits(text) * 7) {
  const lines: string[] = []
  let line = ''
  let pendingSpace = false
  for (const token of value.split(/(\s+)/u).filter(Boolean)) {
    if (/^\s+$/u.test(token)) {
      pendingSpace = true
      continue
    }
    let chunk = ''
    for (const character of Array.from(token)) {
      if (chunk && measure(`${chunk}${character}`) > maxWidth) {
        if (!line) line = chunk
        else if (!pendingSpace && measure(`${line}${chunk}`) <= maxWidth) line += chunk
        else if (pendingSpace && measure(`${line} ${chunk}`) <= maxWidth) line += ` ${chunk}`
        else {
          lines.push(line)
          line = chunk
        }
        chunk = ''
        pendingSpace = false
      }
      chunk += character
    }
    if (!chunk) continue
    if (!line) line = chunk
    else if (!pendingSpace && measure(`${line}${chunk}`) <= maxWidth) line += chunk
    else if (pendingSpace && measure(`${line} ${chunk}`) <= maxWidth) line += ` ${chunk}`
    else {
      lines.push(line)
      line = chunk
    }
    pendingSpace = false
  }
  if (line) lines.push(line)
  return lines.length ? lines : ['—']
}

function downloadText(filename: string, content: string, mime: string) {
  const link = document.createElement('a')
  const url = URL.createObjectURL(new Blob([content], { type: mime }))
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

/** Download the current filter/sort as a CSV; returns the status message to show. */
export function exportCsv(context: RotationExportContext): string {
  const { data, c } = context
  if (!data) return c.exportFailed
  const body = exportRows(context)
  const csvRows: Array<ReadonlyArray<string | number | null | undefined>> = [
    ...exportMetadata(context).map(([label, value]) => [label, value]),
    [],
    exportHeaders(c),
    ...body,
  ]
  const csv = csvRows.map(row => row.map(value => csvCell(value)).join(',')).join('\n')
  downloadText(`market-rotation-${data.asOfDate}.csv`, `\uFEFF${csv}`, 'text/csv;charset=utf-8')
  return c.exportSuccess
}

/** Copy a compact TSV of the current rows; returns the text and the status to show. */
export async function copyTable(context: RotationExportContext): Promise<{ status: string; text: string }> {
  const { c } = context
  const rows = exportRows(context)
  const text = rows.length
    ? rows
        .map(row => [row[0], row[1], `${c.rsi} ${row[3]}`, `${c.rank} ${row[5]}`, row[11]].map(copyCell).join('\t'))
        .join('\n')
    : c.copyEmpty
  if (!rows.length) return { status: c.copyEmpty, text }
  if (!navigator.clipboard?.writeText) return { status: c.copyFailed, text }
  try {
    await navigator.clipboard.writeText(text)
    return { status: c.copySuccess, text }
  } catch {
    return { status: c.copyFailed, text }
  }
}

/** Render the current table to an SVG and download it as a PNG; returns the status to show. */
export async function exportPng(context: RotationExportContext): Promise<string> {
  const { data, filteredRows, c } = context
  if (!data) return c.exportFailed
  const snapshotAsOfDate = data.asOfDate
  const snapshotTitle = c.title
  const snapshotNoRows = c.noRows
  const snapshotSuccess = c.exportSuccess
  const snapshotFailure = c.exportFailed
  const body = exportRows(context)
  const headers = exportHeaders(c)
  const metadata = exportMetadata(context)
  let objectUrl: string | null = null
  try {
    const css = getComputedStyle(document.documentElement)
    const paletteValue = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback
    // Fallbacks for an export that runs before the stylesheet resolves. They
    // are the sRGB of the light-theme tokens they stand in for, recomputed
    // 2026-10-29: every one had drifted from its token, and `--border` had
    // drifted far enough that the design detector reported it as an
    // undocumented colour (ticket 140). Recompute these whenever tokens.css
    // moves — they are a copy of the token layer, not a second opinion on it.
    const palette = {
      canvas: paletteValue('--canvas', '#f9fafd'),
      surface: paletteValue('--surface', '#ffffff'),
      mutedSurface: paletteValue('--muted-surface', '#eff0f6'),
      text: paletteValue('--text', '#222430'),
      muted: paletteValue('--muted', '#616472'),
      border: paletteValue('--border', '#dedfe5'),
      series1: paletteValue('--series-1', '#00728a'),
      marketUp: paletteValue('--market-up', '#1b763a'),
      marketDown: paletteValue('--market-down', '#b72c2f'),
      marketFlat: paletteValue('--market-flat', '#686a74'),
    }
    const directionColor = (value: number | null | undefined) => {
      const direction = marketDirection(value)
      return direction === 'up'
        ? palette.marketUp
        : direction === 'down'
          ? palette.marketDown
          : direction === 'flat'
            ? palette.marketFlat
            : palette.text
    }
    if (document.fonts?.ready) await document.fonts.ready
    const columnWidths = [96, 240, 100, 90, 100, 80, 100, 180, 280, 100, 205, 170]
    const width = columnWidths.reduce((sum, value) => sum + value, 0) + 48
    const lineHeight = 22
    const fontFamily = "system-ui,-apple-system,'Noto Sans TC',sans-serif"
    const measureCanvas = document.createElement('canvas')
    const measureContext = measureCanvas.getContext('2d')
    if (!measureContext) throw new Error('Canvas is unavailable')
    const measureText = (value: string, size: number, weight: number) => {
      measureContext.font = `${weight} ${size}px ${fontFamily}`
      return measureContext.measureText(value).width
    }
    const textLine = (x: number, y: number, value: string, size: number, weight: number, color: string) =>
      `<text x="${x}" y="${y}" font-family="${fontFamily}" font-size="${size}px" font-weight="${weight}" fill="${color}">${escapeXml(value)}</text>`
    let cursorY = 24
    const parts: string[] = [`<rect width="${width}" height="100%" fill="${palette.canvas}"/>`]
    parts.push(textLine(24, cursorY + 20, snapshotTitle, 18, 700, palette.text))
    cursorY += 44
    for (const [label, value] of metadata) {
      const lines = wrapText(`${label}: ${value}`, width - 60, text => measureText(text, 14, 400))
      lines.forEach((line, index) =>
        parts.push(textLine(24, cursorY + 18 + index * lineHeight, line, 14, 400, palette.muted)),
      )
      cursorY += Math.max(22, lines.length * lineHeight + 4)
    }
    cursorY += 12
    const tableX = 24
    const headerLines = headers.map((header, index) =>
      wrapText(header, columnWidths[index]! - 12, text => measureText(text, 14, 700)),
    )
    const headerHeight = Math.max(40, Math.max(...headerLines.map(lines => lines.length)) * lineHeight + 14)
    parts.push(
      `<rect x="${tableX}" y="${cursorY}" width="${width - 48}" height="${headerHeight}" fill="${palette.mutedSurface}" stroke="${palette.border}"/>`,
    )
    let x = tableX
    headerLines.forEach((lines, index) => {
      lines.forEach((line, lineIndex) =>
        parts.push(textLine(x + 6, cursorY + 18 + lineIndex * lineHeight, line, 14, 700, palette.text)),
      )
      x += columnWidths[index]!
    })
    cursorY += headerHeight
    body.forEach((row, rowIndex) => {
      const linesByCell = row.map((value, index) =>
        wrapText(String(value), Math.max(20, columnWidths[index]! - 12), text =>
          measureText(text, 14, index === 0 ? 650 : 400),
        ),
      )
      const rowLines = Math.max(...linesByCell.map(lines => lines.length))
      const rowHeight = Math.max(38, rowLines * lineHeight + 12)
      parts.push(
        `<rect x="${tableX}" y="${cursorY}" width="${width - 48}" height="${rowHeight}" fill="${palette.surface}" stroke="${palette.border}"/>`,
      )
      x = tableX
      const source = filteredRows[rowIndex]
      row.forEach((value, index) => {
        const color =
          source && index === 4
            ? directionColor(source.rsiDelta2W)
            : source && index === 6
              ? directionColor(source.rankDelta2W)
              : source && index === 7
                ? directionColor(source.twoWeekPerformancePct)
                : source && index === 8
                  ? palette.series1
                  : palette.text
        linesByCell[index]!.forEach((line, lineIndex) =>
          parts.push(textLine(x + 6, cursorY + 20 + lineIndex * lineHeight, line, 14, index === 0 ? 650 : 400, color)),
        )
        x += columnWidths[index]!
      })
      cursorY += rowHeight
    })
    if (!body.length) {
      parts.push(textLine(tableX + 6, cursorY + 24, snapshotNoRows, 14, 400, palette.muted))
      cursorY += 38
    }
    const height = cursorY + 24
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${parts.join('')}</svg>`
    const image = new Image()
    const svgUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
    objectUrl = svgUrl
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('PNG image could not be rendered'))
      image.src = svgUrl
    })
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context2d = canvas.getContext('2d')
    if (!context2d) throw new Error('Canvas is unavailable')
    context2d.drawImage(image, 0, 0)
    const link = document.createElement('a')
    link.download = `market-rotation-${snapshotAsOfDate}.png`
    link.href = canvas.toDataURL('image/png')
    link.click()
    return snapshotSuccess
  } catch {
    return snapshotFailure
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl)
  }
}
