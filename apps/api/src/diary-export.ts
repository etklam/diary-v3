import { DIARY_EXPORT_MAX_ENTRIES } from '@diary/contracts/export-import'
import { diaries, transactions, type Database } from '@diary/db'
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm'
import { listDiaryStocks } from './diary-stocks.js'
import { ExportTooLargeError, MAX_EXPORT_BYTES } from './export-guard.js'

function escapeMdCell(value: string) {
  return value.replaceAll('|', '\\|').replaceAll('\r', ' ').replaceAll('\n', ' ')
}

export async function exportUserDiaries(db: Database, userId: bigint, format: 'json' | 'markdown', now: Date) {
  // Preflight the dominant text columns before reading rows and building one
  // in-memory string. Serialized JSON (pretty-printed) roughly doubles this.
  const [diarySize] = await db
    .select({
      bytes: sql<bigint>`coalesce(sum(
        octet_length(${diaries.content}) + octet_length(${diaries.title})
        + coalesce(octet_length(${diaries.thesis}), 0)
        + coalesce(octet_length(${diaries.risk}), 0)
        + coalesce(octet_length(${diaries.execution}), 0)
      ), 0)::bigint`,
    })
    .from(diaries)
    .where(eq(diaries.userId, userId))
  const [transactionSize] = await db
    .select({ bytes: sql<bigint>`coalesce(sum(coalesce(octet_length(${transactions.notes}), 0)), 0)::bigint` })
    .from(transactions)
    .where(eq(transactions.userId, userId))
  const estimatedBytes = Number(diarySize?.bytes ?? 0) + Number(transactionSize?.bytes ?? 0)
  if (!Number.isFinite(estimatedBytes) || estimatedBytes > MAX_EXPORT_BYTES) throw new ExportTooLargeError()

  const payload = await db.transaction(
    async tx => {
      const diaryRows = await tx
        .select()
        .from(diaries)
        .where(eq(diaries.userId, userId))
        .orderBy(desc(diaries.date), desc(diaries.id))
        .limit(DIARY_EXPORT_MAX_ENTRIES)

      const ids = diaryRows.map(row => row.id)
      const stocksByDiary = new Map<bigint, string[]>()
      const txByDiary = new Map<bigint, Array<typeof transactions.$inferSelect>>()

      if (ids.length > 0) {
        for (const stock of await listDiaryStocks(tx, userId, ids)) {
          const list = stocksByDiary.get(stock.diaryId) ?? []
          list.push(stock.symbol)
          stocksByDiary.set(stock.diaryId, list)
        }
        const txRows = await tx
          .select()
          .from(transactions)
          .where(and(eq(transactions.userId, userId), inArray(transactions.diaryId, ids)))
          .orderBy(asc(transactions.tradeDate), asc(transactions.id))
        for (const row of txRows) {
          const list = txByDiary.get(row.diaryId) ?? []
          list.push(row)
          txByDiary.set(row.diaryId, list)
        }
      }

      return diaryRows.map(row => ({
        id: row.id.toString(),
        date: row.date,
        title: row.title,
        content: row.content,
        tags: row.tags,
        stockSymbols: stocksByDiary.get(row.id) ?? [],
        thesis: row.thesis,
        risk: row.risk,
        execution: row.execution,
        reviewStatus: row.reviewStatus,
        reviewDueAt: row.reviewDueAt?.toISOString() ?? null,
        reviewedAt: row.reviewedAt?.toISOString() ?? null,
        reviewOutcome: row.reviewOutcome,
        reviewSummary: row.reviewSummary,
        reviewLearning: row.reviewLearning,
        reviewAdjustment: row.reviewAdjustment,
        createdVia: row.createdVia,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        transactions: (txByDiary.get(row.id) ?? []).map(txRow => ({
          id: txRow.id.toString(),
          symbol: txRow.symbol,
          type: txRow.type,
          quantity: txRow.quantity,
          price: txRow.price,
          tradeDate: txRow.tradeDate.toISOString(),
          strategy: txRow.strategy,
          emotion: txRow.emotion,
          notes: txRow.notes,
        })),
      }))
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  )

  const date = now.toISOString().slice(0, 10)
  if (format === 'json') {
    return {
      contentType: 'application/json; charset=utf-8',
      filename: `diaries-${date}.json`,
      body: JSON.stringify({ exportedAt: now.toISOString(), count: payload.length, diaries: payload }, null, 2),
    }
  }

  const sections = payload.map(entry => {
    const lines: string[] = [
      `# ${entry.date} — ${entry.title}`,
      '',
      `- ID: \`${entry.id}\``,
      ...(entry.stockSymbols.length ? [`- Symbols: ${entry.stockSymbols.join(', ')}`] : []),
      ...(entry.tags.length ? [`- Tags: ${entry.tags.join(', ')}`] : []),
      `- Review: ${entry.reviewStatus}${entry.reviewOutcome ? ` (${entry.reviewOutcome})` : ''}`,
      '',
      entry.content,
    ]
    if (entry.thesis || entry.risk || entry.execution) {
      lines.push('', '## Original Judgment')
      if (entry.thesis) lines.push('', `**Thesis:** ${entry.thesis}`)
      if (entry.risk) lines.push('', `**Risk:** ${entry.risk}`)
      if (entry.execution) lines.push('', `**Execution:** ${entry.execution}`)
    }
    if (entry.transactions.length > 0) {
      lines.push(
        '',
        '## Transactions',
        '',
        '| Symbol | Type | Quantity | Price | Trade Date | Strategy | Emotion | Notes |',
        '| --- | --- | --- | --- | --- | --- | --- | --- |',
        ...entry.transactions.map(
          txRow =>
            `| ${escapeMdCell(txRow.symbol)} | ${txRow.type} | ${txRow.quantity} | ${txRow.price} | ${txRow.tradeDate} | ${escapeMdCell(txRow.strategy ?? '')} | ${escapeMdCell(txRow.emotion ?? '')} | ${escapeMdCell(txRow.notes ?? '')} |`,
        ),
      )
    }
    if (entry.reviewSummary || entry.reviewLearning || entry.reviewAdjustment) {
      lines.push('', '## Review')
      if (entry.reviewSummary) lines.push('', `**Summary:** ${entry.reviewSummary}`)
      if (entry.reviewLearning) lines.push('', `**Learning:** ${entry.reviewLearning}`)
      if (entry.reviewAdjustment) lines.push('', `**Adjustment:** ${entry.reviewAdjustment}`)
    }
    return lines.join('\n')
  })

  return {
    contentType: 'text/markdown; charset=utf-8',
    filename: `diaries-${date}.md`,
    body: `# Trade basic Diary Export (${date})\n\n${sections.join('\n\n---\n\n')}\n`,
  }
}
