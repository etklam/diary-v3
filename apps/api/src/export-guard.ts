/**
 * Exports are built as one string in this process. Bound the source bytes
 * before materializing so a large account cannot exhaust the 768Mi pod (and
 * cannot cross V8's maximum string length).
 */
export const MAX_EXPORT_BYTES = 32 * 1024 * 1024

/** Throw the shared export error once a serialized body exceeds the ceiling. */
export function assertExportWithinLimit(bytes: number): void {
  if (!Number.isFinite(bytes) || bytes > MAX_EXPORT_BYTES) throw new ExportTooLargeError()
}

export class ExportTooLargeError extends Error {
  constructor() {
    super('Export exceeds the maximum size. Narrow the range and try again.')
    this.name = 'ExportTooLargeError'
  }
}
