import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { erc20Abi } from 'viem'
import { burnRecipientReason } from '@/lib/recipientGuard'
import { useWriteContract } from 'wagmi'
import { useSession } from '@/components/Session'
import { toast } from 'sonner'
import { positiveExactAmount } from '@/lib/quote'
import { RAIL_CHAINS, railChain, txUrl, type RailChainId } from '@/lib/chains'
import { TOKENS, tokenAddress, tokensOnChain, type TokenSymbol } from '@/lib/tokens'
import { publicClientFor } from '@/lib/rpc'
import { addActivity, updateActivity, useActivity } from '@/lib/activity'
import { useEnsureChain } from '@/lib/wallet'
import { logWalletError, parseOnchainError, type ParsedError } from '@/lib/errors'
import { DISCLOSURE_VARIANTS } from '@/lib/motion'
import { acquireWalletLock, releaseWalletLock, useWalletLock } from '@/lib/walletLock'
import { useBalances } from '@/hooks/useBalances'
import { useRecipient } from '@/hooks/useRecipient'
import { AmountInput } from '@/components/AmountInput'
import { RecipientInput, shortAddress } from '@/components/RecipientInput'
import { ChainSelect, TokenSelect } from '@/components/Selectors'
import { Card, ErrorNotice, ExplorerLink, Field, Notice, PrimaryButton, Row, SectionTitle, StatusBadge } from '@/components/ui'

export interface SendPrefill {
  invalid?: string
  to?: string
  amount?: string
  token?: TokenSymbol
  chain?: RailChainId
}

