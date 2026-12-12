import { describe, expect, it } from 'vitest'
import { assertCsvWithinLimit, csvCell, spreadsheetSafeText, toCsv } from '../../apps/api/src/infra/csv.js'

describe('infra CSV serialization', () => {
  it('minimally quotes delimiters, quotes and newlines', () => {
    expect(csvCell('plain')).toBe('plain')
    expect(csvCell('a,b')).toBe('"a,b"')
    expect(csvCell('say "hi"')).toBe('"say ""hi"""')
    expect(csvCell('line\nbreak')).toBe('"line\nbreak"')
    expect(csvCell(null)).toBe('')
  })

  it('neutralizes spreadsheet formula prefixes but keeps numeric text', () => {
    expect(spreadsheetSafeText('=1+1')).toBe("'=1+1")
    expect(spreadsheetSafeText('+SUM(A1)')).toBe("'+SUM(A1)")
    expect(spreadsheetSafeText('-10.25')).toBe('-10.25')
    expect(csvCell('=1+1')).toBe("'=1+1")
  })

  it('quotes every cell when requested and preserves line-ending style', () => {
    expect(
      toCsv(
        [
          ['a', 'b'],
          ['1', '2'],
        ],
        { alwaysQuote: true, lineEnding: '\r\n', trailingLineEnding: true },
      ),
    ).toBe('"a","b"\r\n"1","2"\r\n')
    expect(
      toCsv(
        [
          ['a', 'b'],
          ['1', '2'],
        ],
        { lineEnding: '\n' },
      ),
    ).toBe('a,b\n1,2')
  })

  it('accepts a body under the export ceiling', () => {
    expect(() => assertCsvWithinLimit('synthetic')).not.toThrow()
  })
})
