import WorkspaceTransfers from './TransfersPage'
import { useTransferIntent } from './transfer-intent'
export default function TransfersPage({
  onCompleted,
  ...props
}: Omit<Parameters<typeof WorkspaceTransfers>[0], 'intent'> & { onCompleted: () => void }) {
  const intent = useTransferIntent(onCompleted)
  return <WorkspaceTransfers {...props} intent={intent} />
}
