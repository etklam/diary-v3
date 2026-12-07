import { randomUUID } from 'node:crypto'
import type { Locator, Page } from '@playwright/test'
import { expect, selectLocale, selectTheme, signOut, test } from '../support/e2e'

const password = 'synthetic-ux-batch4-password'

async function signIn(page: Page, returnTo = '/stocks/AAPL') {
  const email = `ux-batch4-${randomUUID()}@example.test`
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

async function expectNoHorizontalOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
}

async function csrfHeaders(page: Page) {
  await page.request.get('/api/auth/me')
  const token = (await page.context().cookies()).find(cookie => cookie.name === 'csrf-token')?.value
  expect(token).toBeTruthy()
  return { 'x-csrf-token': token! }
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

async function focusStage(page: Page, stage: Locator) {
  await stage.scrollIntoViewIfNeeded()
  await page.mouse.move(0, 0)
  await stage.focus()
}

for (const width of [1440, 390]) {
  test(`#18 chart drawings persist per account/symbol and clear on sign-out at ${width}px`, async ({ page }) => {
    test.setTimeout(90_000)
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await signIn(page, '/stocks/AAPL')

    const stage = page.getByTestId('market-chart-stage')
    const readout = page.getByTestId('market-chart-readout')
    await expect(stage).toBeVisible({ timeout: 20_000 })
    expect(await stage.locator('canvas').count()).toBeGreaterThan(0)
    await expect(readout).toContainText('2026-09-04')

    // 1. Place Horizontal level at the last bar.
    await page.getByTestId('draw-tool-horizontal').click()
    await expect(page.getByTestId('draw-tool-horizontal')).toHaveAttribute('aria-pressed', 'true')
    await focusStage(page, stage)
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    const drawingsList = page.getByTestId('market-chart-drawings-list')
    const drawingItems = drawingsList.getByTestId('market-chart-drawing-item')
    await expect(drawingItems).toHaveCount(1)
    await expect(drawingItems.nth(0)).toContainText('Horizontal')

    // 2. Place Trendline across the last 2 bars.
    await page.getByTestId('draw-tool-trendline').click()
    await expect(page.getByTestId('market-chart-drawing-status')).toBeVisible()
    await focusStage(page, stage)
    await page.keyboard.press('End')
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('market-chart-drawing-status')).toContainText('Esc')
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await expect(drawingItems).toHaveCount(2)
    await expect(drawingItems.nth(1)).toContainText('Trendline')

    // 3. Place Ruler across 3 bars and check formatted readout.
    await page.getByTestId('draw-tool-ruler').click()
    await focusStage(page, stage)
    await page.keyboard.press('End')
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('Enter')
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await expect(drawingItems).toHaveCount(3)
    await expect(drawingItems.nth(2)).toContainText('Ruler')
    await expect(drawingItems.nth(2)).toContainText('3 bars')
    await expect(drawingItems.nth(2)).toContainText('%')

    // 4. Persists per account and symbol across reload, isolated from MSFT.
    const storedKeys = await page.evaluate(() =>
      Object.keys(localStorage).filter(key => key.startsWith('diary-chart-drawings:')),
    )
    expect(storedKeys.some(key => key.endsWith(':AAPL'))).toBe(true)

    await page.reload()
    await selectLocale(page, 'en')
    await expect(drawingItems).toHaveCount(3)

    await page.goto('/stocks/MSFT')
    await selectLocale(page, 'en')
    await expect(page.getByTestId('market-chart-stage')).toBeVisible({ timeout: 20_000 })
    await expect(page.getByTestId('market-chart-drawings-list')).toHaveCount(0)

    await page.goto('/stocks/AAPL')
    await selectLocale(page, 'en')
    await expect(drawingItems).toHaveCount(3)

    // 5. Remove one drawing and test theme + market-color switches.
    await drawingItems
      .first()
      .getByRole('button', { name: /Remove/ })
      .click()
    await expect(drawingItems).toHaveCount(2)
    await selectTheme(page, 'dark')
    await expect(page.getByTestId('market-chart-panel')).toHaveAttribute('data-theme-mode', 'dark')
    await selectMarketColor(page, 'cn')
    expect(await stage.locator('canvas').count()).toBeGreaterThan(0)

    await page.reload()
    await selectLocale(page, 'en')
    await expect(drawingItems).toHaveCount(2)
    await expectNoHorizontalOverflow(page)

    // 6. Explicit sign-out wipes persisted drawings and guest views stay clean & unauthenticated.
    const logoutResponse = page.waitForResponse(response => response.url().endsWith('/api/auth/logout'))
    await signOut(page)
    await logoutResponse

    let guestHubRequests = 0
    let guestAuthMeRequests = 0
    page.on('request', request => {
      try {
        const path = new URL(request.url()).pathname
        if (path === '/api/stocks/AAPL/hub') guestHubRequests += 1
        if (path === '/api/auth/me') guestAuthMeRequests += 1
      } catch {
        /* ignore non-URL requests */
      }
    })

    await page.goto('/stocks/AAPL')
    await selectLocale(page, 'en')
    await expect(page.getByTestId('market-chart-stage')).toBeVisible({ timeout: 20_000 })
    await expect(page.getByTestId('market-chart-drawings-list')).toHaveCount(0)
    await expect(page.getByTestId('market-chart-overlays')).toHaveCount(0)
    const keysAfterSignOut = await page.evaluate(() =>
      Object.keys(localStorage).filter(key => key.startsWith('diary-chart-drawings:')),
    )
    expect(keysAfterSignOut).toEqual([])
    expect(guestHubRequests).toBe(0)
    // App shell (`root.tsx`) issues a single `/api/auth/me` session bootstrap on hard navigation;
    // `MarketChart` itself must issue zero `/api/auth/me` or hub requests for guests.
    expect(guestAuthMeRequests).toBeLessThanOrEqual(1)
    const authRequestsAfterBootstrap = guestAuthMeRequests
    const weekly = page.waitForResponse(
      response => response.url().includes('/api/market/ohlcv') && response.url().includes('interval=1wk'),
    )
    await page.getByRole('button', { name: '1W', exact: true }).click()
    expect((await weekly).status()).toBe(200)
    expect(guestAuthMeRequests).toBe(authRequestsAfterBootstrap)
    expect(guestHubRequests).toBe(0)
  })
}

