import { randomUUID } from 'node:crypto'
import type { Locator, Page } from '@playwright/test'
import { expect, selectLocale, selectTheme, signOut, test } from '../support/e2e'

const password = 'synthetic-ux-batch2-password'

async function signIn(page: Page, returnTo = '/diaries') {
  const email = `ux-batch2-${randomUUID()}@example.test`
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

async function createDiary(page: Page, headers: Record<string, string>, data: Record<string, unknown>) {
  const response = await page.request.post('/api/diaries', { headers, data })
  expect(response.status()).toBe(201)
  return (await response.json()) as { id: string }
}

async function expectNoHorizontalOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
}

async function openDesktopPreferences(page: Page) {
  const details = page.locator('details.desktop-preferences-disclosure')
  if ((await details.count()) === 0) return
  await details
    .first()
    .evaluate(element => {
      ;(element as HTMLDetailsElement).open = true
    })
    .catch(() => {})
}

/**
 * Chart readouts follow the crosshair, so a pointer left hovering over the plot
 * after a scroll would override a keyboard selection. Park the pointer outside
 * the plot before focusing and stepping with the keyboard.
 */
async function focusChartForKeyboard(page: Page, target: Locator) {
  await target.scrollIntoViewIfNeeded()
  await page.mouse.move(0, 0)
  await target.focus()
}

async function selectMarketColor(page: Page, value: 'standard' | 'cn' | 'cb') {
  if ((page.viewportSize()?.width ?? 1280) >= 768) {
    await openDesktopPreferences(page)
    await page.getByTestId('market-color-select').selectOption(value)
    return
  }
  const dialog = page.getByTestId('mobile-menu-dialog')
  if (!(await dialog.isVisible().catch(() => false))) await page.getByTestId('mobile-menu').click()
  await page.getByTestId('mobile-market-color-select').selectOption(value)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
}

for (const width of [1440, 390]) {
  test(`#7 market chart controls, indicators and theme stay usable at ${width}px`, async ({ page }) => {
    test.setTimeout(60_000)
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await page.goto('/stocks/AAPL')
    await selectLocale(page, 'en')

    const panel = page.getByTestId('market-chart-panel')
    const stage = page.getByTestId('market-chart-stage')
    const readout = page.getByTestId('market-chart-readout')
    await expect(stage).toBeVisible({ timeout: 20_000 })
    expect(await stage.locator('canvas').count()).toBeGreaterThan(0)
    await expect(readout).toContainText('2026-09-04')

    // Keyboard stepping moves the readout to the previous daily bar. `End`
    // pins the last bar first so pointer position cannot influence the step.
    await focusChartForKeyboard(page, stage)
    await page.keyboard.press('End')
    await expect(readout).toContainText('2026-09-04')
    await page.keyboard.press('ArrowLeft')
    await expect(readout).toContainText('2026-09-03')

    // Interval switching refetches the additive OHLCV surface.
    const weekly = page.waitForResponse(
      response => response.url().includes('/api/market/ohlcv') && response.url().includes('interval=1wk'),
    )
    await page.getByRole('button', { name: '1W', exact: true }).click()
    expect((await weekly).status()).toBe(200)
    const monthly = page.waitForResponse(
      response => response.url().includes('/api/market/ohlcv') && response.url().includes('interval=1mo'),
    )
    await page.getByRole('button', { name: '1M', exact: true }).click()
    expect((await monthly).status()).toBe(200)
    await page.getByRole('button', { name: '1D', exact: true }).click()

    // Style switching is client-side and keeps the canvas mounted.
    await page.getByRole('combobox', { name: 'Chart style', exact: true }).selectOption('heikin-ashi')
    await expect(page.getByRole('combobox', { name: 'Chart style', exact: true })).toHaveValue('heikin-ashi')
    expect(await stage.locator('canvas').count()).toBeGreaterThan(0)

    // Five years of bars feed every indicator calculation.
    const fiveYears = page.waitForResponse(
      response =>
        response.url().includes('/api/market/ohlcv') &&
        response.url().includes('range=5y') &&
        response.url().includes('interval=1d'),
    )
    await page.getByRole('combobox', { name: 'History range', exact: true }).selectOption('5y')
    expect((await fiveYears).status()).toBe(200)
    for (const name of ['SMA 20/50', 'RSI 14', 'MACD']) {
      const toggle = page.getByRole('button', { name, exact: true })
      await toggle.click()
      await expect(toggle).toHaveAttribute('aria-pressed', 'true')
    }
    await expect(readout).toContainText('RSI')
    await expect(readout).toContainText('MACD')

    // Theme and market-color preferences update the chart surface live.
    await selectTheme(page, 'dark')
    await expect(panel).toHaveAttribute('data-theme-mode', 'dark')
    await selectMarketColor(page, 'cn')
    expect(await page.evaluate(() => document.documentElement.dataset.marketColor)).toBe('cn')
    await selectMarketColor(page, 'cb')
    expect(await page.evaluate(() => document.documentElement.dataset.marketColor)).toBe('cb')

    // The closing-price disclosure remains available beneath the chart.
    const history = page.locator('.market-history-details')
    await history.locator(':scope > summary').click()
    await expect(history).toHaveJSProperty('open', true)
    await expect(history.getByRole('table')).toContainText('2026-09-04')

    await expectNoHorizontalOverflow(page)
  })
}

