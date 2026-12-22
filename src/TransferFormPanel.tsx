import { useState, type FormEvent } from 'react'
import type { Account, Beneficiary } from './api'
import { useContent } from './content-context'
import { dataString, dataStringFrom, dataStringRecord } from './content-schema'
import { formatMoney, parseMoneyToMinor } from './format'
import { TransferFormView, type DestinationOption } from './TransferFormView'
import type { useTransferIntent } from './transfer-intent'

interface TransferFormPanelProps {
  accounts: Account[]
  beneficiaries: Beneficiary[]
  isCustomer: boolean
  intent: ReturnType<typeof useTransferIntent>
}

export function TransferFormPanel({ accounts, beneficiaries, isCustomer, intent }: TransferFormPanelProps) {
  const { model, t } = useContent()
  const pending = 'intent' in intent.state ? intent.state.intent.draft : undefined
  const [sourceId, setSourceId] = useState(pending?.sourceAccountId ?? accounts[0]?.id ?? '')
  const [destinationId, setDestinationId] = useState(pending?.destinationAccountId ?? '')
  const [amount, setAmount] = useState(pending ? (pending.amountMinor / 100).toFixed(2) : '')
  const [memo, setMemo] = useState(pending?.memo ?? '')
  const [fieldErrors, setFieldErrors] = useState({ source: '', destination: '', amount: '' })
  const [lastKind, setLastKind] = useState(intent.state.kind)
  if (intent.state.kind !== lastKind) {
    setLastKind(intent.state.kind)
    if (intent.state.kind === 'posted') {
      setAmount('')
      setMemo('')
    }
  }
  const sourceAccount = accounts.find((account) => account.id === sourceId)
  const destinations = buildDestinations(accounts, beneficiaries, sourceId, model)
  const destinationValid = destinations.some((destination) => destination.id === destinationId)
  const currency = dataString(model, 'currency.code')
  const hasNoDestination = accounts.length < 2 && beneficiaries.length === 0
  const canTransfer = isCustomer && !hasNoDestination

  function submitTransfer(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    if (intent.busy || intent.state.kind === 'awaiting' || intent.state.kind === 'unknown') return
    const amountMinor = parseMoneyToMinor(amount, model.locale)
    const nextFieldErrors = { source: '', destination: '', amount: '' }
    if (!sourceAccount || sourceAccount.status !== 'ACTIVE') {
      nextFieldErrors.source = t('transfers.sourceUnavailable')
    }
    if (!destinationValid) {
      nextFieldErrors.destination = t('transfers.destinationRequired')
    }
    if (amountMinor === null) {
      nextFieldErrors.amount = t('transfers.amountInvalid', {
        minimum: formatMoney(1, currency, model.locale),
        maximum: formatMoney(25_000_000, currency, model.locale),
      })
    } else if (sourceAccount && amountMinor > sourceAccount.balanceMinor) {
      nextFieldErrors.amount = t('transfers.overBalance')
    }

    if (amountMinor === null || Object.values(nextFieldErrors).some(Boolean)) {
      setFieldErrors(nextFieldErrors)
      intent.revise()
      const firstInvalidField = nextFieldErrors.source
        ? 'transfer-source'
        : nextFieldErrors.destination
          ? 'transfer-destination'
          : 'transfer-amount'
      document.getElementById(firstInvalidField)?.focus()
      return
    }

    setFieldErrors({ source: '', destination: '', amount: '' })
    intent.confirm({ sourceAccountId: sourceId, destinationAccountId: destinationId, amountMinor, memo: memo.trim() })
  }

  return (
    <TransferFormView
      accounts={accounts}
      destinations={destinations}
      isCustomer={isCustomer}
      canTransfer={canTransfer}
      sourceAccount={sourceAccount}
      sourceId={sourceId}
      destinationId={destinationId}
      amount={amount}
      memo={memo}
      fieldErrors={fieldErrors}
      state={intent.state}
      busy={Boolean(pending)}
      onRetry={intent.retry}
      onCheck={intent.check}
      onSubmit={submitTransfer}
      onSourceChange={(value) => {
        setSourceId(value)
        setDestinationId('')
        setFieldErrors({ source: '', destination: '', amount: '' })
        intent.revise()
      }}
      onDestinationChange={(value) => {
        setDestinationId(value)
        setFieldErrors((current) => ({ ...current, destination: '' }))
        intent.revise()
      }}
      onAmountChange={(value) => {
        setAmount(value)
        setFieldErrors((current) => ({ ...current, amount: '' }))
        intent.revise()
      }}
      onMemoChange={(value) => {
        setMemo(value)
        intent.revise()
      }}
    />
  )
}

function buildDestinations(
  accounts: Account[],
  beneficiaries: Beneficiary[],
  sourceId: string,
  model: ReturnType<typeof useContent>['model'],
): DestinationOption[] {
  const destinations = new Map<string, DestinationOption>()
  const beneficiaryAliases = dataStringRecord(model, 'beneficiaryAliases')
  for (const account of accounts) {
    if (account.id === sourceId || account.status !== 'ACTIVE') continue
    destinations.set(account.id, {
      id: account.id,
      label: dataStringFrom(model, 'accountNames', account.id),
      accountName: dataStringFrom(model, 'accountNames', account.id),
      maskedAccountNumber: account.maskedAccountNumber,
    })
  }
  for (const beneficiary of beneficiaries) {
    destinations.set(beneficiary.destinationAccountId, {
      id: beneficiary.destinationAccountId,
      label: beneficiaryAliases[beneficiary.alias] ?? beneficiary.alias,
      accountName: dataStringFrom(model, 'accountNames', beneficiary.destinationAccountId),
      maskedAccountNumber: beneficiary.maskedAccountNumber,
    })
  }
  return [...destinations.values()].sort((left, right) => left.label.localeCompare(right.label))
}
