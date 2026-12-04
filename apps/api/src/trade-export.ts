import { transactions, type Database } from '@diary/db'
import { replayLedger, roundDecimalString } from '@diary/domain/ledger'
import { and, asc, eq, sql } from 'drizzle-orm'
import { readUserLedger } from './ledger.js'
import { ExportTooLargeError, MAX_EXPORT_BYTES } from './export-guard.js'

async function assertExportFits(db: Database, where: ReturnType<typeof and> | ReturnType<typeof eq>) {
  const [size] = await db
    .select({
      bytes: sql<bigint>`coalesce(sum(
        coalesce(octet_length(${transactions.notes}), 0)
        + octet_length(${transactions.symbol})
        + coalesce(octet_length(${transactions.strategy}), 0)
        + coalesce(octet_length(${transactions.emotion}), 0)
      ), 0)::bigint`,
    })
    .from(transactions)
    .where(where)
  const estimated = Number(size?.bytes ?? 0)
  if (!Number.isFinite(estimated) || estimated > MAX_EXPORT_BYTES) throw new ExportTooLargeError()
}

function csvField(value: string) {
  return /[,"\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value
}

function safeSpreadsheetText(value: string) {
  return /^[\s]*[=+\-@]|^[\t\r\n]/.test(value) ? `'${value}` : value
}

export async function exportClosedTrades(db: Database, userId: bigint, symbol?: string) {
  await assertExportFits(
    db,
    symbol ? and(eq(transactions.userId, userId), eq(transactions.symbol, symbol)) : eq(transactions.userId, userId),
  )
  const rows = await readUserLedger(db, userId)
  const { closedTrades } = replayLedger(
    rows
      .filter(row => !symbol || row.symbol === symbol)
      .map(row => ({
        id: row.id.toString(),
        order: row.id,
        symbol: row.symbol,
        type: row.type,
        quantity: row.quantity,
        price: row.price,
        tradeDate: row.tradeDate,
      })),
  )
  return [
    'symbol,sellDate,sellQuantity,sellPrice,avgCostBasis,realizedPnL,realizedPnLPct',
    ...closedTrades.map(trade =>
      [
        // Spreadsheet formula prefixes are text, even when a legacy symbol contains them.
        /^[\s]*[=+\-@]|^[\t\r\n]/.test(trade.symbol) ? `'${trade.symbol}` : trade.symbol,
        trade.sellDate.toISOString().slice(0, 10),
        trade.sellQuantity,
        trade.sellPrice,
        trade.avgCostBasis,
        roundDecimalString(trade.realizedPnL, 2),
        roundDecimalString(trade.realizedPnLPct, 2),
      ]
        .map(csvField)
        .join(','),
    ),
  ].join('\n')
}

export function tradeExportFilename(now: Date, symbol?: string) {
  // Keep a safe ASCII attachment name; the CSV retains the exact Unicode symbol.
  const suffix = symbol ? `-${symbol.replace(/[^A-Z0-9._-]/g, '_')}` : ''
  return `trades${suffix}-${now.toISOString().slice(0, 10)}.csv`
}

export async function exportAllTrades(db: Database, userId: bigint, symbol?: string) {
  const where = symbol
    ? and(eq(transactions.userId, userId), eq(transactions.symbol, symbol))
    : eq(transactions.userId, userId)
  await assertExportFits(db, where)
  const rows = await db
    .select()
    .from(transactions)
    .where(where)
    .orderBy(asc(transactions.tradeDate), asc(transactions.id))

  return [
    'id,tradeDate,symbol,type,quantity,price,strategy,emotion,notes',
    ...rows.map(row =>
      [
        row.id.toString(),
        row.tradeDate.toISOString(),
        safeSpreadsheetText(row.symbol),
        row.type,
        row.quantity,
        row.price,
        safeSpreadsheetText(row.strategy ?? ''),
        safeSpreadsheetText(row.emotion ?? ''),
        safeSpreadsheetText(row.notes ?? ''),
      ]
        .map(csvField)
        .join(','),
    ),
  ].join('\n')
}

export function allTradeExportFilename(now: Date, symbol?: string) {
  const suffix = symbol ? `-${symbol.replace(/[^A-Z0-9._-]/g, '_')}` : ''
  return `all-trades${suffix}-${now.toISOString().slice(0, 10)}.csv`
}
