import type { useTransferIntent } from './transfer-intent'
import { ShieldCheck } from 'lucide-react'
import type { Account, Beneficiary, DemoUser, Transfer } from './api'
import { useContent } from './content-context'
import { TransferFormPanel } from './TransferFormPanel'
import { TransferHistory } from './TransferHistory'

interface TransfersPageProps {
  accounts: Account[]
  beneficiaries: Beneficiary[]
  transfers: Transfer[]
  user: DemoUser
  intent: ReturnType<typeof useTransferIntent>
}

function TransfersPage({ accounts, beneficiaries, transfers, user, intent }: TransfersPageProps) {
  const { t } = useContent()
  const isCustomer = user.role === 'CUSTOMER'

  return (
    <section className="page-stack" aria-label={t('transfers.ariaLabel')}>
      <div className="page-intro-row">
        <div>
          <h2 className="section-title">{t('transfers.introTitle')}</h2>
          <p className="section-copy">{t('transfers.intro')}</p>
        </div>
        <span className="role-note">
          <ShieldCheck size={15} /> {t('transfers.noRails')}
        </span>
      </div>

      <div className="transfer-layout">
        <TransferFormPanel accounts={accounts} beneficiaries={beneficiaries} isCustomer={isCustomer} intent={intent} />

        <aside className="transfer-aside">
          <section className="transfer-note">
            <span className="transfer-note-icon">
              <ShieldCheck size={18} />
            </span>
            <h3>{t('transfers.balancedLedger')}</h3>
            <p>{t('transfers.atomicExplanation')}</p>
            <div className="transfer-note-rule">
              <span>{t('transfers.debit')}</span>
              <i />
              <span>{t('transfers.credit')}</span>
            </div>
          </section>
          <TransferHistory accounts={accounts} transfers={transfers} isCustomer={isCustomer} />
        </aside>
      </div>
    </section>
  )
}

export default TransfersPage
