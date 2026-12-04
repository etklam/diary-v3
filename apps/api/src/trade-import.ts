import { MAX_DIARY_STOCK_SYMBOLS } from '@diary/contracts'
import { tradeImportResponseSchema, type TradeImportRequest, type TradeImportRow } from '@diary/contracts/export-import'
import { diaries, users, type Database } from '@diary/db'
import { calendarDateInTimezone, diaryExcerpt, zonedPartsToUtc } from '@diary/domain'
import { and, eq, sql } from 'drizzle-orm'
import { listDiaryStocks, writeDiaryStocks } from './diary-stocks.js'
import { insertLedgerTransactions, ledgerUserLock, validateLedgerAdditions } from './ledger.js'

/**
 * A date-only row (and an explicit instant) must describe the same civil day
 * in the account timezone. Otherwise the diary is filed under one day while the
 * ledger replay sees another, and the two surfaces disagree.
 */
export class TradeImportDateError extends Error {
  constructor(
    readonly rowNumber: number,
    message: string,
  ) {
    super(message)
    this.name = 'TradeImportDateError'
  }
}

/** Materialize a date-only import at local noon, away from DST day boundaries. */
function dateOnlyInstant(date: string, timezone: string): Date {
  const [year, month, day] = date.split('-').map(Number)
  return zonedPartsToUtc(
    { year: year!, month: month!, day: day!, hour: 12, minute: 0, second: 0, millisecond: 0 },
    timezone,
  )
}

function effectiveTradeRows(rows: readonly TradeImportRow[], timezone: string): TradeImportRow[] {
  return rows.map((row, index) => {
    // `dateOnly` is produced by the CSV mapper. A row that carries a real
    // instant keeps it, but the civil day must still match `date`.
    const tradeDate = row.dateOnly ? dateOnlyInstant(row.date, timezone) : new Date(row.tradeDate)
    if (Number.isNaN(tradeDate.getTime()) || calendarDateInTimezone(tradeDate, timezone) !== row.date) {
      throw new TradeImportDateError(index + 1, `Row ${index + 1}: tradeDate must fall on ${row.date} in ${timezone}`)
    }
    return { ...row, tradeDate: tradeDate.toISOString() }
  })
}

function summaryExcerptValues(content: string) {
  return {
    summaryExcerpt: diaryExcerpt(content, 240),
    summaryExcerptContentHash: sql`md5(${content})`,
  }
}

function summarizeImportedTrades(rows: readonly TradeImportRow[]) {
  const lines = rows.map(
    row => `- ${row.type} ${row.symbol} × ${row.quantity} @ ${row.price}${row.strategy ? ` (${row.strategy})` : ''}`,
  )
  return `### Imported trades\n\n${lines.join('\n')}`
}

export async function importUserTrades(db: Database, userId: bigint, input: TradeImportRequest, now: () => Date) {
  return db.transaction(async tx => {
    await tx.execute(ledgerUserLock(userId))
    const [account] = await tx.select({ timezone: users.timezone }).from(users).where(eq(users.id, userId))
    if (!account) throw new Error('Diary owner missing')
    const trades = effectiveTradeRows(input.trades, account.timezone)

    const grouped = new Map<string, TradeImportRow[]>()
    for (const row of trades) {
      const list = grouped.get(row.date) ?? []
      list.push(row)
      grouped.set(row.date, list)
    }

    const dates = [...grouped.keys()].sort()
    // Validation must replay exactly the order that persistence will produce:
    // dates ascending, input order within a date. Validating `input.trades`
    // directly let equal tradeDate ties be ordered differently from their
    // eventual row ids, which could persist a SELL before its BUY.
    const ordered = dates.flatMap(date => grouped.get(date)!)
    await validateLedgerAdditions(tx, userId, ordered)
    let createdDiaries = 0
    let updatedDiaries = 0
    const diaryIds: string[] = []
    const timestamp = now()
    const titlePrefix = input.defaultTitlePrefix?.trim() || 'Imported trades'

    for (const date of dates) {
      const rows = grouped.get(date)!
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(
        ${`diary:${userId.toString()}:${date}`}, 0
      ))`)

      const [existing] = await tx
        .select()
        .from(diaries)
        .where(and(eq(diaries.userId, userId), eq(diaries.date, date)))
        .limit(1)
        .for('update')

      const summary = summarizeImportedTrades(rows)
      const daySymbols = [...new Set(rows.map(row => row.symbol))]

      if (existing) {
        const nextContent = existing.content.trim() ? `${existing.content}\n\n---\n\n${summary}` : summary
        const existingStocks = (await listDiaryStocks(tx, userId, [existing.id])).map(row => row.symbol)
        const remainingSlots = Math.max(0, MAX_DIARY_STOCK_SYMBOLS - existingStocks.length)
        const toAdd = daySymbols.filter(symbol => !existingStocks.includes(symbol)).slice(0, remainingSlots)

        await tx
          .update(diaries)
          .set({
            content: nextContent,
            ...summaryExcerptValues(nextContent),
            revision: sql`${diaries.revision} + 1`,
            updatedAt: timestamp,
          })
          .where(and(eq(diaries.id, existing.id), eq(diaries.userId, userId)))

        await insertLedgerTransactions(tx, existing.id, userId, rows)
        if (toAdd.length > 0) await writeDiaryStocks(tx, existing.id, toAdd)
        updatedDiaries += 1
        diaryIds.push(existing.id.toString())
      } else {
        const [created] = await tx
          .insert(diaries)
          .values({
            userId,
            title: `${titlePrefix} · ${date}`,
            content: summary,
            ...summaryExcerptValues(summary),
            tags: ['imported-trades'],
            date,
            createdVia: 'WEB',
            createdByLabel: null,
          })
          .returning()
        if (!created) throw new Error('Diary insert returned no row during trade import')

        await insertLedgerTransactions(tx, created.id, userId, rows)
        await writeDiaryStocks(tx, created.id, daySymbols.slice(0, MAX_DIARY_STOCK_SYMBOLS))
        createdDiaries += 1
        diaryIds.push(created.id.toString())
      }
    }

    return tradeImportResponseSchema.parse({
      importedTrades: input.trades.length,
      createdDiaries,
      updatedDiaries,
      diaryIds,
    })
  })
}
