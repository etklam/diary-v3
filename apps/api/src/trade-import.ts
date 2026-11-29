import { MAX_DIARY_STOCK_SYMBOLS } from '@diary/contracts'
import { tradeImportResponseSchema, type TradeImportRequest, type TradeImportRow } from '@diary/contracts/export-import'
import { diaries, type Database } from '@diary/db'
import { diaryExcerpt } from '@diary/domain'
import { and, eq, sql } from 'drizzle-orm'
import { listDiaryStocks, writeDiaryStocks } from './diary-stocks.js'
import { insertLedgerTransactions, ledgerUserLock, validateLedgerAdditions } from './ledger.js'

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
    await validateLedgerAdditions(tx, userId, input.trades)

    const grouped = new Map<string, TradeImportRow[]>()
    for (const row of input.trades) {
      const list = grouped.get(row.date) ?? []
      list.push(row)
      grouped.set(row.date, list)
    }

    const dates = [...grouped.keys()].sort()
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
