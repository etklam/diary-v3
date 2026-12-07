import { randomUUID } from 'node:crypto'
import type { Page } from '@playwright/test'
import { acceptConfirmation, cancelConfirmation, confirmation, expect, selectLocale, test } from '../support/e2e'

const password = 'synthetic-ux-batch3-password'
const adminPassword = 'synthetic-etf-admin-password'

async function signIn(page: Page, returnTo = '/diaries') {
  const email = `ux-batch3-${randomUUID()}@example.test`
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
  expect(response.status(), await response.text()).toBe(201)
  return (await response.json()) as { id: string }
}

/**
 * The document must not scroll sideways. When it does, name the elements that
 * cross the viewport edge so the failure is actionable instead of a bare false.
 */
async function expectNoHorizontalOverflow(page: Page) {
  const offenders = await page.evaluate(() => {
    if (document.documentElement.scrollWidth <= window.innerWidth) return []
    const edge = document.documentElement.clientWidth
    const found: string[] = []
    for (const element of Array.from(document.querySelectorAll('body *'))) {
      const rect = element.getBoundingClientRect()
      const style = getComputedStyle(element)
      if (style.display === 'none' || style.visibility === 'hidden' || rect.width === 0 || rect.height === 0) continue
      if (rect.right <= edge + 0.5 && rect.left >= -0.5) continue
      const classes = element.getAttribute('class')
      found.push(
        `${element.tagName.toLowerCase()}${classes ? `.${classes.trim().replaceAll(/\s+/gu, '.')}` : ''} right=${Math.round(rect.right)} left=${Math.round(rect.left)}`,
      )
      if (found.length === 12) break
    }
    return found
  })
  expect(offenders, `horizontal overflow at ${await page.evaluate(() => window.innerWidth)}px`).toEqual([])
}

/**
 * Hold matching requests until the returned release function runs, so a loading
 * or in-flight state can be observed instead of racing the response.
 */
async function holdRequests(
  page: Page,
  pattern: string,
  matches: (request: { method(): string; url(): string }) => boolean,
) {
  let release!: () => void
  const gate = new Promise<void>(resolve => {
    release = resolve
  })
  await page.route(pattern, async route => {
    if (!matches(route.request())) {
      await route.continue()
      return
    }
    await gate
    await route.continue().catch(() => {})
  })
  return async () => {
    release()
    await page.unroute(pattern)
  }
}

/**
 * An ActionButton carries its in-flight state on .is-pending and aria-busy
 * rather than swapping the label, so the next action does not reflow.
 */
async function expectActionButtonPending(target: ReturnType<Page['getByTestId']>, label: string) {
  // ActionButton appends the pending phrase as sr-only text; the visible label
  // is never swapped, so the readable prefix must survive.
  await expect(target).toContainText(label)
  await expect(target).toHaveAttribute('aria-busy', 'true')
  await expect(target).toHaveClass(/is-pending/u)
}

for (const width of [1440, 390]) {
  test(`#13 skeleton variants keep role=status and placeholders at ${width}px`, async ({ page }) => {
    test.setTimeout(60_000)
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await signIn(page, '/diaries')

    // Reading variant: the preferences form waits on its settings fetch.
    const releaseSettings = await holdRequests(page, '**/api/user/settings', request => request.method() === 'GET')
    await page.goto('/settings')
    const reading = page.locator('[data-skeleton="reading"]')
    await expect(reading).toBeVisible()
    await expect(reading).toHaveAttribute('role', 'status')
    await expect(reading).toContainText('Loading…')
    expect(await reading.locator('.skeleton').count()).toBeGreaterThan(0)
    await releaseSettings()
    await expect(page.getByLabel('Name', { exact: true })).toBeVisible()

    // Metrics variant: the performance page waits on its stats request.
    const releaseStats = await holdRequests(page, '**/api/stats/performance*', () => true)
    await page.goto('/strategy-performance')
    const metrics = page.locator('[data-skeleton="metrics"]')
    await expect(metrics).toBeVisible()
    await expect(metrics).toHaveAttribute('role', 'status')
    await expect(metrics).toContainText('Loading…')
    expect(await metrics.locator('.skeleton-metric').count()).toBe(3)
    expect(await metrics.locator('.skeleton-line').count()).toBeGreaterThan(0)
    await releaseStats()

    // List variant: the review queue waits on its feed.
    const releaseReviews = await holdRequests(page, '**/api/reviews*', () => true)
    await page.goto('/reviews')
    const list = page.locator('[data-skeleton="list"]')
    await expect(list).toBeVisible()
    await expect(list).toHaveAttribute('role', 'status')
    await expect(list).toContainText('Loading…')
    expect(await list.locator('.skeleton-line').count()).toBeGreaterThan(0)
    await releaseReviews()

    await expectNoHorizontalOverflow(page)
  })
}

