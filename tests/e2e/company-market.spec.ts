import { test, expect, selectLocale, selectTheme, evidenceScreenshot } from '../support/e2e'

test('guests can inspect quotes, change historical range, and resolve an index alias', async ({ page }) => {
  await page.goto('/stocks/SPY')
  await selectLocale(page, 'en')
  await expect(page.getByTestId('market-price')).toHaveText('110.00')
  const historyDetails = page.locator('.market-history-details')
  await historyDetails.locator(':scope > summary').click()
  await expect(historyDetails).toHaveJSProperty('open', true)
  await expect(historyDetails.getByRole('table')).toContainText('2026-09-04')
  const history = page.waitForResponse(
    response => response.url().includes('/api/market/historical') && response.url().includes('range=1mo'),
  )
  await page.getByRole('combobox', { name: 'History range', exact: true }).selectOption('1mo')
  expect((await history).status()).toBe(200)
  await page.getByRole('textbox', { name: 'Stock or index symbol', exact: true }).fill('spx')
  await page.getByRole('button', { name: 'View market data', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: '^GSPC', exact: true })).toBeVisible()
  await expect(page.getByTestId('market-price')).toHaveText('110.00')
  await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible()
  await page.setViewportSize({ width: 1440, height: 1000 })
  await selectTheme(page, 'light')
  await page.evaluate(() => window.scrollTo(0, 0))
  await evidenceScreenshot(page, '.impeccable/review/market-desktop.png', { fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await selectTheme(page, 'dark')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.evaluate(() => window.scrollTo(0, 0))
  await evidenceScreenshot(page, '.impeccable/review/market-mobile.png', { fullPage: true })
})

test('missing metadata stays unknown and quote/history errors recover independently', async ({ page }) => {
  await page.goto('/stocks/PARTIAL')
  await selectLocale(page, 'en')
  await expect(page.getByTestId('market-price')).toHaveText('90.00')
  await expect(page.getByText('Not provided', { exact: true })).toHaveCount(3)
  await expect(page.getByText('—', { exact: true })).toHaveCount(3)
  const partialHistory = page.locator('.market-history-details')
  await partialHistory.locator(':scope > summary').click()
  await expect(partialHistory).toHaveJSProperty('open', true)
  await expect(partialHistory.getByRole('table')).toBeVisible()
  await page.goto('/stocks/HISTFAIL')
  await expect(page.getByTestId('market-price')).toHaveText('110.00')
  await expect(page.getByTestId('api-error')).toContainText('Unable to get historical prices')
  await expect(page.getByRole('button', { name: 'Try again', exact: true })).toBeVisible()
  await page.getByRole('textbox', { name: 'Stock or index symbol', exact: true }).fill('SPY')
  await page.getByRole('button', { name: 'View market data', exact: true }).click()
  const failedHistory = page.locator('.market-history-details')
  await failedHistory.locator(':scope > summary').click()
  await expect(failedHistory).toHaveJSProperty('open', true)
  await expect(failedHistory.getByRole('table')).toBeVisible()
  await page.goto('/stocks/EMPTY')
  await expect(page.getByText('No historical prices are available for this range.', { exact: true })).toBeVisible()
  await page.goto('/stocks/UNKNOWN')
  await expect(page.getByTestId('api-error')).toHaveCount(2)
  await expect(page.getByTestId('market-price')).toHaveCount(0)
})

test('a failed quote refresh is identified as stale without presenting a new quote timestamp', async ({ page }) => {
  await page.goto('/stocks/STALE')
  await selectLocale(page, 'en')
  await expect(page.getByTestId('market-price')).toHaveText('110.00')
  const time = page.locator('time').first()
  await expect(time).toHaveAttribute('datetime', '2026-09-04T15:00:00.000Z')
  const refresh = page.waitForResponse(response => response.url().includes('/api/market/quote/STALE?nocache=1'))
  await page.getByRole('button', { name: 'Refresh quote', exact: true }).click()
  expect((await refresh).headers()['x-market-data-source']).toBe('stale')
  // The guru panel added a second role=status to this page in d9e0232, so the
  // stale notice has to be named rather than assumed to be the only one.
  await expect(page.locator('[role="status"]', { hasText: 'Showing the last successful data' })).toBeVisible()
  await expect(page.getByTestId('market-price')).toHaveText('110.00')
  await expect(time).toHaveAttribute('datetime', '2026-09-04T15:00:00.000Z')
  await selectLocale(page, 'zh-TW')
  await expect(page.getByRole('heading', { name: '最新報價', exact: true })).toBeVisible()
  await selectLocale(page, 'zh-CN')
  await expect(page.getByRole('heading', { name: '最新报价', exact: true })).toBeVisible()
})

test('a failed interactive chart keeps its controls and can retry', async ({ page }) => {
  await page.goto('/stocks/SPY')
  await selectLocale(page, 'en')
  await expect(page.getByTestId('market-chart-stage')).toBeVisible({ timeout: 20_000 })

  let failChart = true
  await page.route('**/api/market/ohlcv**', async route => {
    if (failChart) {
      await route.fulfill({
        status: 502,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'SYS_EXTERNAL_SERVICE_ERROR', message: 'Synthetic chart failure' } }),
      })
      return
    }
    await route.continue()
  })

  // Interval changes refetch through the same panel; the failure must not unmount
  // the controls that let the user change back or try again.
  await page.getByRole('button', { name: '1W', exact: true }).click()
  const unavailable = page.getByTestId('market-chart-unavailable')
  await expect(unavailable).toBeVisible()
  await expect(page.getByRole('button', { name: '1W', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'SMA 20/50', exact: true })).toBeVisible()

  failChart = false
  await unavailable.getByRole('button', { name: 'Retry', exact: true }).click()
  await expect(page.getByTestId('market-chart-stage')).toBeVisible({ timeout: 20_000 })
  await expect(page.getByTestId('market-chart-unavailable')).toHaveCount(0)
})

test('switching symbols clears the previous series while the new request loads', async ({ page }) => {
  await page.goto('/stocks/SPY')
  await selectLocale(page, 'en')
  const stage = page.getByTestId('market-chart-stage')
  await expect(stage).toBeVisible({ timeout: 20_000 })

  const gate: { release: () => void } = { release: () => {} }
  await page.route('**/api/market/ohlcv**', async route => {
    const url = new URL(route.request().url())
    if (url.searchParams.get('symbol') === 'AAPL') {
      await new Promise<void>(resolve => {
        gate.release = resolve
      })
    }
    await route.continue().catch(() => {})
  })

  await page.getByRole('textbox', { name: 'Stock or index symbol', exact: true }).fill('aapl')
  await page.getByRole('button', { name: 'View market data', exact: true }).click()
  await expect(page).toHaveURL(/\/stocks\/AAPL$/)
  // The old symbol's bars, readout and drawing tools must not remain under the new symbol.
  await expect(stage).toHaveCount(0)
  await expect(page.getByText('Loading chart…', { exact: true })).toBeVisible()

  gate.release()
  await expect(stage).toBeVisible({ timeout: 20_000 })
  await page.unroute('**/api/market/ohlcv**')
})
