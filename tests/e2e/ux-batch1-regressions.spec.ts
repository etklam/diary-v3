import { randomUUID } from 'node:crypto'
import type { Locator, Page } from '@playwright/test'
import {
  cancelConfirmation,
  confirmation,
  expect,
  focusQuickTrigger,
  openQuick,
  openQuickDestination,
  selectLocale,
  signOut,
  test,
} from '../support/e2e'

const password = 'synthetic-ux-batch1-password'
const adminPassword = 'synthetic-etf-admin-password'

/** Register, sign in, and wait for the private shell before the test drives it. */
async function signIn(page: Page, returnTo = '/diaries/new') {
  const email = `ux-batch1-${randomUUID()}@example.test`
  expect((await page.request.post('/api/auth/register', { data: { email, password } })).status()).toBe(200)
  await page.goto(`/login?returnTo=${encodeURIComponent(returnTo)}`)
  await selectLocale(page, 'en')
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL(url => url.pathname === returnTo)
  await selectLocale(page, 'en')
  await expect(page.getByTestId('sign-out')).toBeAttached()
  return { email }
}

async function csrfHeaders(page: Page) {
  await page.request.get('/api/auth/me')
  const token = (await page.context().cookies()).find(cookie => cookie.name === 'csrf-token')?.value
  expect(token).toBeTruthy()
  return { 'x-csrf-token': token! }
}

/** The account timezone note only renders once the composer has confirmed the account. */
async function waitForComposerAccount(page: Page, dialog: Locator) {
  await openQuickDestination(page)
  await expect(dialog.getByText(/Dates use your account timezone:/)).toBeVisible()
}

const quoteAsOf = new Date(Date.now() - 3_600_000).toISOString()
const ledgerFixture = {
  holdings: [
    { symbol: 'AAA', quantity: '2', avgCost: '50', totalCost: '100' },
    { symbol: 'BBB', quantity: '1', avgCost: '50', totalCost: '50' },
    { symbol: 'CCC', quantity: '3', avgCost: '10', totalCost: '30' },
  ],
  exposure: { status: 'failed', error: { code: 'SYS_INTERNAL_ERROR', requestId: 'synthetic-exposure' } },
  recent: { trades: [] },
  asOf: '2026-09-05T12:00:00.000Z',
}
const overviewFixture = {
  valuation: {
    status: 'ready',
    data: {
      holdings: [
        { symbol: 'AAA', quantity: 2, avgCost: 50, totalCost: 100, price: 60, quoteAsOf },
        { symbol: 'BBB', quantity: 1, avgCost: 50, totalCost: 50, price: 40, quoteAsOf },
      ],
      valuation: {
        totalHoldings: 3,
        totalCost: 180,
        currentMarketValue: 160,
        unrealizedAmount: -20,
        unrealizedPct: -11.11111111111111,
        totalDayChange: null,
        totalDayChangePercent: null,
        largestPositionPct: 75,
        top3ConcentrationPct: 100,
        activePositionCount: 3,
        concentrationWarning: false,
        largestPositionSymbol: 'AAA',
        pricedPositionCount: 2,
        unpricedPositionCount: 1,
        pricedCostBasis: 150,
        unpricedCostBasis: 30,
        quoteCoveragePct: 83.33333333333334,
        valuationAsOf: '2026-09-05T12:00:00.000Z',
        staleQuoteCount: 0,
        valuationStatus: 'partial',
        unsupportedMetrics: ['ytdReturn', 'realCashPercentage', 'sectorConcentration'],
      },
      quoteErrors: ['CCC'],
      marketState: 'REGULAR',
    },
  },
  attention: { status: 'failed', error: { code: 'SYS_INTERNAL_ERROR', requestId: 'synthetic-attention' } },
}

