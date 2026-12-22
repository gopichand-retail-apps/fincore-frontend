// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, ApiFailure, type Transfer } from './api'
import { useTransferIntent } from './transfer-intent'

const draft = { sourceAccountId: 'source', destinationAccountId: 'destination', amountMinor: 100, memo: 'Draft' }
const posted: Transfer = {
  ...draft,
  id: 'posted-reference',
  sourceAccountName: 'Source',
  destinationName: 'Destination',
  currency: 'USD',
  status: 'COMPLETED',
  createdAt: '2026-12-06T12:00:00Z',
  duplicate: true,
}

function deferredTransfer() {
  let resolve!: (transfer: Transfer) => void
  let reject!: (failure: unknown) => void
  const promise = new Promise<Transfer>((onResolve, onReject) => {
    resolve = onResolve
    reject = onReject
  })
  return { promise, resolve, reject }
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('confirmed transfer intent', () => {
  it.each([
    new ApiFailure('Network error', 'API_UNAVAILABLE', 0),
    new ApiFailure('Request timed out', 'REQUEST_FAILED', 408),
    new ApiFailure('Server unavailable', 'INTERNAL_ERROR', 503),
    new DOMException('Timed out before sending', 'TimeoutError'),
  ])('preserves the confirmed key after %s', async (failure) => {
    vi.spyOn(api, 'transferByKey').mockRejectedValueOnce(new ApiFailure('Missing', 'TRANSFER_NOT_FOUND', 404))
    const send = vi.spyOn(api, 'createTransfer').mockRejectedValueOnce(failure).mockResolvedValueOnce(posted)
    const onPosted = vi.fn()
    const { result } = renderHook(() => useTransferIntent(onPosted))

    act(() => result.current.confirm(draft))
    await waitFor(() => expect(result.current.state.kind).toBe('awaiting'))
    act(() => result.current.confirm(draft))
    expect(send).toHaveBeenCalledOnce()
    act(() => result.current.retry())
    await waitFor(() => expect(result.current.state).toEqual({ kind: 'posted', transfer: posted }))

    expect(send.mock.calls[1].slice(0, 2)).toEqual(send.mock.calls[0].slice(0, 2))
    expect(send.mock.calls[1][2]).not.toBe(send.mock.calls[0][2])
    expect(onPosted).toHaveBeenCalledOnce()
  })

  it('blocks edits until settlement, uses a fresh key after business rejection and aborts late work on unmount', async () => {
    const onPosted = vi.fn()
    const finalResponse = deferredTransfer()
    const send = vi
      .spyOn(api, 'createTransfer')
      .mockRejectedValueOnce(new ApiFailure('Network error', 'API_UNAVAILABLE', 0))
      .mockRejectedValueOnce(new ApiFailure('Rejected', 'INSUFFICIENT_FUNDS', 409))
      .mockReturnValueOnce(finalResponse.promise)
    const { result, unmount } = renderHook(() => useTransferIntent(onPosted))

    act(() => result.current.retry())
    act(() => result.current.confirm(draft))
    await waitFor(() => expect(result.current.state.kind).toBe('awaiting'))
    act(() => result.current.revise())
    const changed = { ...draft, amountMinor: 200 }
    act(() => result.current.confirm(changed))
    expect(send).toHaveBeenCalledOnce()
    vi.spyOn(api, 'transferByKey').mockRejectedValueOnce(new ApiFailure('Missing', 'TRANSFER_NOT_FOUND', 404))
    act(() => result.current.retry())
    await waitFor(() => expect(result.current.state.kind).toBe('rejected'))
    act(() => result.current.confirm(changed))
    act(() => result.current.confirm(changed))
    expect(send.mock.calls.map((call) => call[0])).toEqual([draft, draft, changed])
    expect(new Set(send.mock.calls.map((call) => call[1])).size).toBe(2)

    unmount()
    expect(send.mock.calls[2][2]?.aborted).toBe(true)
    await act(async () => finalResponse.resolve(posted))
    expect(onPosted).not.toHaveBeenCalled()
  })

  it('blocks edits during submission and ignores a failed response after leaving the form', async () => {
    const onPosted = vi.fn()
    const response = deferredTransfer()
    const send = vi.spyOn(api, 'createTransfer').mockReturnValue(response.promise)
    const { result, unmount } = renderHook(() => useTransferIntent(onPosted))
    act(() => {
      result.current.confirm(draft)
      result.current.confirm(draft)
      result.current.revise()
    })
    expect(result.current.state.kind).toBe('confirming')
    expect(send).toHaveBeenCalledOnce()
    unmount()
    await act(async () => response.reject(new Error('Late reply')))
    expect(onPosted).not.toHaveBeenCalled()
  })

  it('checks the original key, distinguishes missing and unreachable status, and recovers without a second POST', async () => {
    const send = vi.spyOn(api, 'createTransfer').mockRejectedValue(new ApiFailure('Network', 'API_UNAVAILABLE', 0))
    const check = vi
      .spyOn(api, 'transferByKey')
      .mockRejectedValueOnce(new ApiFailure('Network', 'API_UNAVAILABLE', 0))
      .mockRejectedValueOnce(new ApiFailure('Missing transfer', 'TRANSFER_NOT_FOUND', 404))
      .mockResolvedValueOnce({ ...posted, duplicate: false })
    const onPosted = vi.fn()
    const { result } = renderHook(() => useTransferIntent(onPosted))

    act(() => result.current.check())
    act(() => result.current.confirm(draft))
    await waitFor(() => expect(result.current.state.kind).toBe('awaiting'))
    act(() => result.current.check())
    expect(result.current.state.kind).toBe('checking')
    await waitFor(() => expect(result.current.state.kind).toBe('awaiting'))
    act(() => result.current.check())
    await waitFor(() => expect(result.current.state.kind).toBe('unknown'))
    act(() => result.current.check())
    await waitFor(() => expect(result.current.state.kind).toBe('posted'))

    expect(check.mock.calls.map(([key]) => key)).toEqual(Array(3).fill(send.mock.calls[0][1]))
    expect(send).toHaveBeenCalledOnce()
    expect(onPosted).toHaveBeenCalledOnce()
  })

  it('resends the original confirmed request after a missing lookup', async () => {
    const send = vi
      .spyOn(api, 'createTransfer')
      .mockRejectedValueOnce(new ApiFailure('Unavailable', 'INTERNAL_ERROR', 503))
      .mockResolvedValueOnce(posted)
    vi.spyOn(api, 'transferByKey').mockRejectedValue(new ApiFailure('Missing', 'TRANSFER_NOT_FOUND', 404))
    const { result } = renderHook(() => useTransferIntent(vi.fn()))

    act(() => result.current.confirm(draft))
    await waitFor(() => expect(result.current.state.kind).toBe('awaiting'))
    act(() => result.current.check())
    await waitFor(() => expect(result.current.state.kind).toBe('unknown'))
    act(() => result.current.retry())
    await waitFor(() => expect(result.current.state.kind).toBe('posted'))
    expect(send.mock.calls[1].slice(0, 2)).toEqual(send.mock.calls[0].slice(0, 2))
  })
})

it('ignores a late reply after sign-out and never resends on lookup timeout', async () => {
  const late = deferredTransfer()
  const send = vi
    .spyOn(api, 'createTransfer')
    .mockReturnValueOnce(late.promise)
    .mockRejectedValueOnce(new Error('lost'))
  vi.spyOn(api, 'transferByKey').mockRejectedValueOnce(new DOMException('Lookup timeout', 'TimeoutError'))
  const complete = vi.fn()
  const { result } = renderHook(() => useTransferIntent(complete))
  act(() => result.current.confirm(draft))
  act(() => result.current.reset())
  act(() => result.current.confirm(draft))
  await act(async () => late.resolve(posted))
  await waitFor(() => expect(result.current.state.kind).toBe('awaiting'))
  act(() => result.current.retry())
  await waitFor(() => expect(result.current.state.kind).toBe('awaiting'))
  expect(send).toHaveBeenCalledTimes(2)
  expect(complete).not.toHaveBeenCalled()
})