export function SendPage({ prefill, onConsumePrefill }: { prefill?: SendPrefill; onConsumePrefill: () => void }) {
  const { address, chainId: walletChain } = useSession()
  const ensureChain = useEnsureChain()
  const { writeContractAsync } = useWriteContract()
  const balances = useBalances(address)

  const [chainId, setChainId] = useState<RailChainId>(prefill?.chain ?? RAIL_CHAINS[0].id)
  const [symbol, setSymbol] = useState<TokenSymbol>(prefill?.token ?? 'USDC')
  const [recipientInput, setRecipientInput] = useState(prefill?.to ?? '')
  const [amount, setAmount] = useState(prefill?.amount ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ParsedError | null>(null)
  const lock = useWalletLock()
  const [sentId, setSentId] = useState<string | null>(null)

  const recipient = useRecipient(recipientInput)
  const activity = useActivity(address)
  const sent = activity.find((e) => e.id === sentId)

  const available = useMemo(() => tokensOnChain(chainId), [chainId])
  const activeSymbol: TokenSymbol = symbol
  const tokenAvailable=available.some(t=>t.symbol===symbol)
  const token = TOKENS[activeSymbol]
  const balance = balances.get(chainId, activeSymbol)

  const parsed = useMemo(() => {
    return positiveExactAmount(amount, token.decimals)
  }, [amount, token.decimals])

  const burnReason = burnRecipientReason(recipient.address)
  const burnRecipient = Boolean(burnReason)
  const fromLink = Boolean(prefill?.to) && recipientInput === prefill?.to
  const insufficient = Boolean(parsed && balance && parsed.gt(balance))
  const large = (activeSymbol === 'USDC' || activeSymbol === 'EURC') && Number(amount) > 100
  const canSend =
    !prefill?.invalid && tokenAvailable && Boolean(address) && recipient.status === 'resolved' && Boolean(parsed?.isPositive()) && Boolean(balance) && !insufficient && !burnRecipient && !busy && !lock.busy

  async function onSend() {
    if (!canSend || !address || !recipient.address || !parsed) return
    const contract = tokenAddress(activeSymbol, chainId)
    if (!contract) return
    if (!await acquireWalletLock('Send')) return
    setBusy(true)
    setError(null)
    setSentId(null)
    const id=addActivity(address,{
      kind:'send', status:'pending',token:activeSymbol,amount:parsed.toString(),chainId,
      counterparty:recipient.address,counterpartyLabel:recipient.ensName,
    })
    if (!id) { releaseWalletLock(); setBusy(false); return }
    let attempted=false
    try {
      const network=railChain(chainId)
      if(!network)throw new Error('Unsupported network.')
      const client=publicClientFor({chain:network.viem})
      const simulation=await client.simulateContract({address:contract,abi:erc20Abi,functionName:'transfer',args:[recipient.address,parsed.raw],account:address})
      if(simulation.result!==true) throw new Error('Token transfer simulation did not return success.')
      await ensureChain(chainId,address)
      attempted=true
      const hash=await writeContractAsync({address:contract,abi:erc20Abi,functionName:'transfer',args:[recipient.address,parsed.raw],chainId,account:address})
      updateActivity(address,id,{txHash:hash,txUrl:txUrl(chainId,hash)})
      setSentId(id)
      setAmount('')
      onConsumePrefill()
      void balances.refetch()
      toast.success('Transaction submitted')
    } catch (e) {
      logWalletError('send', e)
      const err=parseOnchainError(e)
      updateActivity(address,id,{status: !attempted || err.cancelled ? 'cancelled' : 'pending',error:err.message})
      setError(err)
    } finally {
      releaseWalletLock()
      setBusy(false)
    }
  }

  const chain = railChain(chainId)

  return (
    <Card>
      <SectionTitle title="Send payment" subtitle="Send tokens to a wallet address or Sepolia ENS name." />
      {prefill?.invalid && <Notice tone="danger">{prefill.invalid} <button type="button" className="underline" onClick={()=>{ onConsumePrefill(); setRecipientInput(''); setAmount('') }}>Start new payment</button></Notice>}
      <div className="send-form space-y-5">
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <Field label="Network">
            <ChainSelect label="Network" value={chainId} onChange={setChainId} />
          </Field>
          <Field label="Token">
            <TokenSelect label="Token" value={activeSymbol} onChange={setSymbol} options={available} />
          </Field>
        </div>

        <Field label="Recipient">
          <RecipientInput value={recipientInput} onChange={setRecipientInput} resolved={recipient} self={address} />
        </Field>

        <Field label="Amount">
          <AmountInput value={amount} onChange={setAmount} symbol={activeSymbol} balance={balance} />
        </Field>

        <AnimatePresence initial={false}>
          {!tokenAvailable && <Notice key="tokenUnavailable" tone="danger">Selected token is unavailable on this network. Select a supported token.</Notice>}
          {balances.unreadable(chainId, activeSymbol) && (
            <Notice key="unreadable" tone="warn">
              We couldn't read your {activeSymbol} balance on {chain?.name}, so the amount can't be checked. Try again in a moment.
            </Notice>
          )}
          {insufficient && (
            <Notice key="insufficient" tone="danger">
              Amount is higher than your {activeSymbol} balance on {chain?.name}.
            </Notice>
          )}
          {large && (
            <Notice key="large" tone="warn">
              This is a large amount for a testnet payment. Double-check the recipient.
            </Notice>
          )}
          {burnReason && (
            <Notice key="burn" tone="danger">
              {burnReason}
            </Notice>
          )}
          {fromLink && recipient.address && (
            <Notice key="link" tone="warn">
              This recipient came from a link. Compare the full address with the one the requester gave you: <span className="mono break-all">{recipient.address}</span>
            </Notice>
          )}
          {error && <ErrorNotice key="error" error={error} />}
        </AnimatePresence>

        <AnimatePresence initial={false}>
          {recipient.status === 'resolved' && recipient.address && parsed?.isPositive() && (
            <motion.div
              key="send-summary"
              variants={DISCLOSURE_VARIANTS}
              initial="initial"
              animate="animate"
              exit="exit"
              className="inner space-y-1.5 rounded-2xl p-4"
            >
              <Row label="You send" value={`${parsed.toString()} ${activeSymbol}`} />
              <Row
                label="Recipient"
                value={<span className="mono">{recipient.ensName ? `${recipient.ensName} (${shortAddress(recipient.address)})` : shortAddress(recipient.address)}</span>}
              />
              <Row label="Network" value={chain?.name} />
            </motion.div>
          )}
        </AnimatePresence>

        <PrimaryButton onClick={() => void onSend()} disabled={!canSend} loading={busy}>
          {busy ? 'Confirm in wallet…' : walletChain !== chainId ? `Switch to ${chain?.short} and send` : `Send ${activeSymbol}`}
        </PrimaryButton>

        <AnimatePresence initial={false}>
          {sent && (
            <motion.div
              key={sent.id}
              variants={DISCLOSURE_VARIANTS}
              initial="initial"
              animate="animate"
              exit="exit"
              className="inner flex items-center justify-between gap-3 rounded-2xl p-4"
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold tabular-nums">
                  {sent.amount} {sent.token} to {sent.counterpartyLabel ?? shortAddress(sent.counterparty ?? '')}
                </div>
                {sent.txUrl && (
                  <div className="mt-1">
                    <ExplorerLink href={sent.txUrl} />
                  </div>
                )}
              </div>
              <StatusBadge status={sent.status} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </Card>
  )
}