const adminVersions = {
  parser: '13f-xml-v1',
  resolver: '13f-amendments-v1',
  securityMapping: 'exact-identifiers-v1',
  analytics: 'guru-portfolio-analytics-v1',
  consensus: 'guru-consensus-v1',
  analysisContext: 'guru-analysis-context-v1',
  analysisSchema: 'guru-analysis-v1',
}
const adminQueues = {
  filingsPending: 1,
  filingsPartial: 1,
  filingsError: 2,
  snapshotRebuildsPending: 0,
  analyticsEventsPending: 1,
  analyticsEventsFailed: 1,
  consensusRebuildsPending: 0,
  mappingRefreshJobsPending: 0,
  unresolvedMappings: 3,
  ambiguousMappings: 1,
  partialQuarters: 1,
  errorQuarters: 0,
  analysisQueued: 1,
  analysisRunning: 0,
  analysisFailed: 1,
  analysisInvalidated: 2,
}
const adminManager = {
  guruId: '7',
  managerId: '9',
  slug: 'synthetic-guru',
  name: 'Warren Buffett',
  managerName: 'Berkshire Hathaway',
  cik: '0001067983',
  active: true,
  discovery: {
    status: 'ERROR',
    lastCheckAt: '2026-08-20T08:00:00.000Z',
    lastSuccessAt: '2026-08-13T08:00:00.000Z',
    nextCheckAt: '2026-08-21T08:00:00.000Z',
    lastErrorCode: 'SEC_UPSTREAM_RATE_LIMITED',
    leaseHeld: false,
  },
  filings: { total: 4, pending: 1, downloaded: 0, parsed: 0, partial: 1, ready: 1, error: 1, superseded: 0 },
  latestFiling: {
    id: '21',
    accession: '0001067983-26-000002',
    form: '13F-HR/A',
    periodEnd: '2026-06-30',
    filedAt: '2026-08-14T20:00:00.000Z',
    status: 'PARTIAL',
    errorCode: 'SEC_13F_INFORMATION_TABLE_MISSING',
  },
  quarters: { ready: 2, partial: 1, error: 0 },
  mappingCoveragePercent: '96.50000000',
  analysis: { queued: 1, running: 0, succeeded: 3, failed: 1, invalidated: 2 },
}

test('#1 destructive buttons and compact row controls use shared roles', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page, '/stocks/alerts')
  const headers = await csrfHeaders(page)
  expect(
    (
      await page.request.post('/api/stocks/alerts', {
        headers,
        data: { symbol: 'AAPL', type: 'PRICE_ABOVE', threshold: '100', message: 'Synthetic threshold' },
      })
    ).status(),
  ).toBe(200)
  await page.goto('/stocks/alerts')
  await selectLocale(page, 'en')
  const reminder = page.getByTestId('price-reminder').filter({ hasText: 'AAPL' })
  const remove = reminder.getByRole('button', { name: 'Delete reminder', exact: true })
  await expect(remove).toHaveClass(/danger-button/)
  await remove.click()
  const confirm = confirmation(page)
  await expect(confirm.getByRole('heading', { name: 'Delete this price reminder?', exact: true })).toBeVisible()
  await expect(confirm.getByRole('button', { name: 'Delete reminder', exact: true })).toHaveClass(/danger-button/)
  await cancelConfirmation(page)
  await expect(reminder).toHaveCount(1)

  const plan = await page.request.post('/api/trade-plans', {
    headers,
    data: { symbol: 'AAPL', setupType: 'Synthetic setup' },
  })
  expect(plan.status()).toBe(200)
  const planId = ((await plan.json()) as { id: string }).id
  await page.goto(`/trade-plans/${planId}`)
  await expect(page.getByRole('button', { name: 'Delete trade plan', exact: true })).toHaveClass(/danger-button/)

  expect(
    (
      await page.request.post('/api/auth/login', { data: { email: 'etf-admin@example.test', password: adminPassword } })
    ).status(),
  ).toBe(200)
  await page.route('**/api/admin/institutional/overview', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          scheduler: {
            nextAllowedAt: '2026-08-20T09:00:01.000Z',
            lastRequestAt: '2026-08-20T08:59:59.000Z',
            requestCount: '4821',
            failureCount: '3',
          },
          queues: adminQueues,
          versions: adminVersions,
          managers: [adminManager],
        },
      }),
    }),
  )
  await page.route('**/api/admin/institutional/filings?*', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        data: [
          {
            id: '21',
            managerId: '9',
            guruId: '7',
            accession: '0001067983-26-000002',
            form: '13F-HR/A',
            filingDate: '2026-08-14',
            filedAt: '2026-08-14T20:00:00.000Z',
            periodEnd: '2026-06-30',
            status: 'PARTIAL',
            isAmendment: true,
            amendmentNumber: 1,
            amendmentType: 'RESTATEMENT',
            errorCode: 'SEC_13F_INFORMATION_TABLE_MISSING',
          },
        ],
        pagination: { limit: 20, offset: 0, total: 1 },
      }),
    }),
  )
  await page.goto('/admin/institutional')
  await selectLocale(page, 'en')
  const inspect = page
    .getByRole('row', { name: /Warren Buffett/ })
    .getByRole('button', { name: 'Inspect filings', exact: true })
  await expect(inspect).toHaveClass(/quiet-button/)
  await expect(inspect).toHaveClass(/button-compact/)
})