for (const width of [1440, 390]) {
  test(`#14 adjacent diary navigation and copy Markdown at ${width}px`, async ({ page, context }) => {
    test.setTimeout(60_000)
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await signIn(page, '/diaries')
    const headers = await csrfHeaders(page)
    const first = await createDiary(page, headers, {
      title: 'Earlier entry',
      content: 'Synthetic earlier body.',
      date: '2026-02-01',
    })
    const middle = await createDiary(page, headers, {
      title: 'Middle entry',
      content: '## Thesis\n\nSynthetic middle body for the clipboard.',
      date: '2026-02-02',
    })
    const last = await createDiary(page, headers, {
      title: 'Later entry',
      content: 'Synthetic later body.',
      date: '2026-02-03',
    })

    await page.goto(`/diaries/${middle.id}`)
    await expect(page.getByRole('heading', { name: 'Middle entry', exact: true })).toBeVisible()
    const adjacent = page.getByTestId('diary-adjacent-nav')
    await expect(adjacent).toBeVisible()
    const prev = adjacent.getByRole('link').first()
    const next = adjacent.getByRole('link').last()
    await expect(prev).toHaveAttribute('href', `/diaries/${first.id}`)
    await expect(prev).toContainText('2026-02-01')
    await expect(next).toHaveAttribute('href', `/diaries/${last.id}`)
    await expect(next).toContainText('2026-02-03')
    await prev.click()
    await expect(page).toHaveURL(new RegExp(`/diaries/${first.id}$`))
    await page.goBack()
    await expect(page).toHaveURL(new RegExp(`/diaries/${middle.id}$`))
    await page.getByTestId('diary-adjacent-nav').getByRole('link').last().click()
    await expect(page).toHaveURL(new RegExp(`/diaries/${last.id}$`))

    // Successful copy goes through the clipboard API.
    await page.goto(`/diaries/${middle.id}`)
    const copy = page.getByTestId('diary-copy-markdown')
    await copy.click()
    await expect(copy).toHaveText('Markdown copied')
    const copied = await page.evaluate(() => navigator.clipboard.readText())
    expect(copied).toContain('# Middle entry')
    expect(copied).toContain('Synthetic middle body for the clipboard.')

    // A rejected clipboard write exposes a read-only textarea fallback instead.
    await page.evaluate(() => {
      Object.defineProperty(navigator.clipboard, 'writeText', {
        configurable: true,
        value: () => Promise.reject(new Error('Synthetic clipboard denial')),
      })
    })
    await copy.click()
    const fallback = page.getByTestId('diary-copy-markdown-fallback')
    await expect(fallback).toBeVisible()
    const textarea = fallback.getByRole('textbox', { name: 'Markdown source', exact: true })
    await expect(textarea).toBeVisible()
    expect(await textarea.evaluate(element => (element as HTMLTextAreaElement).readOnly)).toBe(true)
    await expect(textarea).toHaveValue(/^# Middle entry/u)

    await expectNoHorizontalOverflow(page)
  })
}

const longFormContent = [
  '## Strategy Overview',
  '',
  'Demand stayed ahead of supply through the quarter.',
  '',
  '### Risk Notes',
  '',
  'Valuation leaves little margin for a miss.',
  '',
  '## 財報拆解與估值',
  '',
  '毛利率與現金流都值得追蹤。',
  '',
  '### Position Sizing',
  '',
  '| Symbol | Quantity |',
  '| --- | --- |',
  '| NVDA | 10 |',
  '| AMD | 5 |',
].join('\n')

for (const width of [1440, 390]) {
  test(`#15 long-form TOC, reading time, anchors and print ledger at ${width}px`, async ({ page }) => {
    test.setTimeout(60_000)
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await signIn(page, '/diaries')
    const headers = await csrfHeaders(page)
    const diary = await createDiary(page, headers, {
      title: 'Long-form reading entry',
      content: longFormContent,
      date: '2026-04-01',
    })
    await page.goto(`/diaries/${diary.id}`)
    await expect(page.getByRole('heading', { name: 'Long-form reading entry', exact: true })).toBeVisible()
    await expect(page.getByTestId('reading-time')).toContainText('min read')

    // Heading anchors are deterministic for both Latin and CJK headings.
    for (const [tag, id] of [
      ['h2', 'strategy-overview'],
      ['h3', 'risk-notes'],
      ['h2', '財報拆解與估值'],
      ['h3', 'position-sizing'],
    ] as const) {
      await expect(page.locator(`${tag}#${id}`)).toBeVisible()
    }

    if (width === 1440) {
      const toc = page.getByTestId('reading-toc')
      await expect(toc).toBeVisible()
      await expect(page.getByTestId('reading-toc-mobile')).toBeHidden()
      for (const id of ['strategy-overview', 'risk-notes', '財報拆解與估值', 'position-sizing']) {
        await expect(toc.locator(`a[href="#${id}"]`)).toBeVisible()
      }
      await toc.locator('a[href="#risk-notes"]').click()
      await expect(page).toHaveURL(/#risk-notes$/u)
    } else {
      await expect(page.getByTestId('reading-toc')).toBeHidden()
      const mobile = page.getByTestId('reading-toc-mobile')
      await expect(mobile).toBeVisible()
      expect(await mobile.evaluate(element => (element as HTMLDetailsElement).open)).toBe(false)
      await mobile.locator(':scope > summary').click()
      expect(await mobile.evaluate(element => (element as HTMLDetailsElement).open)).toBe(true)
      await expect(mobile.locator('a[href="#財報拆解與估值"]')).toBeVisible()
    }

    // Print hides the reading chrome and unclips tables for the ledger PDF.
    await page.emulateMedia({ media: 'print' })
    await expect(page.locator('.sidebar').first()).toBeHidden()
    await expect(page.locator('.diary-reading-title-actions')).toBeHidden()
    await expect(page.locator('.reading-toc')).toBeHidden()
    await expect(page.locator('.reading-toc-mobile')).toBeHidden()
    const tableOverflow = await page
      .locator('.markdown-table')
      .first()
      .evaluate(element => getComputedStyle(element).overflow)
    expect(tableOverflow).toBe('visible')
    await page.emulateMedia({ media: 'screen' })

    await expectNoHorizontalOverflow(page)
  })
}

test('#15 article reading page renders TOC, reading time and heading anchors', async ({ page }) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  expect(
    (
      await page.request.post('/api/auth/login', {
        data: { email: 'etf-admin@example.test', password: adminPassword },
      })
    ).status(),
  ).toBe(200)
  await page.goto('/articles')
  await selectLocale(page, 'en')
  const key = randomUUID()
  const title = `Long-form synthetic article ${key}`
  await page.goto('/admin/blog/new')
  await expect(page.locator('#article-access')).toHaveValue('MEMBER')
  await page.getByLabel('Title', { exact: true }).fill(title)
  await page.getByLabel('Content', { exact: true }).fill(longFormContent)
  await page
    .getByLabel('Public teaser (optional)', { exact: true })
    .fill('An intentionally public research introduction.')
  await page.locator('#article-access').selectOption('PUBLIC')
  await page.getByRole('button', { name: 'Save draft', exact: true }).click()
  await expect(page).toHaveURL(/\/admin\/blog\/\d+\/edit$/)
  const id = page.url().match(/\/blog\/(\d+)\/edit$/)![1]!
  await page.getByRole('button', { name: 'Publish', exact: true }).click()
  await expect(page.getByText('Article published.', { exact: true })).toBeVisible()
  const draft = (await (await page.request.get(`/api/blog/admin/${id}`)).json()) as { slug: string; title: string }
  expect(draft.title).toBe(title)

  await page.goto(`/articles/${draft.slug}`)
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
  await expect(page.getByTestId('reading-time')).toContainText('min read')
  const toc = page.getByTestId('reading-toc')
  await expect(toc).toBeVisible()
  for (const id of ['strategy-overview', 'risk-notes', '財報拆解與估值', 'position-sizing']) {
    await expect(toc.locator(`a[href="#${id}"]`)).toBeVisible()
    await expect(page.locator(`#${id}`)).toBeVisible()
  }

  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await expect(page.getByTestId('reading-toc')).toBeHidden()
  await expect(page.getByTestId('reading-toc-mobile')).toBeVisible()
  await expectNoHorizontalOverflow(page)
})

test('#16 preferences block navigation while dirty, then save and leave cleanly', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page, '/settings')
  const name = page.getByLabel('Name', { exact: true })
  await expect(name).toBeVisible()
  await name.fill('Unsaved preference')

  // The sidebar href is locale-independent: saving may re-apply the account
  // locale, so a link located by its translated name could go stale.
  const timeline = page.locator('.desktop-nav a[href="/timeline"]')
  await timeline.click()
  await expect(confirmation(page)).toBeVisible()
  await cancelConfirmation(page)
  await expect(name).toHaveValue('Unsaved preference')

  const saved = page.waitForResponse(
    response =>
      new URL(response.url()).pathname === '/api/user/settings' &&
      response.request().method() === 'PUT' &&
      response.ok(),
  )
  await page.getByRole('button', { name: 'Save preferences', exact: true }).click()
  expect((await saved).status()).toBe(200)
  await expect(page.getByRole('status')).toContainText(/saved|已儲存|已保存/iu)

  await timeline.click()
  await page.waitForURL(url => url.pathname === '/timeline')
  await expect(confirmation(page)).toBeHidden()
})

