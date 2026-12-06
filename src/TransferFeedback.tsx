import { useEffect, useRef } from 'react'
import { ArrowLeftRight, Check, RotateCw } from 'lucide-react'
import { useContent } from './content-context'
import { dataStringFrom, errorMessage } from './content-schema'
import { formatMoney } from './format'
import type { TransferState } from './transfer-intent'

interface TransferFeedbackProps {
  state: TransferState
  canReview: boolean
  onRetry: () => void
  onCheck: () => void
}

export function TransferFeedback({ state, canReview, onRetry, onCheck }: TransferFeedbackProps) {
  const { model, t } = useContent()
  const heading = useRef<HTMLHeadingElement>(null)
  const retry = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (state.kind === 'awaiting' || state.kind === 'unknown') retry.current?.focus()
    if (state.kind === 'posted' || state.kind === 'rejected') heading.current?.focus()
  }, [state.kind])

  if (state.kind === 'awaiting' || state.kind === 'unknown') {
    const unknown = state.kind === 'unknown'
    return (
      <>
        <div className="form-error transfer-outcome" role="alert">
          <h4>{t(unknown ? 'transfers.unknown' : 'transfers.awaiting')}</h4>
          <p>{unknown ? t('transfers.unknownHelp') : errorMessage(model, t, state.error)}</p>
        </div>
        <div className="transfer-recovery-actions">
          <button type="button" ref={retry} className="primary-button transfer-submit" onClick={onRetry}>
            <RotateCw size={16} /> {t(unknown ? 'transfers.sendAgain' : 'transfers.retrySame')}
          </button>
          <button type="button" className="text-button" onClick={onCheck}>
            {t('transfers.checkStatus')}
          </button>
        </div>
      </>
    )
  }

  if (state.kind === 'confirming' || state.kind === 'checking') {
    return (
      <p className="refresh-note" role="status">
        <RotateCw className="button-spin" size={16} />
        {t(state.kind === 'checking' ? 'transfers.checking' : 'transfers.posting')}
      </p>
    )
  }

  return (
    <>
      {state.kind === 'rejected' && (
        <div className="form-error transfer-outcome" role="alert">
          <h4 ref={heading} tabIndex={-1}>
            {t('transfers.rejected')}
          </h4>
          <p>{errorMessage(model, t, state.error)}</p>
        </div>
      )}
      {state.kind === 'posted' && (
        <div className="transfer-success" role="status">
          <span>
            <Check size={16} />
          </span>
          <div>
            <h4 ref={heading} tabIndex={-1}>
              {t('transfers.posted')}
            </h4>
            <small>
              {formatMoney(state.transfer.amountMinor, state.transfer.currency, model.locale)} ·{' '}
              {dataStringFrom(model, 'accountNames', state.transfer.destinationAccountId)}
            </small>
            <small>{t('transfers.reference', { reference: state.transfer.id })}</small>
          </div>
        </div>
      )}
      <button type="submit" className="primary-button transfer-submit" disabled={!canReview}>
        <ArrowLeftRight size={16} /> {t('transfers.reviewAndSend')}
      </button>
    </>
  )
}