test('#2 closing Quick Diary flushes a local draft before closing', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page, '/stocks')
  const dialog = page.locator('dialog.capture-dialog')
  const content = dialog.getByRole('textbox', { name: 'Content', exact: true })
  const typed = `Draft typed just before closing ${randomUUID()}`

  await openQuick(page)
  await expect(dialog).toBeVisible()
  await waitForComposerAccount(page, dialog)
  await content.fill(typed)
  // Close is the next interaction; the draft must already be on the device.
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(page.locator('.quick-draft-toast')).toHaveText('Quick diary draft saved on this device.')
  await expect(page.getByTestId('quick-entry')).toBeFocused()

  await openQuick(page)
  await expect(dialog).toBeVisible()
  await waitForComposerAccount(page, dialog)
  const restore = dialog.getByRole('button', { name: 'Restore saved draft', exact: true })
  await expect(restore).toBeVisible()
  await restore.click()
  await expect(content).toHaveValue(typed)
})

test('#2 closing Quick Diary asks before discarding text typed over a stored draft', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page, '/stocks')
  const dialog = page.locator('dialog.capture-dialog')
  const content = dialog.getByRole('textbox', { name: 'Content', exact: true })
  const stored = `Stored draft ${randomUUID()}`

  await openQuick(page)
  await expect(dialog).toBeVisible()
  await waitForComposerAccount(page, dialog)
  await content.fill(stored)
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(page.locator('.quick-draft-toast')).toHaveText('Quick diary draft saved on this device.')

  await openQuick(page)
  await expect(dialog).toBeVisible()
  await waitForComposerAccount(page, dialog)
  await expect(dialog.getByRole('button', { name: 'Restore saved draft', exact: true })).toBeVisible()

  // Ignore the restore banner and type. Autosave is paused to protect the
  // stored draft, so Close must not drop this writing silently.
  const typed = `Typed over stored draft ${randomUUID()}`
  await content.fill(typed)
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  const confirm = confirmation(page)
  await expect(confirm.getByRole('heading', { name: 'Close without saving local draft?', exact: true })).toBeVisible()
  await confirm.getByRole('button', { name: 'Keep writing', exact: true }).click()
  await expect(confirm).toBeHidden()
  await expect(dialog).toBeVisible()
  await expect(content).toHaveValue(typed)
})

