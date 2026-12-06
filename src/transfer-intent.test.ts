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

  it('uses a fresh key after edit or business rejection and aborts late work on unmount', async () => {
    const onPosted = vi.fn()
    const finalResponse = Promise.withResolvers<Transfer>()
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
    await waitFor(() => expect(result.current.state.kind).toBe('rejected'))
    act(() => result.current.confirm(changed))
    act(() => result.current.confirm(changed))
    expect(send.mock.calls.map((call) => call[0])).toEqual([draft, changed, changed])
    expect(new Set(send.mock.calls.map((call) => call[1])).size).toBe(3)

    unmount()
    expect(send.mock.calls[2][2]?.aborted).toBe(true)
    await act(async () => finalResponse.resolve(posted))
    expect(onPosted).not.toHaveBeenCalled()
  })

  it('blocks edits during submission and ignores a failed response after leaving the form', async () => {
    const onPosted = vi.fn()
    const response = Promise.withResolvers<Transfer>()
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
})
