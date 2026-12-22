import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight } from 'lucide-react'
import type { Account, Transfer } from './api'
import { useContent } from './content-context'
import { dataStringFrom } from './content-schema'
import { formatDateTime, formatMoney } from './format'

interface TransferHistoryProps {
  accounts: Account[]
  transfers: Transfer[]
  isCustomer: boolean
}

export function TransferHistory({ accounts, transfers, isCustomer }: TransferHistoryProps) {
  const { model, t } = useContent()

  return (
    <section className="panel transfer-history" aria-labelledby="transfer-history-title">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">{t('transfers.latestActivity')}</p>
          <h3 id="transfer-history-title">{t('transfers.recent')}</h3>
        </div>
        <span className="panel-icon panel-icon-blue">
          <ArrowLeftRight size={17} />
        </span>
      </div>
      {transfers.length === 0 ? (
        <div className="empty-state compact-empty">
          <span className="empty-state-icon">
            <ArrowLeftRight size={18} />
          </span>
          <strong>{t('transfers.none')}</strong>
          <span>{t('transfers.noneDescription')}</span>
        </div>
      ) : (
        <ul className="activity-list">
          {transfers.slice(0, 6).map((transfer) => {
            const outgoing = isCustomer && accounts.some((account) => account.id === transfer.sourceAccountId)
            return (
              <li key={transfer.id}>
                <span className={`activity-icon${outgoing ? '' : ' activity-icon-in'}`}>
                  {outgoing ? <ArrowUpRight size={16} /> : <ArrowDownLeft size={16} />}
                </span>
                <span className="activity-copy">
                  <strong>
                    {dataStringFrom(
                      model,
                      'accountNames',
                      outgoing ? transfer.destinationAccountId : transfer.sourceAccountId,
                    )}
                  </strong>
                  <small>
                    {formatDateTime(transfer.createdAt, model.locale)} ·{' '}
                    {dataStringFrom(model, 'transferStatuses', transfer.status)}
                  </small>
                </span>
                <strong className={outgoing ? 'activity-amount' : 'activity-amount activity-amount-in'}>
                  {outgoing ? '−' : '+'}
                  {formatMoney(transfer.amountMinor, transfer.currency, model.locale)}
                </strong>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