test('#2 closing Quick Diary asks first when local storage rejects the draft', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page, '/stocks')
  await page.evaluate(() => {
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = function setItem(key: string, value: string) {
      if (key.startsWith('diary-quick-draft:'))
        throw new DOMException('Synthetic quota exhaustion', 'QuotaExceededError')
      return original.call(this, key, value)
    }
  })
  const dialog = page.locator('dialog.capture-dialog')
  const content = dialog.getByRole('textbox', { name: 'Content', exact: true })
  await openQuick(page)
  await expect(dialog).toBeVisible()
  await waitForComposerAccount(page, dialog)
  const typed = `Keep this writing when storage fails ${randomUUID()}`
  await content.fill(typed)
  await expect(
    dialog.getByText('Device storage is unavailable. Keep this window open or copy your writing.', { exact: true }),
  ).toBeVisible()
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  const confirm = confirmation(page)
  await expect(confirm.getByRole('heading', { name: 'Close without saving local draft?', exact: true })).toBeVisible()
  await confirm.getByRole('button', { name: 'Keep writing', exact: true }).click()
  await expect(confirm).toBeHidden()
  await expect(dialog).toBeVisible()
  await expect(content).toHaveValue(typed)
})

test('#3 Quick Diary seeds company context only from a stock detail route', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page, '/stocks/NVDA')
  const dialog = page.locator('dialog.capture-dialog')

  await openQuick(page)
  await expect(dialog.getByText(/Recording from NVDA company research\./)).toBeVisible()
  const clear = dialog.getByRole('button', { name: 'Clear symbol context', exact: true })
  await expect(clear).toBeVisible()
  await clear.click()
  await expect(dialog.getByText(/Recording from NVDA company research\./)).toHaveCount(0)
  await expect(clear).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(dialog).toBeHidden()

  for (const path of ['/stocks/watchlist', '/stocks/alerts']) {
    await page.goto(path)
    await selectLocale(page, 'en')
    await focusQuickTrigger(page)
    await page.keyboard.press('Control+j')
    await expect(dialog).toBeVisible()
    await expect(dialog.getByText(/Recording from/)).toHaveCount(0)
    await expect(dialog.getByRole('button', { name: 'Clear symbol context', exact: true })).toHaveCount(0)
    await dialog.getByRole('button', { name: 'Close', exact: true }).click()
    await expect(dialog).toBeHidden()
  }
})

test('#4 calendar keeps its grid mounted while a month refresh is pending', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page, '/calendar')
  const grid = page.locator('.calendar-grid')
  const month = page.locator('.calendar-month')
  await expect(grid).toBeVisible()
  await expect(month).not.toHaveAttribute('aria-busy', 'true')

  let release!: () => void
  const gate = new Promise<void>(resolve => {
    release = resolve
  })
  await page.route('**/api/diaries/activity?*', async route => {
    await gate
    try {
      await route.continue()
    } catch {
      /* the page may have navigated while the request was held */
    }
  })
  await page.getByRole('button', { name: 'Next month', exact: true }).click()
  await expect(month).toHaveAttribute('aria-busy', 'true')
  await expect(page.getByText('Updating month; showing the last confirmed calendar.', { exact: true })).toBeVisible()
  await expect(grid).toBeVisible()
  expect(await grid.locator('[data-date]').count()).toBeGreaterThan(0)
  release()
  await expect(month).not.toHaveAttribute('aria-busy', 'true')
  await expect(grid).toBeVisible()
})

test('#4 company quote keeps the last confirmed price while refreshing', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/stocks/SPY')
  await selectLocale(page, 'en')
  const price = page.getByTestId('market-price')
  await expect(price).toHaveText('110.00')

  let release!: () => void
  const gate = new Promise<void>(resolve => {
    release = resolve
  })
  await page.route('**/api/market/quote/SPY?*', async route => {
    await gate
    try {
      await route.continue()
    } catch {
      /* the page may have navigated while the request was held */
    }
  })
  const refresh = page.getByRole('button', { name: /^Refresh quote/ })
  await refresh.click()
  await expect(refresh).toHaveClass(/is-pending/)
  await expect(refresh).toHaveText(/^Refresh quote/)
  await expect(page.locator('#market-quote')).toHaveAttribute('aria-busy', 'true')
  await expect(page.getByText('Updating; showing the last confirmed data.', { exact: true })).toBeVisible()
  await expect(price).toBeVisible()
  await expect(price).toHaveText('110.00')
  release()
  await expect(refresh).not.toHaveClass(/is-pending/)
  await expect(price).toHaveText('110.00')
})

