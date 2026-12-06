import { useEffect, useRef, useState } from 'react'
import { api, ApiFailure, type Transfer } from './api'

export type TransferDraft = Parameters<typeof api.createTransfer>[0]

interface TransferIntent {
  key: string
  draft: TransferDraft
}

export type TransferState =
  | { kind: 'draft' }
  | { kind: 'confirming' }
  | { kind: 'awaiting'; intent: TransferIntent; error: unknown }
  | { kind: 'posted'; transfer: Transfer }
  | { kind: 'rejected'; error: unknown }

const confirmationTimeoutMs = 15_000

function isBusinessRejection(error: unknown): boolean {
  return error instanceof ApiFailure && error.status >= 400 && error.status < 500 && error.status !== 408
}

export function useTransferIntent(onPosted: () => void) {
  const [state, setState] = useState<TransferState>({ kind: 'draft' })
  const activeRequest = useRef<AbortController | null>(null)

  useEffect(() => () => activeRequest.current?.abort(), [])

  function revise() {
    if (!activeRequest.current) setState({ kind: 'draft' })
  }

  async function send(intent: TransferIntent) {
    if (activeRequest.current) return
    const controller = new AbortController()
    activeRequest.current = controller
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(confirmationTimeoutMs)])
    setState({ kind: 'confirming' })
    try {
      const transfer = await api.createTransfer(intent.draft, intent.key, signal)
      if (controller.signal.aborted) return
      setState({ kind: 'posted', transfer })
      onPosted()
    } catch (error) {
      if (controller.signal.aborted) return
      setState(isBusinessRejection(error) ? { kind: 'rejected', error } : { kind: 'awaiting', intent, error })
    } finally {
      activeRequest.current = null
    }
  }

  function confirm(draft: TransferDraft) {
    if (state.kind === 'draft' || state.kind === 'posted' || state.kind === 'rejected') {
      void send({ key: crypto.randomUUID(), draft })
    }
  }

  function retry() {
    if (state.kind === 'awaiting') void send(state.intent)
  }

  return { state, revise, confirm, retry }
}
