import { useMemo, useState } from 'react'
import { AnimatePresence } from 'framer-motion'
import { useSession } from '@/components/Session'
import { positiveExactAmount } from '@/lib/quote'
import { RAIL_CHAINS, railChain, txUrl, type RailChainId } from '@/lib/chains'
import { addActivity, updateActivity } from '@/lib/activity'
import { GATEWAY_WALLET } from '@/lib/paymentChecks'
import { approvalGuard,isApproval } from '@/lib/approvalGuard'
import { tokenAddress } from '@/lib/tokens'
import { appKit, useAdapter } from '@/lib/appkit'
import { logWalletError, parseOnchainError, type ParsedError } from '@/lib/errors'
import { acquireWalletLock, releaseWalletLock, useWalletLock } from '@/lib/walletLock'
import { useBalances } from '@/hooks/useBalances'
import { AmountInput } from '@/components/AmountInput'
import { ChainSelect } from '@/components/Selectors'
import { ErrorNotice, ExplorerLink, Field, Notice, PrimaryButton } from '@/components/ui'

export function DepositForm({ onDone }: { onDone: () => void }) {
  const { address } = useSession()
  const getAdapter = useAdapter()
  const balances = useBalances(address)

  const [chainId, setChainId] = useState<RailChainId>(RAIL_CHAINS[0].id)
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ParsedError | null>(null)
  const lock = useWalletLock()
  const [done, setDone] = useState<{ amount: string; url?: string } | null>(null)

  const balance = balances.get(chainId, 'USDC')
  const chain = railChain(chainId)

  const parsed = useMemo(() => {
    return positiveExactAmount(amount, 6)
  }, [amount])

  const insufficient = Boolean(parsed && balance && parsed.gt(balance))
  const canDeposit = Boolean(address && chain && parsed?.isPositive() && balance) && !insufficient && !busy && !lock.busy

  async function onDeposit() {
    if (!canDeposit || !address || !chain || !parsed) return
    if (!await acquireWalletLock('Gateway deposit')) return
    setBusy(true)
    setError(null)
    setDone(null)
    const id = addActivity(address, {
      kind: 'gateway-deposit',
      status: 'pending',
      token: 'USDC',
      amount: parsed.toString(),
      chainId,
    })
    if (!id) {releaseWalletLock();setBusy(false);return}
    let attempted=false
    try {
      const adapter = await getAdapter(chainId,address,undefined,approvalGuard({[tokenAddress('USDC',chainId)!]:parsed.raw},{chainId,owner:address,spenders:{[tokenAddress('USDC',chainId)!]:[GATEWAY_WALLET]}}),[chainId],event=>{if(!isApproval(event.data))updateActivity(address,id,{txHash:event.hash,txUrl:txUrl(chainId,event.hash)})})
      attempted=true
      const result = await appKit.unifiedBalance.deposit({
        from: { adapter, chain: chain.kit },
        amount: parsed.toString(),
        allowanceStrategy: 'approve',
      })
      const url = result.explorerUrl ?? txUrl(chainId, result.txHash)
      updateActivity(address, id, { status: 'pending', txHash: result.txHash, txUrl: url, note:'Awaiting transaction receipt and Gateway balance confirmation.' })
      setDone({ amount: result.amount, url })
      setAmount('')
      void balances.refetch()
      onDone()
    } catch (e) {
      logWalletError('gateway deposit', e)
      const p = parseOnchainError(e)
      updateActivity(address, id, {status:attempted?'pending':'cancelled',error:p.message})
      setError(p)
    } finally {
      releaseWalletLock()
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <Field label="Deposit from">
        <ChainSelect label="Deposit network" value={chainId} onChange={setChainId} />
      </Field>
      <Field label="Amount">
        <AmountInput value={amount} onChange={setAmount} symbol="USDC" balance={balance} balanceLabel={`Wallet on ${chain?.short}`} />
      </Field>
      <AnimatePresence initial={false}>
        {balances.unreadable(chainId, 'USDC') && (
          <Notice key="unreadable" tone="warn">
            We couldn't read your USDC balance on {chain?.name}, so the amount can't be checked. Try again in a moment.
          </Notice>
        )}
        {insufficient && (
          <Notice key="insufficient" tone="danger">
            Amount is higher than your USDC balance on {chain?.name}.
          </Notice>
        )}
        {error && <ErrorNotice key="error" error={error} />}
      </AnimatePresence>
      <PrimaryButton onClick={() => void onDeposit()} disabled={!canDeposit} loading={busy}>
        {busy ? 'Depositing…' : 'Deposit USDC to Gateway'}
      </PrimaryButton>
      <AnimatePresence initial={false}>
        {done && (
          <Notice key="done" tone="success">
            Deposit submitted: {done.amount} USDC. It appears in your unified balance after confirmation. {done.url && <ExplorerLink href={done.url} />}
          </Notice>
        )}
      </AnimatePresence>
    </div>
  )
}