test('#4 trade plans keep prior results during a filter reload and clear on sign-out', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page, '/trade-plans')
  const headers = await csrfHeaders(page)
  expect(
    (
      await page.request.post('/api/trade-plans', {
        headers,
        data: { symbol: 'AAPL', setupType: 'Synthetic setup' },
      })
    ).status(),
  ).toBe(200)
  await page.reload()
  await selectLocale(page, 'en')
  const plan = page.getByRole('link', { name: 'AAPL · Synthetic setup', exact: true })
  await expect(plan).toBeVisible()
  const refreshing = page.getByText('Updating trade plans; showing the last confirmed results.', { exact: true })

  let release: (() => void) | null = null
  let hold = false
  let heldCount = 0
  await page.route('**/api/trade-plans**', async route => {
    if (new URL(route.request().url()).pathname !== '/api/trade-plans' || route.request().method() !== 'GET')
      return route.fallback()
    if (hold) {
      heldCount += 1
      await new Promise<void>(resolve => (release = resolve))
    }
    try {
      await route.continue()
    } catch {
      /* the page may have navigated while the request was held */
    }
  })

  hold = true
  await page.getByRole('combobox', { name: 'Sort', exact: true }).selectOption('symbol-asc')
  await page.getByRole('button', { name: 'Apply filters', exact: true }).click()
  await expect.poll(() => heldCount).toBe(1)
  await expect(refreshing).toBeVisible()
  await expect(plan).toBeVisible()
  expect(await page.locator('div[aria-busy="true"]').count()).toBeGreaterThan(0)
  release!()
  await expect(refreshing).toBeHidden()
  await expect(plan).toBeVisible()

  // A second reload is still in flight when the session ends; the previous
  // results must not survive the identity change.
  hold = true
  await page.getByRole('combobox', { name: 'Sort', exact: true }).selectOption('createdAt-desc')
  await page.getByRole('button', { name: 'Apply filters', exact: true }).click()
  await expect.poll(() => heldCount).toBe(2)
  await expect(refreshing).toBeVisible()
  await expect(plan).toBeVisible()
  await signOut(page)
  await expect(plan).toHaveCount(0)
  release!()
})

test('#4 performance keeps prior results during a filter reload and clears on sign-out', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page, '/strategy-performance')
  const headers = await csrfHeaders(page)
  expect(
    (
      await page.request.post('/api/diaries', {
        headers,
        data: {
          title: 'Synthetic performance source',
          content: 'Synthetic performance source body',
          date: '2026-01-01',
          transactions: [
            { symbol: 'AAPL', type: 'BUY', quantity: '2', price: '100', tradeDate: '2026-01-01T00:00:00Z' },
            { symbol: 'AAPL', type: 'SELL', quantity: '1', price: '120', tradeDate: '2026-01-31T00:00:00Z' },
            { symbol: 'AAPL', type: 'SELL', quantity: '1', price: '90', tradeDate: '2026-04-01T00:00:00Z' },
          ],
        },
      })
    ).status(),
  ).toBe(201)
  await page.reload()
  await selectLocale(page, 'en')
  const pnl = page.getByTestId('performance-totalRealizedPnL')
  await expect(pnl).toHaveText('+10.00')
  const refreshing = page.getByText('Updating performance; showing the last confirmed results.', { exact: true })

  let release: (() => void) | null = null
  let hold = false
  let heldCount = 0
  await page.route('**/api/stats/performance**', async route => {
    if (new URL(route.request().url()).pathname !== '/api/stats/performance') return route.fallback()
    if (hold) {
      heldCount += 1
      await new Promise<void>(resolve => (release = resolve))
    }
    try {
      await route.continue()
    } catch {
      /* the page may have navigated while the request was held */
    }
  })

  hold = true
  await page.getByRole('combobox', { name: 'Group by', exact: true }).selectOption('quarter')
  await page.getByRole('button', { name: 'Apply filters', exact: true }).click()
  await expect.poll(() => heldCount).toBe(1)
  await expect(refreshing).toBeVisible()
  await expect(pnl).toHaveText('+10.00')
  expect(await page.locator('div[aria-busy="true"]').count()).toBeGreaterThan(0)
  release!()
  await expect(refreshing).toBeHidden()
  await expect(pnl).toHaveText('+10.00')

  hold = true
  await page.getByRole('combobox', { name: 'Group by', exact: true }).selectOption('year')
  await page.getByRole('button', { name: 'Apply filters', exact: true }).click()
  await expect.poll(() => heldCount).toBe(2)
  await expect(refreshing).toBeVisible()
  await expect(pnl).toHaveText('+10.00')
  await signOut(page)
  await expect(pnl).toHaveCount(0)
  release!()
})