test('#7 strategy performance renders an interactive chart readout', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page, '/strategy-performance')
  const headers = await csrfHeaders(page)
  await createDiary(page, headers, {
    title: 'Synthetic performance source',
    content: 'Synthetic performance source body',
    date: '2026-03-20',
    transactions: [
      { symbol: 'AAPL', type: 'BUY', quantity: '1', price: '100', tradeDate: '2026-01-05T00:00:00Z' },
      { symbol: 'AAPL', type: 'SELL', quantity: '1', price: '110', tradeDate: '2026-01-20T00:00:00Z' },
      { symbol: 'AAPL', type: 'BUY', quantity: '1', price: '100', tradeDate: '2026-02-05T00:00:00Z' },
      { symbol: 'AAPL', type: 'SELL', quantity: '1', price: '105', tradeDate: '2026-02-20T00:00:00Z' },
      { symbol: 'AAPL', type: 'BUY', quantity: '1', price: '100', tradeDate: '2026-03-05T00:00:00Z' },
      { symbol: 'AAPL', type: 'SELL', quantity: '1', price: '95', tradeDate: '2026-03-20T00:00:00Z' },
    ],
  })
  await page.reload()
  await selectLocale(page, 'en')
  const readout = page.getByTestId('performance-chart-readout').first()
  await expect(readout).toBeVisible()
  await expect(readout).toContainText('2026-03')
  const wrap = page.locator('.performance-chart-wrap').first()
  await focusChartForKeyboard(page, wrap)
  await page.keyboard.press('End')
  await expect(readout).toContainText('2026-03')
  await page.keyboard.press('ArrowLeft')
  await expect(readout).toContainText('2026-02')
  await expectNoHorizontalOverflow(page)
})

