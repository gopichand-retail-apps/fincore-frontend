import { expect, test as base, type BrowserContext, type Page } from '@playwright/test'

const apiOrigin = 'http://127.0.0.1:5504'
const source = 'account-avery-checking'
const destination = 'account-avery-savings'

const test = base.extend<object, { customerState: Awaited<ReturnType<BrowserContext['storageState']>> }>({
  customerState: [
    async ({ browser }, use, workerInfo) => {
      const context = await browser.newContext({ baseURL: workerInfo.project.use.baseURL })
      const page = await context.newPage()
      await page.goto('/')
      await page.locator('.signin-submit').click()
      await expect(page.locator('.summary-grid')).toBeVisible()
      const state = await context.storageState()
      await context.close()
      await use(state)
    },
    { scope: 'worker' },
  ],
  storageState: async ({ customerState }, provide) => provide(customerState),
})

async function draftTransfer(page: Page, memo: string) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Transfers', exact: true }).click()
  await page.locator('#transfer-source').selectOption(source)
  await page.locator('#transfer-destination').selectOption(destination)
  await page.locator('#transfer-amount').fill('1.00')
  await page.locator('#transfer-memo').fill(memo)
}

async function balance(page: Page, id: string): Promise<number> {
  const response = await page.request.get(`${apiOrigin}/api/v1/accounts`)
  expect(response.ok()).toBe(true)
  const accounts = ((await response.json()) as { accounts: { id: string; balanceMinor: number }[] }).accounts
  const account = accounts.find((row) => row.id === id)
  if (!account) throw new Error(`Missing synthetic account ${id}`)
  return account.balanceMinor
}

test('retries a committed transfer after its response is lost with the original key', async ({ page }) => {
  await draftTransfer(page, 'Lost reply regression')
  const sourceBefore = await balance(page, source)
  const destinationBefore = await balance(page, destination)
  const attempts: string[] = []
  const requestIds: string[] = []
  const replies: { id: string; duplicate: boolean }[] = []
  await page.route('**/api/v1/transfers', async (route) => {
    const request = route.request()
    if (request.method() !== 'POST') return route.continue()
    attempts.push(request.headers()['idempotency-key'])
    requestIds.push(request.headers()['x-request-id'])
    const response = await route.fetch({ maxRetries: 0 })
    expect(response.ok()).toBe(true)
    replies.push(await response.json())
    if (attempts.length === 1) return route.abort()
    return route.fulfill({ response })
  })

  await page.locator('.transfer-submit').press('Enter')
  const retry = page.getByRole('button', { name: 'Retry with the same request' })
  await expect(retry).toBeFocused()
  await expect(page.getByText('Awaiting confirmation', { exact: true })).toBeVisible()
  await expect(page.locator('#transfer-memo')).toHaveValue('Lost reply regression')
  // A stale not-found read must still be safe when the write already committed.
  await page.route(
    '**/api/v1/transfers/by-key/*',
    (route) =>
      route.fulfill({
        status: 404,
        headers: { 'Access-Control-Allow-Origin': 'http://127.0.0.1:5503', 'Access-Control-Allow-Credentials': 'true' },
        json: { error: { code: 'TRANSFER_NOT_FOUND', message: 'Missing' } },
      }),
    { times: 1 },
  )
  await retry.press('Enter')
  await expect(page.getByRole('heading', { name: 'Transfer posted' })).toBeFocused()
  await expect(page.locator('.transfer-success')).toContainText(replies[0].id)

  expect(attempts).toEqual([attempts[0], attempts[0]])
  expect(new Set(requestIds).size).toBe(2)
  expect(replies.map(({ id, duplicate }) => ({ id, duplicate }))).toEqual([
    { id: replies[0].id, duplicate: false },
    { id: replies[0].id, duplicate: true },
  ])
  expect(await balance(page, source)).toBe(sourceBefore - 100)
  expect(await balance(page, destination)).toBe(destinationBefore + 100)
})

test('checks a committed transfer without posting it again', async ({ page }) => {
  await draftTransfer(page, 'Recover posted reference')
  const attempts: string[] = []
  let reference = ''
  await page.route('**/api/v1/transfers', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    attempts.push(route.request().headers()['idempotency-key'])
    const response = await route.fetch({ maxRetries: 0 })
    expect(response.ok()).toBe(true)
    reference = (await response.json()).id
    return route.abort()
  })
  await page.locator('.transfer-submit').press('Enter')
  const check = page.getByRole('button', { name: 'Check transfer status' })
  await check.press('Enter')
  await expect(page.getByRole('heading', { name: 'Transfer posted' })).toBeFocused()
  await expect(page.locator('.transfer-success')).toContainText(reference)
  expect(attempts).toHaveLength(1)
})