test('#5 foreground reminders report a failed dismissal and link triggered prices', async ({ page, context }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const email = `ux-batch1-foreground-${randomUUID()}@example.test`
  expect((await page.request.post('/api/auth/register', { data: { email, password } })).status()).toBe(200)
  await page.goto('/login?returnTo=%2Fdiaries%2Fnew')
  await selectLocale(page, 'en')
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  const connected = page.waitForEvent('websocket', socket => socket.url().includes('/socket.io/'))
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page).toHaveURL(/\/diaries\/new$/)
  await selectLocale(page, 'en')
  await connected
  const headers = { 'x-csrf-token': (await context.cookies()).find(cookie => cookie.name === 'csrf-token')!.value }
  expect(
    (
      await page.request.post('/api/diaries', {
        headers,
        data: {
          title: 'Synthetic due reminder',
          content: 'Synthetic due reminder content',
          date: '2026-03-02',
          alerts: [{ message: 'Synthetic due reminder', triggerAt: '2020-01-01T00:00:00Z' }],
        },
      })
    ).status(),
  ).toBe(201)
  expect(
    (
      await page.request.post('/api/stocks/alerts', {
        headers,
        data: { symbol: 'FOREGROUND', type: 'PRICE_ABOVE', threshold: '100', message: 'Synthetic price trigger' },
      })
    ).status(),
  ).toBe(200)
  await page.reload()

  const due = page.getByRole('complementary', { name: 'Due reminders', exact: true })
  await expect(due.getByRole('status')).toHaveText('Due reminders: 1', { timeout: 12_000 })
  await due.locator('summary').click()
  await page.route('**/api/alerts/*/dismiss', route =>
    route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ data: { code: 'SYS_INTERNAL_ERROR', requestId: 'ux-dismiss' } }),
    }),
  )
  await due.getByRole('button', { name: 'Dismiss', exact: true }).click()
  await expect(due.getByRole('alert')).toHaveText('Could not update this reminder. Try again.')

  const price = page.getByRole('complementary', { name: 'Triggered price alerts', exact: true })
  await expect(price.getByRole('status')).toHaveText('Triggered price alerts: 1', { timeout: 12_000 })
  await price.locator('summary').click()
  await expect(price.getByRole('link', { name: 'FOREGROUND', exact: true })).toHaveAttribute(
    'href',
    '/stocks/FOREGROUND',
  )
  await expect(price.getByTestId('capture-entry-FOREGROUND')).toBeVisible()
})