for (const width of [1440, 390]) {
  test(`#8 decision overlays connect trades, diaries, plans and alerts at ${width}px`, async ({ page }) => {
    test.setTimeout(90_000)
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await signIn(page, '/stocks/AAPL')
    const headers = await csrfHeaders(page)
    const diary = await createDiary(page, headers, {
      title: 'Original AAPL decision',
      content: 'Synthetic decision body',
      date: '2026-09-03',
      stockSymbols: ['AAPL'],
      transactions: [{ symbol: 'AAPL', type: 'BUY', quantity: '1', price: '100', tradeDate: '2026-09-03T00:00:00Z' }],
    })
    expect(
      (
        await page.request.post('/api/trade-plans', { headers, data: { symbol: 'AAPL', setupType: 'Breakout' } })
      ).status(),
    ).toBe(200)
    expect(
      (
        await page.request.post('/api/stocks/alerts', {
          headers,
          data: { symbol: 'AAPL', type: 'PRICE_ABOVE', threshold: '200', message: 'Synthetic overlay alert' },
        })
      ).status(),
    ).toBe(200)

    await page.goto('/stocks/AAPL')
    await selectLocale(page, 'en')
    const overlays = page.getByTestId('market-chart-overlays')
    await expect(overlays).toBeVisible({ timeout: 20_000 })

    // Every overlay layer is an independent, keyboard-operable toggle.
    for (const name of ['Executed trades', 'Decision diaries', 'Avg cost', 'Trade plans', 'Price alerts']) {
      const toggle = overlays.getByRole('button', { name, exact: true })
      await expect(toggle).toHaveAttribute('aria-pressed', 'true')
      await toggle.click()
      await expect(toggle).toHaveAttribute('aria-pressed', 'false')
      await toggle.click()
      await expect(toggle).toHaveAttribute('aria-pressed', 'true')
    }

    // Step to the trade's bar and activate it; both decision surfaces appear.
    const stage = page.getByTestId('market-chart-stage')
    const readout = page.getByTestId('market-chart-readout')
    await focusChartForKeyboard(page, stage)
    await page.keyboard.press('End')
    await expect(readout).toContainText('2026-09-04')
    await page.keyboard.press('ArrowLeft')
    await expect(readout).toContainText('2026-09-03')
    await page.keyboard.press('Enter')

    const decisions = page.getByTestId('market-chart-decision-strip')
    await expect(decisions).toBeVisible()
    await expect(decisions.getByRole('link', { name: 'Read diary', exact: true })).toHaveAttribute(
      'href',
      `/diaries/${diary.id}`,
    )

    const action = page.getByTestId('market-chart-price-action')
    await expect(action).toBeVisible()
    await expect(action.getByRole('link', { name: 'Add price alert', exact: true })).toHaveAttribute(
      'href',
      /^\/stocks\/alerts\?symbol=AAPL&type=PRICE_(ABOVE|BELOW)&threshold=/,
    )
    await expect(action.getByRole('link', { name: 'New trade plan', exact: true })).toHaveAttribute(
      'href',
      /^\/trade-plans\/new\?symbol=AAPL&entryPrice=/,
    )
    await expectNoHorizontalOverflow(page)
  })
}

test('#8 guests see no decision overlays and never request company research', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  let hubRequests = 0
  page.on('request', request => {
    try {
      if (new URL(request.url()).pathname === '/api/stocks/AAPL/hub') hubRequests += 1
    } catch {
      /* ignore non-URL requests */
    }
  })
  await page.goto('/stocks/AAPL')
  await selectLocale(page, 'en')
  await expect(page.getByTestId('market-chart-stage')).toBeVisible({ timeout: 20_000 })
  await expect(page.getByTestId('market-chart-overlays')).toHaveCount(0)
  expect(hubRequests).toBe(0)
})

