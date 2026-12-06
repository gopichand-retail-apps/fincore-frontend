// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { PropsWithChildren, ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, ApiFailure, type Account, type Beneficiary, type DemoUser, type Transfer } from './api'
import { ContentContext } from './content-context'
import { contentModelSchema, dataStringFrom } from './content-schema'
import fincoreModel from '../public/fincore-model.json'
import TransfersPage from './TransfersPage'

const model = contentModelSchema.parse(fincoreModel)

function translate(key: string, values: Record<string, string | number> = {}): string {
  const template = model.messages[key]
  if (template === undefined) throw new Error(`CONTENT_KEY_MISSING:${key}`)
  return template.replace(/\{\{([A-Za-z0-9_]+)\}\}/g, (_match, name: string) => {
    const replacement = values[name]
    if (replacement === undefined) throw new Error(`CONTENT_VALUE_MISSING:${name}`)
    return String(replacement)
  })
}

function TestContent({ children }: PropsWithChildren) {
  return <ContentContext.Provider value={{ model, t: translate }}>{children}</ContentContext.Provider>
}

function renderTransfers(ui: ReactElement) {
  return render(ui, { wrapper: TestContent })
}

const customer: DemoUser = { id: 'demo-customer-avery', displayName: 'Avery Quinn', role: 'CUSTOMER' }
const auditor: DemoUser = { id: 'demo-auditor', displayName: 'Taylor Vance', role: 'AUDITOR' }

function makeAccount(id: string, status: Account['status'] = 'ACTIVE'): Account {
  return {
    id,
    displayName: dataStringFrom(model, 'accountNames', id),
    type: id.includes('savings') ? 'SAVINGS' : 'CHECKING',
    maskedAccountNumber: id.includes('savings') ? '**** 4018' : '**** 1042',
    currency: 'USD',
    balanceMinor: 100_000,
    status,
  }
}

const checking = makeAccount('account-avery-checking')
const savings = makeAccount('account-avery-savings')

const postedTransfer: Transfer = {
  id: 'transfer-recovered-01',
  sourceAccountId: checking.id,
  sourceAccountName: checking.displayName,
  destinationAccountId: savings.id,
  destinationName: savings.displayName,
  amountMinor: 1_500,
  currency: 'USD',
  memo: 'Rent',
  status: 'COMPLETED',
  createdAt: '2026-12-06T12:00:00.000Z',
  duplicate: true,
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve
    reject = onReject
  })
  return { promise, resolve, reject }
}

function byId(id: string): HTMLElement {
  const element = document.getElementById(id)
  if (!element) throw new Error(`Missing control: ${id}`)
  return element
}

function submitDraftForm() {
  const form = byId('transfer-amount').closest('form')
  if (!form) throw new Error('Expected transfer form')
  fireEvent.submit(form)
}

function fillTransferDraft(destinationId = savings.id, amount = '15.00', memo = 'Rent') {
  fireEvent.change(byId('transfer-destination'), { target: { value: destinationId } })
  fireEvent.change(byId('transfer-amount'), { target: { value: amount } })
  fireEvent.change(byId('transfer-memo'), { target: { value: memo } })
}

