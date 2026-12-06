import type { FormEvent } from 'react'
import { ArrowLeftRight, CircleAlert, ShieldCheck } from 'lucide-react'
import type { Account } from './api'
import { useContent } from './content-context'
import { dataStringFrom } from './content-schema'
import { formatMoney } from './format'
import { TransferFeedback } from './TransferFeedback'
import type { TransferState } from './transfer-intent'

export interface DestinationOption {
  id: string
  label: string
  accountName: string
  maskedAccountNumber: string
}

export interface TransferFieldErrors {
  source: string
  destination: string
  amount: string
}

interface TransferFormViewProps {
  accounts: Account[]
  destinations: DestinationOption[]
  isCustomer: boolean
  canTransfer: boolean
  sourceAccount: Account | undefined
  sourceId: string
  destinationId: string
  amount: string
  memo: string
  fieldErrors: TransferFieldErrors
  state: TransferState
  busy: boolean
  onRetry: () => void
  onCheck: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onSourceChange: (value: string) => void
  onDestinationChange: (value: string) => void
  onAmountChange: (value: string) => void
  onMemoChange: (value: string) => void
}

export function TransferFormView({
  accounts,
  destinations,
  isCustomer,
  canTransfer,
  sourceAccount,
  sourceId,
  destinationId,
  amount,
  memo,
  fieldErrors,
  state,
  busy,
  onRetry,
  onCheck,
  onSubmit,
  onSourceChange,
  onDestinationChange,
  onAmountChange,
  onMemoChange,
}: TransferFormViewProps) {
  const { model, t } = useContent()

  return (
    <section className="panel transfer-panel" aria-labelledby="transfer-form-title">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">{t('transfers.formEyebrow')}</p>
          <h3 id="transfer-form-title">{t('transfers.formTitle')}</h3>
        </div>
        <span className="panel-icon">
          <ArrowLeftRight size={18} />
        </span>
      </div>

      {canTransfer ? (
        <form className="transfer-form" noValidate onSubmit={onSubmit}>
          <label className="field-label" htmlFor="transfer-source">
            <span>{t('transfers.fromAccount')}</span>
            <select
              id="transfer-source"
              disabled={busy}
              aria-describedby={fieldErrors.source ? 'transfer-source-error' : undefined}
              aria-invalid={Boolean(fieldErrors.source)}
              value={sourceId}
              onChange={(event) => onSourceChange(event.currentTarget.value)}
            >
              {accounts.map((account) => (
                <option key={account.id} value={account.id} disabled={account.status !== 'ACTIVE'}>
                  {dataStringFrom(model, 'accountNames', account.id)} · {account.maskedAccountNumber} ·{' '}
                  {formatMoney(account.balanceMinor, account.currency, model.locale)}
                </option>
              ))}
            </select>
            {sourceAccount && (
              <small>
                {t('transfers.available', {
                  amount: formatMoney(sourceAccount.balanceMinor, sourceAccount.currency, model.locale),
                })}
              </small>
            )}
            {fieldErrors.source && (
              <small className="form-error" id="transfer-source-error" role="alert">
                {fieldErrors.source}
              </small>
            )}
          </label>

          <label className="field-label" htmlFor="transfer-destination">
            <span>{t('transfers.toAccount')}</span>
            <select
              id="transfer-destination"
              disabled={busy}
              aria-describedby={fieldErrors.destination ? 'transfer-destination-error' : undefined}
              aria-invalid={Boolean(fieldErrors.destination)}
              value={destinationId}
              onChange={(event) => onDestinationChange(event.currentTarget.value)}
            >
              <option value="" disabled>
                {t('transfers.chooseDestination')}
              </option>
              {destinations.map((destination) => (
                <option key={destination.id} value={destination.id}>
                  {destination.label} · {destination.maskedAccountNumber}
                </option>
              ))}
            </select>
            {destinations.length === 0 && <small>{t('transfers.addBeneficiary')}</small>}
            {fieldErrors.destination && (
              <small className="form-error" id="transfer-destination-error" role="alert">
                {fieldErrors.destination}
              </small>
            )}
          </label>

          <label className="field-label" htmlFor="transfer-amount">
            <span>{t('transfers.amount')}</span>
            <span className="input-with-suffix">
              <input
                id="transfer-amount"
                disabled={busy}
                aria-describedby={
                  fieldErrors.amount ? 'transfer-amount-help transfer-amount-error' : 'transfer-amount-help'
                }
                aria-invalid={Boolean(fieldErrors.amount)}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                placeholder={t('transfers.amountPlaceholder')}
                maxLength={12}
                required
                value={amount}
                onChange={(event) => onAmountChange(event.currentTarget.value)}
              />
              <span>{t('transfers.currency')}</span>
            </span>
            <small id="transfer-amount-help">{t('transfers.amountHelp')}</small>
            {fieldErrors.amount && (
              <small className="form-error" id="transfer-amount-error" role="alert">
                {fieldErrors.amount}
              </small>
            )}
          </label>

          <label className="field-label" htmlFor="transfer-memo">
            <span>
              {t('transfers.memo')} <small>{t('transfers.optional')}</small>
            </span>
            <input
              id="transfer-memo"
              disabled={busy}
              type="text"
              maxLength={120}
              placeholder={t('transfers.memoPlaceholder')}
              value={memo}
              onChange={(event) => onMemoChange(event.currentTarget.value)}
            />
          </label>

          <TransferFeedback state={state} canReview={destinations.length > 0} onRetry={onRetry} onCheck={onCheck} />
        </form>
      ) : (
        <TransferAccessState isCustomer={isCustomer} />
      )}
    </section>
  )
}

function TransferAccessState({ isCustomer }: { isCustomer: boolean }) {
  const { t } = useContent()
  const Icon = isCustomer ? CircleAlert : ShieldCheck

  return (
    <div className="read-only-state">
      <span className="empty-state-icon">
        <Icon size={19} />
      </span>
      <strong>{isCustomer ? t('transfers.noDestination') : t('transfers.readOnly')}</strong>
      <span>{isCustomer ? t('transfers.addBeneficiaryFirst') : t('transfers.customerOnly')}</span>
    </div>
  )
}
