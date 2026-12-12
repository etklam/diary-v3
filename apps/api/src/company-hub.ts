import { type ErrorCode } from '@diary/contracts'
import { companyHubResponseSchema } from '@diary/contracts/company-hub'
import { stockSymbolSchema } from '@diary/contracts/watchlist'
import { calendarDateInTimezone } from '@diary/domain'
import { concentration } from '@diary/domain/portfolio'
import {
  stocks,
  stockWatchlists,
  investmentTheses,
  thesisReviews,
  stockTimelineRecords,
  transactions,
  tradePlans,
  priceAlerts,
  users,
  type Database,
} from '@diary/db'
import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import type { Hono } from 'hono'
import type { z } from 'zod'
import type { AppEnv } from './app-context.js'
import { fail as apiFail, validationError as apiValidationError } from './app-context.js'
import type { createMarketData } from './market-data/index.js'
import { getHoldings } from './ledger.js'
import { serializeThesis, serializeThesisReview } from './investment-thesis.js'
import { readAuthorizedStockNotePreview } from './stock-note-read.js'

export function registerCompanyHubRoute(
  app: Hono<AppEnv>,
  dependencies: {
    db: Database
    now: () => Date
    market: ReturnType<typeof createMarketData>
    fail?: (status: number, code: ErrorCode, message: string) => never
    validationError?: (error: z.ZodError) => never
  },
) {
  const { db, now, market, fail = apiFail, validationError = apiValidationError } = dependencies
  app.get('/api/stocks/:symbol/hub', async c => {
    c.header('Cache-Control', 'no-store')
    const user = c.get('user')
    if (!user) return fail(401, 'AUTH_UNAUTHORIZED', 'Authentication required')
    const parsed = stockSymbolSchema.safeParse(c.req.param('symbol'))
    if (!parsed.success) return validationError(parsed.error)
    const symbol = parsed.data,
      userId = BigInt(user.id)
    // Provider errors affect valuation only; owner data uses one coherent snapshot.
    const quotePromise = market
      .quote(symbol, false, c.req.raw.signal)
      .then(read => (read.data.regularMarketPrice >= 0 ? read : null))
      .catch(() => null)
    const snapshot = await db.transaction(
      async tx => {
        // Overlay dates are calendar days, so they follow the same account
        // timezone as diary dates and ledger rendering instead of UTC midnight.
        const [account] = await tx.select({ timezone: users.timezone }).from(users).where(eq(users.id, userId))
        const timezone = account?.timezone ?? 'UTC'
        const [stock] = await tx.select().from(stocks).where(eq(stocks.symbol, symbol))
        const holdings = (await getHoldings(tx, userId)).map(row => ({
          symbol: row.symbol,
          quantity: Number(row.quantity),
          avgCost: Number(row.avgCost),
          totalCost: Number(row.totalCost),
        }))
        const holding = holdings.find(row => row.symbol === symbol)
        const history = await tx.execute(
          sql`select exists(select 1 from transactions where user_id=${userId} and symbol=${symbol}) as present`,
        )
        const watch = stock
          ? (
              await tx
                .select()
                .from(stockWatchlists)
                .where(and(eq(stockWatchlists.userId, userId), eq(stockWatchlists.stockId, stock.id)))
            )[0]
          : null
        const thesis = stock
          ? (
              await tx
                .select()
                .from(investmentTheses)
                .where(and(eq(investmentTheses.userId, userId), eq(investmentTheses.stockId, stock.id)))
            )[0]
          : null
        const reviews = thesis
          ? (
              await tx
                .select()
                .from(thesisReviews)
                .where(and(eq(thesisReviews.userId, userId), eq(thesisReviews.thesisId, thesis.id)))
                .orderBy(desc(thesisReviews.reviewedAt), desc(thesisReviews.id))
                .limit(10)
            ).map(serializeThesisReview)
          : []
        const noteRead = await readAuthorizedStockNotePreview(tx, {
          viewerId: userId,
          limit: 10,
          stock: stock ?? null,
        })
        const notes = noteRead.rows
        const evidence = stock
          ? await tx
              .select()
              .from(stockTimelineRecords)
              .where(and(eq(stockTimelineRecords.userId, userId), eq(stockTimelineRecords.stockId, stock.id)))
              .orderBy(desc(stockTimelineRecords.occurredAt), desc(stockTimelineRecords.id))
              .limit(10)
          : []
        const related = await tx.execute(sql`select d.id::text as id,d.title,d.date::text as date,
        (select count(*)::int from transactions t where t.diary_id=d.id and t.user_id=${userId} and t.symbol=${symbol}) as "transactionCount",
        case when exists(select 1 from diary_stocks ds join stocks s on s.id=ds.stock_id where ds.diary_id=d.id and s.symbol=${symbol}) then 'explicit_context' else 'transaction' end as relation
        from diaries d where d.user_id=${userId} and (
          exists(select 1 from diary_stocks ds join stocks s on s.id=ds.stock_id where ds.diary_id=d.id and s.symbol=${symbol}) or
          exists(select 1 from transactions t where t.diary_id=d.id and t.user_id=${userId} and t.symbol=${symbol}))
        order by d.date desc,d.id desc limit 10`)
        // Decision-overlay projections expose metadata only; diary bodies,
        // trade notes, plan notes and alert messages never leave the database.
        const tradeRows = await tx
          .select({
            id: transactions.id,
            diaryId: transactions.diaryId,
            type: transactions.type,
            quantity: transactions.quantity,
            price: transactions.price,
            tradeDate: transactions.tradeDate,
          })
          .from(transactions)
          .where(and(eq(transactions.userId, userId), eq(transactions.symbol, symbol)))
          .orderBy(desc(transactions.tradeDate), desc(transactions.id))
          .limit(200)
        const tradePlanRows = await tx
          .select({
            id: tradePlans.id,
            status: tradePlans.status,
            setupType: tradePlans.setupType,
            entryPrice: tradePlans.entryPrice,
            entryZoneLow: tradePlans.entryZoneLow,
            entryZoneHigh: tradePlans.entryZoneHigh,
            stopLoss: tradePlans.stopLoss,
            targetPrice: tradePlans.targetPrice,
          })
          .from(tradePlans)
          .where(
            and(
              eq(tradePlans.userId, userId),
              eq(tradePlans.symbol, symbol),
              inArray(tradePlans.status, ['active', 'draft']),
            ),
          )
          .orderBy(desc(tradePlans.updatedAt), desc(tradePlans.id))
          .limit(20)
        const priceAlertRows = await tx
          .select({
            id: priceAlerts.id,
            type: priceAlerts.type,
            threshold: priceAlerts.threshold,
            movingAverageDirection: priceAlerts.movingAverageDirection,
            isTriggered: priceAlerts.isTriggered,
          })
          .from(priceAlerts)
          .where(and(eq(priceAlerts.userId, userId), eq(priceAlerts.symbol, symbol)))
          .orderBy(desc(priceAlerts.createdAt), desc(priceAlerts.id))
          .limit(50)
        return {
          company: {
            id: stock?.id.toString() ?? null,
            symbol,
            name: stock?.name ?? null,
            currency: stock?.currency ?? null,
            watchStatus: watch?.status ?? null,
          },
          position: {
            state: holding
              ? 'held'
              : history.rows[0]?.present
                ? 'closed'
                : watch?.status === 'WATCHING'
                  ? 'research_only'
                  : 'untracked',
            quantity: holding?.quantity ?? 0,
            averageCost: holding?.avgCost ?? null,
            totalCost: holding?.totalCost ?? 0,
            concentrationPct: holding ? (concentration(holdings, { basis: 'cost_basis' }).get(symbol) ?? null) : null,
            concentrationBasis: holding ? 'cost_basis' : 'unavailable',
          },
          thesis: thesis ? serializeThesis(thesis, symbol, now()) : null,
          latestReview: reviews[0] ?? null,
          reviews,
          notes: notes.map(({ note, authorName }) => ({
            id: String(note.id),
            title: note.title,
            content: note.content,
            date: note.date.toISOString(),
            createdVia: note.createdVia,
            createdByLabel: note.createdByLabel,
            source: note.userId === userId ? 'owner' : 'partner',
            sourceName: note.userId === userId ? null : authorName || 'Partner',
          })),
          evidence: evidence.map(row => ({
            id: String(row.id),
            summary: row.summary,
            sourceType: row.sourceType,
            sourceTitle: row.sourceTitle,
            sourceUrl: row.sourceUrl,
            occurredAt: row.occurredAt.toISOString(),
            createdByLabel: row.createdByLabel,
          })),
          relatedDiaries: related.rows,
          trades: tradeRows.map(row => ({
            id: String(row.id),
            diaryId: row.diaryId === null ? null : String(row.diaryId),
            type: row.type,
            quantity: row.quantity,
            price: row.price,
            tradeDate: calendarDateInTimezone(row.tradeDate, timezone),
          })),
          tradePlans: tradePlanRows.map(row => ({
            id: String(row.id),
            status: row.status,
            setupType: row.setupType,
            entryPrice: row.entryPrice,
            entryZoneLow: row.entryZoneLow,
            entryZoneHigh: row.entryZoneHigh,
            stopLoss: row.stopLoss,
            targetPrice: row.targetPrice,
          })),
          priceAlerts: priceAlertRows.map(row => ({
            id: String(row.id),
            type: row.type,
            threshold: row.threshold,
            movingAverageDirection: row.movingAverageDirection,
            isTriggered: row.isTriggered,
          })),
        }
      },
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    )
    const quoteRead = await quotePromise
    const quote = quoteRead?.data ?? null
    return c.json(
      companyHubResponseSchema.parse({
        ...snapshot,
        company: { ...snapshot.company, currency: quote?.currency ?? snapshot.company.currency },
        position: {
          ...snapshot.position,
          price: quote?.regularMarketPrice ?? null,
          marketValue:
            snapshot.position.state === 'held' && quote ? snapshot.position.quantity * quote.regularMarketPrice : null,
          quoteStatus: quote ? 'priced' : 'missing',
          quoteAsOf: quote?.lastUpdateTime ?? null,
          source: quoteRead?.source ?? null,
          fetchedAt: quoteRead?.fetchedAt ?? null,
        },
      }),
    )
  })
}
