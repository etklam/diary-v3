import { assertExportWithinLimit } from '../export-guard.js'

/**
 * Spreadsheet-safe CSV serialization shared by trade and Guru exports.
 *
 * Two historic formats are preserved through options: trade exports use
 * minimal quoting with `\n` and no trailing newline, while Guru exports quote
 * every cell with `\r\n` and a final newline.
 */

export interface CsvOptions {
  lineEnding?: '\n' | '\r\n'
  /** Quote every cell instead of only cells containing a delimiter. */
  alwaysQuote?: boolean
  /** Append the line ending after the final row. */
  trailingLineEnding?: boolean
  /** Neutralize spreadsheet formula prefixes. Defaults to true. */
  spreadsheetSafe?: boolean
}

const NUMERIC = /^-?\d+(?:\.\d+)?$/
const FORMULA_PREFIX = /^\s*[=+\-@]|^[\t\r\n]/

/** Prefix formula-like text with `'` so spreadsheets keep it as a string. */
export function spreadsheetSafeText(value: string): string {
  return !NUMERIC.test(value) && FORMULA_PREFIX.test(value) ? `'${value}` : value
}

export function csvCell(value: unknown, options: Pick<CsvOptions, 'alwaysQuote' | 'spreadsheetSafe'> = {}): string {
  const raw = value === null || value === undefined ? '' : String(value)
  const text = options.spreadsheetSafe === false ? raw : spreadsheetSafeText(raw)
  if (options.alwaysQuote === true) return `"${text.replaceAll('"', '""')}"`
  return /[,"\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

export function toCsv(rows: readonly (readonly unknown[])[], options: CsvOptions = {}): string {
  const lineEnding = options.lineEnding ?? '\n'
  const body = rows.map(row => row.map(cell => csvCell(cell, options)).join(',')).join(lineEnding)
  return options.trailingLineEnding ? `${body}${lineEnding}` : body
}

/** Reject an in-memory CSV body that would exceed the export ceiling. */
export function assertCsvWithinLimit(csv: string): void {
  assertExportWithinLimit(Buffer.byteLength(csv, 'utf8'))
}
