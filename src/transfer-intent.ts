import { useEffect, useRef, useState } from 'react'
import { api, ApiFailure, type Transfer } from './api'

export type TransferDraft = Parameters<typeof api.createTransfer>[0]

interface TransferIntent {
  key: string
  draft: TransferDraft
}

export type TransferState =
  | { kind: 'draft' }
  | { kind: 'confirming'; intent: TransferIntent }
  | { kind: 'checking'; intent: TransferIntent }
  | { kind: 'awaiting'; intent: TransferIntent; error: unknown }
  | { kind: 'unknown'; intent: TransferIntent }
  | { kind: 'posted'; transfer: Transfer }
  | { kind: 'rejected'; error: unknown }

const confirmationTimeoutMs = 15_000

function isBusinessRejection(error: unknown): boolean {
  return error instanceof ApiFailure && error.status >= 400 && error.status < 500 && error.status !== 408
}

function statusFailure(intent: TransferIntent, error: unknown): TransferState {
  return error instanceof ApiFailure && error.status === 404 && error.code === 'TRANSFER_NOT_FOUND'
    ? { kind: 'unknown', intent }
    : { kind: 'awaiting', intent, error }
}

export function useTransferIntent(onPosted: () => void) {
  const [state, setState] = useState<TransferState>({ kind: 'draft' })
  const activeRequest = useRef<AbortController | null>(null)
  const busy = state.kind === 'confirming' || state.kind === 'checking'

  useEffect(() => () => activeRequest.current?.abort(), [])

  function reset() {
    activeRequest.current?.abort()
    activeRequest.current = null
    setState({ kind: 'draft' })
  }

  function revise() {
    if (state.kind !== 'awaiting' && state.kind !== 'unknown' && !activeRequest.current) setState({ kind: 'draft' })
  }

  async function resolve(intent: TransferIntent, action: 'send' | 'check' | 'retry') {
    if (activeRequest.current) return
    const controller = new AbortController()
    activeRequest.current = controller
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(confirmationTimeoutMs)])
    let checking = action !== 'send'
    setState({ kind: checking ? 'checking' : 'confirming', intent })
    try {
      let transfer = checking
        ? await api.transferByKey(intent.key, signal).catch((error: unknown) => {
            if (controller.signal.aborted || action !== 'retry' || statusFailure(intent, error).kind !== 'unknown')
              throw error
            checking = false
            setState({ kind: 'confirming', intent })
            return undefined
          })
        : undefined
      transfer ??= await api.createTransfer(intent.draft, intent.key, signal)
      if (controller.signal.aborted) return
      setState({ kind: 'posted', transfer })
      onPosted()
    } catch (error) {
      if (controller.signal.aborted) return
      if (checking) {
        setState(statusFailure(intent, error))
      } else {
        setState(isBusinessRejection(error) ? { kind: 'rejected', error } : { kind: 'awaiting', intent, error })
      }
    } finally {
      if (activeRequest.current === controller) activeRequest.current = null
    }
  }

  function confirm(draft: TransferDraft) {
    if (state.kind === 'draft' || state.kind === 'posted' || state.kind === 'rejected') {
      void resolve({ key: crypto.randomUUID(), draft: Object.freeze({ ...draft }) }, 'send')
    }
  }

  function retry() {
    if (state.kind === 'awaiting' || state.kind === 'unknown')
      void resolve(state.intent, state.kind === 'unknown' ? 'send' : 'retry')
  }

  function check() {
    if (state.kind === 'awaiting' || state.kind === 'unknown') void resolve(state.intent, 'check')
  }

  return { state, busy, reset, revise, confirm, retry, check }
}