test('#9 palette caches within 60s, lists recent visits after diaries and clears on sign-out', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page, '/diaries')
  const headers = await csrfHeaders(page)
  const title = 'Palette cache diary'
  await createDiary(page, headers, { title, content: 'Synthetic cache body', date: '2026-09-01' })

  // Visiting a company route records a recent visit before the palette reads it.
  await page.goto('/stocks/AAPL')
  await selectLocale(page, 'en')
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('diary-recent-visits'))).toContain('/stocks/AAPL')

  const palette = page.getByRole('dialog', { name: 'Search', exact: true })
  await page.keyboard.press('ControlOrMeta+k')
  await expect(palette).toBeVisible()
  await expect(palette.getByRole('option').filter({ hasText: title })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(palette).toBeHidden()

  // Hold the second open's summary request; the cached list must render anyway.
  const gate: { release: () => void } = { release: () => {} }
  await page.route('**/api/diaries/summary**', async route => {
    await new Promise<void>(resolve => {
      gate.release = resolve
    })
    await route.continue().catch(() => {})
  })
  await page.keyboard.press('ControlOrMeta+k')
  await expect(palette).toBeVisible()
  await expect(palette.getByRole('option').filter({ hasText: title })).toBeVisible()
  await expect(palette.getByText('Searching…', { exact: true })).toHaveCount(0)

  // Recent visits is its own group and appears after the diary defaults.
  const headings = await palette.locator('.palette-section').allTextContents()
  const diariesIndex = headings.indexOf('Recent diaries')
  const visitsIndex = headings.indexOf('Recent visits')
  expect(diariesIndex).toBeGreaterThanOrEqual(0)
  expect(visitsIndex).toBeGreaterThan(diariesIndex)
  await expect(palette.getByRole('option').filter({ hasText: 'AAPL' })).toBeVisible()
  gate.release()
  await page.unroute('**/api/diaries/summary**')
  await page.keyboard.press('Escape')
  await expect(palette).toBeHidden()

  // A diary page renders its heading only after its own fetch resolves, so the
  // recorder has to wait for the heading instead of sampling once on arrival.
  const recentDiary = await createDiary(page, headers, {
    title: 'Recent visit diary',
    content: 'Synthetic recent visit body',
    date: '2026-09-02',
  })
  await page.goto(`/diaries/${recentDiary.id}`)
  await selectLocale(page, 'en')
  await expect(page.getByRole('heading', { name: 'Recent visit diary', exact: true })).toBeVisible()
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem('diary-recent-visits')))
    .toContain(`/diaries/${recentDiary.id}`)

  // An explicit sign-out is an identity change: device-local visits must go.
  await signOut(page)
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('diary-recent-visits'))).toBeNull()
})

test('#10 review shows original trade and plan context and the queue filters by symbol', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page, '/reviews')
  const headers = await csrfHeaders(page)
  const apple = await createDiary(page, headers, {
    title: 'Review queue apple diary',
    content: 'Synthetic review body',
    date: '2026-01-02',
    stockSymbols: ['AAPL'],
    reviewDueAt: '2020-01-01T00:00:00Z',
    transactions: [{ symbol: 'AAPL', type: 'BUY', quantity: '1', price: '100', tradeDate: '2026-01-02T00:00:00Z' }],
  })
  const planResponse = await page.request.post('/api/trade-plans', {
    headers,
    data: { symbol: 'AAPL', setupType: 'Review linked plan', diaryId: apple.id, entryPrice: '100' },
  })
  expect(planResponse.status()).toBe(200)
  const plan = (await planResponse.json()) as { id: string }
  await createDiary(page, headers, {
    title: 'Review queue tesla diary',
    content: 'Synthetic review body',
    date: '2026-01-03',
    stockSymbols: ['TSLA'],
    reviewDueAt: '2020-01-01T00:00:00Z',
  })

  await page.goto('/reviews')
  await selectLocale(page, 'en')
  await expect(page.locator('.review-symbol-link').filter({ hasText: 'AAPL' }).first()).toBeVisible()
  const items = page.getByTestId('review-queue-item')
  await expect(items).toHaveCount(2)
  const filter = page.locator('.review-queue-filter input[type="search"]')
  await filter.fill('AAPL')
  await expect(items).toHaveCount(1)
  await expect(items.first()).toContainText('Review queue apple diary')
  await filter.fill('not-a-symbol')
  await expect(items).toHaveCount(0)

  // The review page carries the linked trade and plan beside the original judgment.
  await page.goto(`/diaries/${apple.id}/review`)
  await selectLocale(page, 'en')
  const context = page.locator('.review-original [data-testid="review-original-context"]')
  await expect(context).toBeVisible()
  await expect(context).toContainText('Linked trades & plans')
  await expect(context.locator('a[href="/stocks/AAPL"]')).toBeVisible()
  await expect(context.locator(`a[href="/trade-plans/${plan.id}"]`)).toBeVisible()

  // The same surfaces remain reachable at phone width without overflow.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await selectLocale(page, 'en')
  await expect(page.locator('.review-original [data-testid="review-original-context"]')).toBeVisible()
  await expectNoHorizontalOverflow(page)
})