beforeEach(() => {
  vi.restoreAllMocks()
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('TransfersPage recovery and validation branches', () => {
  it('handles interrupted lookup, 404 unknown status, Send again with the same key, and source reset', async () => {
    const firstPost = deferred<Transfer>()
    const firstLookup = deferred<Transfer>()
    const createTransfer = vi
      .spyOn(api, 'createTransfer')
      .mockReturnValueOnce(firstPost.promise)
      .mockResolvedValueOnce(postedTransfer)
    const transferByKey = vi
      .spyOn(api, 'transferByKey')
      .mockReturnValueOnce(firstLookup.promise)
      .mockRejectedValueOnce(new ApiFailure('Missing transfer', 'TRANSFER_NOT_FOUND', 404))
    const onCompleted = vi.fn()

    renderTransfers(
      <TransfersPage
        accounts={[checking, savings]}
        beneficiaries={[]}
        transfers={[]}
        user={customer}
        onCompleted={onCompleted}
      />,
    )

    fillTransferDraft()
    submitDraftForm()
    expect(screen.getByRole('status').textContent).toContain(translate('transfers.posting'))
    submitDraftForm()
    expect(createTransfer).toHaveBeenCalledOnce()

    firstPost.reject(new ApiFailure('Unavailable', 'INTERNAL_ERROR', 503))
    expect(await screen.findByRole('heading', { name: translate('transfers.awaiting') })).toBeTruthy()
    const retryButton = screen.getByRole('button', { name: translate('transfers.retrySame') })
    expect(document.activeElement).toBe(retryButton)
    submitDraftForm()
    expect(createTransfer).toHaveBeenCalledOnce()

    fireEvent.click(screen.getByRole('button', { name: translate('transfers.checkStatus') }))
    expect(screen.getByRole('status').textContent).toContain(translate('transfers.checking'))
    firstLookup.reject(new ApiFailure('Network down', 'API_UNAVAILABLE', 0))
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: translate('transfers.retrySame') })),
    )

    fireEvent.click(screen.getByRole('button', { name: translate('transfers.checkStatus') }))
    expect(await screen.findByRole('heading', { name: translate('transfers.unknown') })).toBeTruthy()
    expect(screen.getByText(translate('transfers.unknownHelp'))).toBeTruthy()
    const sendAgain = screen.getByRole('button', { name: translate('transfers.sendAgain') })
    expect(document.activeElement).toBe(sendAgain)
    submitDraftForm()
    expect(createTransfer).toHaveBeenCalledOnce()

    fireEvent.click(sendAgain)
    expect(await screen.findByRole('heading', { name: translate('transfers.posted') })).toBeTruthy()
    expect(screen.getByText(translate('transfers.reference', { reference: postedTransfer.id }))).toBeTruthy()
    expect(onCompleted).toHaveBeenCalledOnce()
    expect(createTransfer).toHaveBeenCalledTimes(2)
    expect(createTransfer.mock.calls[1][1]).toBe(createTransfer.mock.calls[0][1])
    expect(transferByKey.mock.calls.map(([key]) => key)).toEqual([
      createTransfer.mock.calls[0][1],
      createTransfer.mock.calls[0][1],
    ])

    fillTransferDraft()
    fireEvent.change(byId('transfer-source'), { target: { value: savings.id } })
    expect((byId('transfer-destination') as HTMLSelectElement).value).toBe('')
  })

  it('renders rejected state with editable draft and clears awaiting state when changing source', async () => {
    vi.spyOn(api, 'createTransfer')
      .mockRejectedValueOnce(new ApiFailure('Insufficient funds', 'INSUFFICIENT_FUNDS', 409))
      .mockRejectedValueOnce(new ApiFailure('Timeout', 'REQUEST_FAILED', 408))

    renderTransfers(
      <TransfersPage
        accounts={[checking, savings]}
        beneficiaries={[]}
        transfers={[]}
        user={customer}
        onCompleted={vi.fn()}
      />,
    )

    fillTransferDraft()
    submitDraftForm()
    const rejectedHeading = await screen.findByRole('heading', { name: translate('transfers.rejected') })
    expect(document.activeElement).toBe(rejectedHeading)
    expect(screen.getByText(translate('errors.INSUFFICIENT_FUNDS'))).toBeTruthy()
    expect((byId('transfer-amount') as HTMLInputElement).disabled).toBe(false)

    submitDraftForm()
    expect(await screen.findByRole('heading', { name: translate('transfers.awaiting') })).toBeTruthy()
    fireEvent.change(byId('transfer-source'), { target: { value: savings.id } })
    expect(screen.queryByRole('heading', { name: translate('transfers.awaiting') })).toBeNull()
    expect(screen.getByRole('button', { name: translate('transfers.reviewAndSend') })).toBeTruthy()
  })

  it('validates missing destination, supports custom beneficiary aliases, and handles empty destinations', () => {
    const customBeneficiary: Beneficiary = {
      id: 'beneficiary-custom',
      alias: 'Shared household',
      destinationAccountId: 'account-riley-savings',
      destinationAccountName: dataStringFrom(model, 'accountNames', 'account-riley-savings'),
      maskedAccountNumber: '**** 6401',
      createdAt: '2026-12-06T12:00:00.000Z',
    }

    renderTransfers(
      <TransfersPage
        accounts={[checking, savings]}
        beneficiaries={[customBeneficiary]}
        transfers={[]}
        user={customer}
        onCompleted={vi.fn()}
      />,
    )

    expect(screen.getByRole('option', { name: /Shared household/ })).toBeTruthy()
    fireEvent.change(byId('transfer-amount'), { target: { value: '12.00' } })
    submitDraftForm()
    expect(byId('transfer-destination').getAttribute('aria-invalid')).toBe('true')
    expect(byId('transfer-destination').getAttribute('aria-describedby')).toBe('transfer-destination-error')
    expect(screen.getByText(translate('transfers.destinationRequired'))).toBeTruthy()
    expect(document.activeElement).toBe(byId('transfer-destination'))

    cleanup()
    renderTransfers(
      <TransfersPage
        accounts={[checking, makeAccount('account-avery-savings', 'FROZEN')]}
        beneficiaries={[]}
        transfers={[]}
        user={customer}
        onCompleted={vi.fn()}
      />,
    )
    expect(screen.getByText(translate('transfers.addBeneficiary'))).toBeTruthy()
    expect(
      (screen.getByRole('button', { name: translate('transfers.reviewAndSend') }) as HTMLButtonElement).disabled,
    ).toBe(true)

    cleanup()
    renderTransfers(
      <TransfersPage accounts={[]} beneficiaries={[]} transfers={[]} user={auditor} onCompleted={vi.fn()} />,
    )
    expect(screen.getByText(translate('transfers.readOnly'))).toBeTruthy()
  })
})