test('#16 diary reminder drafts block navigation until accepted', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page, '/diaries')
  const headers = await csrfHeaders(page)
  await createDiary(page, headers, { title: 'Reminder source', content: 'Synthetic body.', date: '2026-03-02' })
  await page.goto('/alerts')
  await selectLocale(page, 'en')
  const message = page.getByLabel('Reminder message', { exact: true })
  await expect(message).toBeVisible()
  await page.getByLabel('Reminder time', { exact: true }).fill('2026-05-01T09:00')
  await message.fill('Synthetic unsaved reminder')

  await page.locator('.desktop-nav a[href="/timeline"]').click()
  await expect(confirmation(page)).toBeVisible()
  await acceptConfirmation(page)
  await page.waitForURL(url => url.pathname === '/timeline')
})

for (const width of [1440, 390]) {
  test(`#17 position sizing figures and ActionButton in-flight state at ${width}px`, async ({ page }) => {
    test.setTimeout(60_000)
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await signIn(page, '/tools/position-sizing')
    await expect(page.getByRole('heading', { name: 'Position sizing', exact: true })).toBeVisible()
    await page.getByTestId('position-sizing-capital').fill('10000')
    await page.getByTestId('position-sizing-price').fill('33')
    await page.getByTestId('position-sizing-symbol').fill('AAPL')
    await expect(page.getByTestId('position-sizing-invested')).toHaveText('9,933')
    await expect(page.getByTestId('position-sizing-shares')).toHaveText('301')
    await expect(page.getByTestId('position-sizing-reserved')).toHaveText('0')
    await page.getByTestId('position-sizing-reserve').fill('10')
    await expect(page.getByTestId('position-sizing-reserved')).toHaveText('1,000')
    await expect(page.getByTestId('position-sizing-invested')).toHaveText('8,943')
    await expect(page.getByTestId('position-sizing-shares')).toHaveText('271')

    // The save control keeps its label and marks the in-flight state.
    const releaseSave = await holdRequests(page, '**/api/diaries', request => request.method() === 'POST')
    const saveButton = page.getByTestId('position-sizing-save-new')
    const saved = page.waitForResponse(
      response => new URL(response.url()).pathname === '/api/diaries' && response.request().method() === 'POST',
    )
    await saveButton.click()
    await expectActionButtonPending(saveButton, 'Save as new Diary')
    await releaseSave()
    expect((await saved).status()).toBe(201)
    await expect.poll(() => saveButton.getAttribute('aria-busy')).toBeNull()

    // The quote controls in Relative value use the same component.
    await page.goto('/tools/relative-value')
    await selectLocale(page, 'en')
    const releaseQuote = await holdRequests(page, '**/api/market/quote/*', () => true)
    const fetchPrimary = page.getByRole('button', { name: /Fetch primary quote/u })
    await fetchPrimary.click()
    await expectActionButtonPending(fetchPrimary, 'Fetch primary quote')
    await releaseQuote()
    await expect.poll(() => fetchPrimary.getAttribute('aria-busy')).toBeNull()

    await expectNoHorizontalOverflow(page)
  })
}