for (const width of [1440, 390]) {
  test(`#11 authoring shortcuts format, preview and submit at ${width}px`, async ({ page }) => {
    test.setTimeout(90_000)
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await signIn(page, '/diaries/new')
    const content = page.getByRole('textbox', { name: 'Content', exact: true })
    await content.fill('Hello 世界 42 test')
    const count = page.getByTestId('authoring-count')
    await expect(count).toHaveText('5w · 16c')

    // Bold wraps the selection without losing the text.
    await content.fill('alpha beta')
    await content.evaluate(element => {
      const textarea = element as HTMLTextAreaElement
      textarea.focus()
      textarea.setSelectionRange(0, 5)
    })
    await page.keyboard.press('ControlOrMeta+b')
    await expect(content).toHaveValue('**alpha** beta')

    // Preview toggles both ways from the writing area.
    await content.focus()
    await page.keyboard.press('ControlOrMeta+Shift+p')
    await expect(page.getByRole('region', { name: 'Markdown preview', exact: true })).toBeVisible()
    await expect(content).toHaveCount(0)
    await page.keyboard.press('ControlOrMeta+Shift+p')
    await expect(content).toBeVisible()

    // `?` outside an editable field opens the shortcut reference, Escape closes it.
    await page.getByRole('heading', { level: 1 }).first().click()
    await page.keyboard.press('?')
    const shortcuts = page.getByTestId('shortcuts-dialog')
    await expect(shortcuts).toBeVisible()
    await expect(shortcuts).toContainText('Keyboard shortcuts')
    await page.keyboard.press('Escape')
    await expect(shortcuts).toBeHidden()

    // Ctrl/Cmd+S submits the form instead of leaving a native save action.
    await page.getByRole('textbox', { name: 'Title', exact: true }).fill('Shortcut submitted diary')
    await content.fill('Body written for the shortcut submission.')
    await content.focus()
    await page.keyboard.press('ControlOrMeta+s')
    await expect(page).toHaveURL(/\/diaries\/\d+$/, { timeout: 20_000 })
    await selectLocale(page, 'en')
    await expect(page.getByRole('heading', { name: 'Shortcut submitted diary', exact: true })).toBeVisible()
    await expectNoHorizontalOverflow(page)
  })
}

test('#12 library and trade-plan filters apply on change and reset cleanly', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page, '/diaries')
  const headers = await csrfHeaders(page)
  await createDiary(page, headers, {
    title: 'Filterable diary',
    content: 'Synthetic filter body',
    date: '2026-09-02',
  })

  // Selecting a review status submits the form immediately; no Apply click.
  await page.reload()
  await selectLocale(page, 'en')
  await page.getByRole('combobox', { name: 'Review status', exact: true }).selectOption('pending')
  await expect(page).toHaveURL(/reviewStatus=pending/)
  await page.getByRole('combobox', { name: 'Review status', exact: true }).selectOption('reviewed')
  await expect(page).toHaveURL(/reviewStatus=reviewed/)

  // Trade plans apply status and sort immediately and expose removable chips.
  await page.goto('/trade-plans')
  await selectLocale(page, 'en')
  await page.getByRole('combobox', { name: 'Status', exact: true }).selectOption('active')
  await expect(page).toHaveURL(/status=active/)
  await page.getByRole('combobox', { name: 'Sort', exact: true }).selectOption('symbol-asc')
  await expect(page).toHaveURL(/sortBy=symbol-asc/)
  const chips = page.getByTestId('plan-filter-chips')
  await expect(chips).toBeVisible()
  await expect(chips).toContainText('Status: Active')

  await page.getByRole('button', { name: 'Reset filters', exact: true }).click()
  await expect(page).toHaveURL(/\/trade-plans$/)
  await expect(chips).toHaveCount(0)
  await expectNoHorizontalOverflow(page)

  // The same immediate filters work at phone width.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/diaries')
  await selectLocale(page, 'en')
  await page.getByRole('combobox', { name: 'Review status', exact: true }).selectOption('none')
  await expect(page).toHaveURL(/reviewStatus=none/)
  await expectNoHorizontalOverflow(page)
})
