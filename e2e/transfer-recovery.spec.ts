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
  storageState: async ({ customerState }, useStorageState) => useStorageState(customerState),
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