test('#6 holdings sort, filter, returns, weights and the compact mobile column', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page, '/stocks')
  await page.route('**/api/portfolio/ledger', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ledgerFixture) }),
  )
  await page.route('**/api/portfolio/overview', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(overviewFixture) }),
  )
  await page.goto('/stocks')
  await selectLocale(page, 'en')
  const table = page.getByRole('table', { name: 'Holdings', exact: true })
  await expect(table).toBeVisible()
  const symbols = () =>
    table
      .locator('tbody tr')
      .evaluateAll(rows => rows.map(row => row.querySelector('th a[href^="/stocks/"]')?.textContent ?? ''))
  expect(await symbols()).toEqual(['AAA', 'BBB', 'CCC'])

  // Return % and weight are priced-position figures; an unpriced row keeps em dashes.
  const aaa = table.getByRole('row').filter({ hasText: 'AAA' })
  const bbb = table.getByRole('row').filter({ hasText: 'BBB' })
  const ccc = table.getByRole('row').filter({ hasText: 'CCC' })
  await expect(aaa.getByRole('cell').nth(5)).toHaveText('+20.00')
  await expect(aaa.getByRole('cell').nth(6)).toHaveText('+20.00%')
  await expect(aaa.getByRole('cell').nth(7)).toHaveText('75.00%')
  await expect(aaa.getByRole('cell').nth(7)).toHaveAttribute('aria-describedby', 'holdings-weight-caveat')
  await expect(bbb.getByRole('cell').nth(5)).toHaveText('-10.00')
  await expect(bbb.getByRole('cell').nth(6)).toHaveText('-20.00%')
  await expect(bbb.getByRole('cell').nth(7)).toHaveText('25.00%')
  await expect(ccc.getByRole('cell').nth(5)).toHaveText('—')
  await expect(ccc.getByRole('cell').nth(6)).toHaveText('—')
  await expect(ccc.getByRole('cell').nth(7)).toHaveText('—')
  await expect(page.locator('#holdings-weight-caveat')).toBeVisible()
  await expect(page.locator('#holdings-weight-caveat')).toContainText(
    'Weights divide each priced position by total priced market value',
  )

  const returnHeader = table.getByRole('columnheader', { name: 'Return %', exact: true })
  await table.getByRole('button', { name: 'Return %', exact: true }).click()
  await expect(returnHeader).toHaveAttribute('aria-sort', 'descending')
  expect(await symbols()).toEqual(['AAA', 'BBB', 'CCC'])
  await table.getByRole('button', { name: 'Return %', exact: true }).click()
  await expect(returnHeader).toHaveAttribute('aria-sort', 'ascending')
  expect(await symbols()).toEqual(['BBB', 'AAA', 'CCC'])

  const filter = page.getByLabel('Filter symbols', { exact: true })
  await filter.fill('bb')
  expect(await symbols()).toEqual(['BBB'])
  await filter.fill('zzz')
  await expect(page.getByText('No holdings match this symbol filter.', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Clear filter', exact: true }).click()
  await expect(filter).toHaveValue('')
  expect(await symbols()).toEqual(['BBB', 'AAA', 'CCC'])

  // 390px: the symbol column sticks while the wide table scrolls inside its own box.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await selectLocale(page, 'en')
  await expect(table).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect(
    await table
      .getByRole('columnheader')
      .first()
      .evaluate(element => getComputedStyle(element).position),
  ).toBe('sticky')
  await expect(table.locator('.holdings-record-label').first()).toBeHidden()
})

test('#4 signed-out visitors get a sign-in link on calendar, trade plans and performance', async ({ page }) => {
  await page.context().clearCookies()
  for (const [path, returnTo] of [
    ['/trade-plans', '%2Ftrade-plans'],
    ['/strategy-performance', '%2Fstrategy-performance'],
    ['/calendar', '%2Fcalendar'],
  ] as const) {
    await page.goto(path)
    await selectLocale(page, 'en')
    await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toHaveAttribute(
      'href',
      `/login?returnTo=${returnTo}`,
    )
  }
})
