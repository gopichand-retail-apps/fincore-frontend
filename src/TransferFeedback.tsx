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
}

export function TransferFeedback({ state, canReview, onRetry }: TransferFeedbackProps) {
  const { model, t } = useContent()
  const heading = useRef<HTMLHeadingElement>(null)
  const retry = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (state.kind === 'awaiting') retry.current?.focus()
    if (state.kind === 'posted' || state.kind === 'rejected') heading.current?.focus()
  }, [state.kind])

  if (state.kind === 'awaiting') {
    return (
      <>
        <div className="form-error" role="alert">
          <h4>{t('transfers.awaiting')}</h4>
          <p>{errorMessage(model, t, state.error)}</p>
        </div>
        <button type="button" ref={retry} className="primary-button transfer-submit" onClick={onRetry}>
          <RotateCw size={16} /> {t('transfers.retrySame')}
        </button>
      </>
    )
  }

  if (state.kind === 'confirming') {
    return (
      <p className="primary-button" role="status">
        <RotateCw className="button-spin" size={16} /> {t('transfers.posting')}
      </p>
    )
  }

  return (
    <>
      {state.kind === 'rejected' && (
        <div className="form-error" role="alert">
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