test('#18 daily bar replay slices future bars without API calls and guards future drawings', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page, '/stocks/AAPL')

  const stage = page.getByTestId('market-chart-stage')
  const readout = page.getByTestId('market-chart-readout')
  await expect(stage).toBeVisible({ timeout: 20_000 })
  await expect(readout).toContainText('2026-09-04')

  // Create a Horizontal level (always visible) and a Trendline ending at the final bar (future in replay).
  await page.getByTestId('draw-tool-horizontal').click()
  await focusStage(page, stage)
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')

  await page.getByTestId('draw-tool-trendline').click()
  await focusStage(page, stage)
  await page.keyboard.press('End')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Enter')
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')

  const drawingItems = page.getByTestId('market-chart-drawings-list').getByTestId('market-chart-drawing-item')
  await expect(drawingItems).toHaveCount(2)

  // Start tracking market requests; Bar Replay must be 100% client-side.
  let ohlcvRequests = 0
  let historicalRequests = 0
  page.on('request', request => {
    try {
      const path = new URL(request.url()).pathname
      if (path === '/api/market/ohlcv') ohlcvRequests += 1
      if (path === '/api/market/historical') historicalRequests += 1
    } catch {
      /* ignore non-URL requests */
    }
  })

  const replayToggle = page.getByTestId('market-chart-replay-toggle')
  await replayToggle.click()
  await expect(replayToggle).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('market-chart-replay-bar')).toBeVisible()
  await expect(readout).not.toContainText('2026-09-04')
  await expect(drawingItems).toHaveCount(1)
  await expect(drawingItems.first()).toContainText('Horizontal')

  const statusTextBefore = await page.getByTestId('replay-status').innerText()
  await page.getByTestId('replay-step-forward').click()
  const statusTextAfterForward = await page.getByTestId('replay-status').innerText()
  expect(statusTextAfterForward).not.toBe(statusTextBefore)

  await page.getByTestId('replay-step-back').click()
  await expect(page.getByTestId('replay-status')).toHaveText(statusTextBefore)

  const scrubber = page.getByTestId('replay-scrubber')
  const maxCursor = await scrubber.getAttribute('max')
  expect(maxCursor).toBeTruthy()
  await scrubber.fill(maxCursor!)
  await expect(readout).toContainText('2026-09-04')
  await expect(drawingItems).toHaveCount(2)

  await page.getByTestId('replay-exit').click()
  await expect(page.getByTestId('market-chart-replay-bar')).toHaveCount(0)
  await expect(readout).toContainText('2026-09-04')

  expect(ohlcvRequests).toBe(0)
  expect(historicalRequests).toBe(0)

  // Weekly interval disables Bar Replay cleanly.
  const weekly = page.waitForResponse(
    response => response.url().includes('/api/market/ohlcv') && response.url().includes('interval=1wk'),
  )
  await page.getByRole('button', { name: '1W', exact: true }).click()
  expect((await weekly).status()).toBe(200)
  await expect(replayToggle).toBeDisabled()
})

test('#18 replay hides trades and diaries dated after the visible cutoff', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page, '/stocks/AAPL')
  const headers = await csrfHeaders(page)
  expect(
    (
      await page.request.post('/api/diaries', {
        headers,
        data: {
          date: '2026-09-08',
          title: 'Future decision',
          content: 'Synthetic future decision',
          transactions: [
            { symbol: 'AAPL', type: 'BUY', quantity: '1', price: '100', tradeDate: '2026-09-08T00:00:00Z' },
          ],
        },
      })
    ).status(),
  ).toBe(201)

  await page.reload()
  await selectLocale(page, 'en')
  await expect(page.getByTestId('market-chart-stage')).toBeVisible({ timeout: 20_000 })
  await expect(page.getByTestId('market-chart-overlays')).toBeVisible()

  await page.getByTestId('market-chart-replay-toggle').click()
  await expect(page.getByTestId('market-chart-replay-bar')).toBeVisible()
  // Replay starts by masking at least the last bar. The 9/8 decision is later
  // than the cutoff, so the grace window must not pin it onto that bar.
  await expect(page.getByTestId('market-chart-decision-strip')).toHaveCount(0)
})