test('announces draft, in-flight and rejected states and keeps the rejected fields editable', async ({ page }) => {
  await draftTransfer(page, 'Rejected draft')
  await expect(page.getByRole('heading', { name: 'Transfer details' })).toBeVisible()
  let releaseReply!: () => void
  const waitForReview = new Promise<void>((resolve) => {
    releaseReply = resolve
  })
  await page.route('**/api/v1/transfers', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    await waitForReview
    return route.fulfill({
      status: 409,
      headers: { 'Access-Control-Allow-Origin': 'http://127.0.0.1:5503', 'Access-Control-Allow-Credentials': 'true' },
      json: { error: { code: 'INSUFFICIENT_FUNDS', message: 'Synthetic rejection' } },
    })
  })
  await page.locator('.transfer-submit').press('Enter')
  try {
    await expect(page.getByText('Posting transfer…', { exact: true })).toBeVisible()
    await expect(page.locator('#transfer-amount')).toBeDisabled()
  } finally {
    releaseReply()
  }
  await expect(page.getByRole('heading', { name: 'Transfer rejected' })).toBeFocused()
  await expect(page.locator('#transfer-amount')).toHaveValue('1.00')
  await expect(page.locator('#transfer-memo')).toHaveValue('Rejected draft')
  await expect(page.locator('#transfer-amount')).toBeEditable()
})

test('recovers content and an unknown transfer with the keyboard across viewport widths', async ({ page }) => {
  let contentUnavailable = true
  await page.route('**/fincore-model.json', (route) =>
    contentUnavailable ? route.fulfill({ status: 500, body: 'Unavailable' }) : route.continue(),
  )
  await draftTransfer(page, 'Keep this draft')
  await expect(page.getByText('Using bundled content.')).toBeVisible()
  contentUnavailable = false
  await page.getByRole('button', { name: 'Retry', exact: true }).press('Enter')
  await expect(page.getByText('Using bundled content.')).toHaveCount(0)
  await expect(page.locator('#transfer-memo')).toHaveValue('Keep this draft')

  const keys: string[] = []
  await page.route('**/api/v1/transfers', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    keys.push(route.request().headers()['idempotency-key'])
    if (keys.length > 1) return route.continue()
    return route.fulfill({
      status: 503,
      headers: { 'Access-Control-Allow-Origin': 'http://127.0.0.1:5503', 'Access-Control-Allow-Credentials': 'true' },
      json: { error: { code: 'INTERNAL_ERROR', message: 'Synthetic unavailable' } },
    })
  })
  const check = page.getByRole('button', { name: 'Check transfer status' })
  await page.route('**/api/v1/transfers/by-key/*', (route) => route.abort(), { times: 1 })
  await page.locator('.transfer-submit').press('Enter')
  await check.press('Enter')
  await expect(page.getByRole('button', { name: 'Retry with the same request' })).toBeFocused()
  await check.press('Enter')
  const send = page.getByRole('button', { name: 'Send again' })
  await expect(send).toBeFocused()
  await expect(page.getByRole('heading', { name: 'Transfer status unknown' })).toBeVisible()
  await expect(page.locator('#transfer-memo')).toHaveValue('Keep this draft')
  expect(keys).toHaveLength(1)
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    expect(await page.locator('html').evaluate((root) => root.scrollWidth), `width ${width}`).toBeLessThanOrEqual(width)
  }
  await send.press('Enter')
  await expect(page.getByRole('heading', { name: 'Transfer posted' })).toBeFocused()
  expect(keys).toEqual([keys[0], keys[0]])
})

for (const committed of [true, false]) {
  test('navigation retains unresolved transfer, committed=' + committed, async ({ page }) => {
    await draftTransfer(page, 'Across pages')
    const from = await balance(page, source),
      to = await balance(page, destination)
    const keys: string[] = []
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    let id = ''
    await page.route('**/api/v1/transfers', async (route) => {
      if (route.request().method() !== 'POST') return route.continue()
      keys.push(route.request().headers()['idempotency-key'])
      if (keys.length === 1) {
        if (committed) {
          const response = await route.fetch({ maxRetries: 0 })
          expect(response.ok()).toBe(true)
          id = (await response.json()).id
        }
        await gate
        return route.abort()
      }
      return route.continue()
    })
    const navigate = async () => {
      for (const name of ['Accounts', 'Transfers']) await page.getByRole('button', { name, exact: true }).press('Enter')
    }
    await page.locator('.transfer-submit').press('Enter')
    try {
      await expect.poll(() => (committed ? Boolean(id) : keys.length === 1)).toBe(true)
      await navigate()
      await expect(page.locator('#transfer-amount')).toBeDisabled()
    } finally {
      release()
    }
    const check = page.getByRole('button', { name: 'Check transfer status' })
    await expect(check).toBeVisible()
    await navigate()
    await expect(page.locator('#transfer-memo')).toHaveValue('Across pages')
    await check.press('Enter')
    if (!committed) await page.getByRole('button', { name: 'Send again' }).press('Enter')
    await expect(page.locator('.transfer-success')).toBeVisible()
    if (committed) await expect(page.locator('.transfer-success')).toContainText(id)
    expect(keys).toHaveLength(committed ? 1 : 2)
    expect(new Set(keys).size).toBe(1)
    expect(await balance(page, source)).toBe(from - 100)
    expect(await balance(page, destination)).toBe(to + 100)
    await page.locator('#transfer-amount').fill('1.00')
    await page.locator('.transfer-submit').press('Enter')
    await expect.poll(() => new Set(keys).size).toBe(2)
    await expect(page.locator('.transfer-success')).toBeVisible()
  })
}