test('#17 timeline load-more is an ActionButton with an in-flight state', async ({ page }) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page, '/diaries')
  const headers = await csrfHeaders(page)
  // One page holds 20 events, so 21 diaries produce a second page.
  const start = Date.UTC(2026, 4, 1)
  for (let index = 0; index < 21; index += 1) {
    const date = new Date(start + index * 86_400_000).toISOString().slice(0, 10)
    await createDiary(page, headers, {
      title: `Timeline entry ${index}`,
      content: 'Synthetic timeline body.',
      date,
    })
  }
  await page.goto('/timeline')
  await selectLocale(page, 'en')
  const more = page.getByRole('button', { name: /Load more activity/u })
  await expect(more).toBeVisible({ timeout: 20_000 })
  const releaseMore = await holdRequests(page, '**/api/timeline*', request => {
    try {
      return new URL(request.url()).searchParams.get('page') === '2'
    } catch {
      return false
    }
  })
  const secondPage = page.waitForResponse(
    response => new URL(response.url()).pathname === '/api/timeline' && response.status() === 200,
  )
  await more.click()
  await expectActionButtonPending(more, 'Load more activity')
  await releaseMore()
  expect((await secondPage).status()).toBe(200)
  // The second page is the last one, so the control either clears its
  // in-flight mark or leaves the page entirely.
  await expect
    .poll(async () => (await more.count()) === 0 || (await more.getAttribute('aria-busy')) === null)
    .toBe(true)
  await expectNoHorizontalOverflow(page)
})
