import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ConnectButton, useSession } from '@/components/Session'
import { Amount } from '@/onchain-money'
import { assertFresh, positiveExactAmount, useQuoteTime, quoteExpired, feeFingerprint } from '@/lib/quote'
import { RAIL_CHAINS, railChain, railChainByKit, txUrl, type RailChain, type RailChainId } from '@/lib/chains'
import { addActivity, updateActivity } from '@/lib/activity'
import { appKit, useAdapter, type AppAdapter } from '@/lib/appkit'
import { logWalletError, parseOnchainError, type ParsedError } from '@/lib/errors'
import { DISCLOSURE_VARIANTS } from '@/lib/motion'
import { acquireWalletLock, releaseWalletLock, useWalletLock } from '@/lib/walletLock'
import type { GatewayBalanceData } from '@/hooks/useGatewayBalance'
import { burnRecipientReason } from '@/lib/recipientGuard'
import { tokenAddress } from '@/lib/tokens'
import { gatewaySigningGuard } from '@/lib/gatewayGuard'
import { useRecipient } from '@/hooks/useRecipient'
import { AmountInput } from '@/components/AmountInput'
import { RecipientInput } from '@/components/RecipientInput'
import { ChainSelect } from '@/components/Selectors'
import { ErrorNotice, ExplorerLink, Field, Notice, PrimaryButton, Row } from '@/components/ui'

interface FeeLine {
  type: string
  token: string
  amount: string
}

interface Reviewed {
  key: string
  createdAt: number
  fees: FeeLine[]
  /** Sum of USDC fees, in 6-decimal units, when it could be computed. */
  feeTotal?: Amount
}

/** Withdraw to your own wallet, or send to anyone, out of the unified USDC balance. */
export function SpendForm({ mode, gateway, onDone }: { mode: 'withdraw' | 'send'; gateway: GatewayBalanceData | undefined; onDone: () => void }) {
  const { address } = useSession()
  const getAdapter = useAdapter()
  const lock = useWalletLock()

  const sources = useMemo(() => {
    const out: RailChain[] = []
    for (const c of gateway?.chains ?? []) {
      const chain = railChainByKit(c.kit)
      if (chain && Number(c.confirmed) > 0) out.push(chain)
    }
    return out
  }, [gateway])

  const [sourceId, setSourceId] = useState<RailChainId | null>(null)
  const [destId, setDestId] = useState<RailChainId>(RAIL_CHAINS[0].id)
  const [recipientInput, setRecipientInput] = useState('')
  const [amount, setAmount] = useState('')
  const [reviewed, setReviewed] = useState<Reviewed | null>(null)
  const [reviewing, setReviewing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ParsedError | null>(null)
  const [done, setDone] = useState<{ amount: string; to: string; network:string; url?: string } | null>(null)

  const activeSource = sources.find((s) => s.id === sourceId) ?? sources[0]
  const confirmed = gateway?.chains.find((c) => c.kit === activeSource?.kit)?.confirmed
  const max = useMemo(() => {
    try {
      return confirmed ? Amount.parse(confirmed, 6) : undefined
    } catch {
      return undefined
    }
  }, [confirmed])

  const recipient = useRecipient(mode === 'send' ? recipientInput : '')
  const target = mode === 'send' ? recipient.address : address

  const parsed = useMemo(() => {
    return positiveExactAmount(amount, 6)
  }, [amount])

  const dest = railChain(destId)
  const key = `${address?.toLowerCase() ?? ""}|${activeSource?.id}|${destId}|${target ?? ''}|${amount}`
  const quoteNow=useQuoteTime(reviewed?.createdAt)
  const stale = reviewed ? (reviewed.key !== key || quoteExpired(reviewed.createdAt,quoteNow)) : false
  const fresh = reviewed && !stale ? reviewed : null

  const tooMuch = Boolean(parsed && max && parsed.gt(max))
  const exceedsWithFees = Boolean(fresh?.feeTotal && parsed && max && parsed.add(fresh.feeTotal).gt(max))
  const maxAfterFees = fresh?.feeTotal && max && max.gt(fresh.feeTotal) ? max.sub(fresh.feeTotal) : undefined
  const burnReason = mode === 'send' ? burnRecipientReason(recipient.address) : undefined
  const formOk = Boolean(address && activeSource && target && parsed?.isPositive() && max) && !tooMuch && !burnReason
  const idle = !busy && !reviewing && !lock.busy

  function spendParams(adapter: AppAdapter) {
    if (!activeSource || !dest || !target || !parsed) throw new Error('Missing spend details.')
    return {
      from: { adapter, allocations: { amount: parsed.toString(), chain: activeSource.kit } },
      to: { chain: dest.kit, recipientAddress: target, useForwarder: true },
      amount: parsed.toString(),
    } as const
  }

  async function onReview() {
    if (!address || !activeSource || !formOk) return
    if (!await acquireWalletLock('Gateway fee check')) return
    setReviewing(true)
    setError(null)
    setDone(null)
    try {
      const adapter = await getAdapter(activeSource.id, address)
      const estimate = await appKit.unifiedBalance.estimateSpend(spendParams(adapter))
      const fees: FeeLine[] = estimate.fees.map((f) => ({ type: String(f.type), token: f.token, amount: f.amount }))
      let feeTotal: Amount | undefined
      try {
        feeTotal = Amount.sum(
          fees.filter((f) => f.token.toUpperCase() === 'USDC').map((f) => Amount.parse(f.amount, 6)),
          6,
        )
      } catch {
        feeTotal = undefined
      }
      setReviewed({ key, fees, feeTotal, createdAt: Date.now() })
    } catch (e) {
      logWalletError('gateway estimate', e)
      setError(parseOnchainError(e))
      setReviewed(null)
    } finally {
      releaseWalletLock()
      setReviewing(false)
    }
  }

  async function onSpend() {
    if (!address || !activeSource || !target || !parsed || !dest || !fresh?.feeTotal || !formOk || exceedsWithFees || quoteExpired(fresh.createdAt)) {setReviewed(null);return}
    if (!await acquireWalletLock(mode === 'send' ? 'Gateway send' : 'Gateway withdraw')) return
    setBusy(true)
    setError(null)
    setDone(null)
    const id = addActivity(address, {
      kind: mode === 'send' ? 'gateway-send' : 'gateway-withdraw',
      status: 'pending',
      token: 'USDC',
      amount: parsed.toString(),
      chainId: activeSource.id,
      toChainId: destId,
      counterparty: target,
      counterpartyLabel: mode === 'send' ? recipient.ensName : undefined,
    })
    if (!id) { releaseWalletLock(); setBusy(false); return }
    let attempted=false
    const onAttestation=(payload:{data?:{data?:unknown}})=>{
      const data=payload.data?.data as {transferId?:unknown}|undefined
      if(typeof data?.transferId==='string' && /^[a-zA-Z0-9_-]{1,128}$/.test(data.transferId)){
        updateActivity(address,id,{transferId:data.transferId,note:'Gateway accepted the transfer. Awaiting destination confirmation.'})
      }
    }
    appKit.on('unifiedBalance.gateway.spend.step.fetchAttestation', onAttestation)
    try {
      const chainDefs=appKit.unifiedBalance.getSupportedChains('USDC')
      const from=chainDefs.find(c=>String(c.chain)===activeSource.kit)
      const to=chainDefs.find(c=>String(c.chain)===dest.kit)
      if(from?.gateway?.domain===undefined || to?.gateway?.domain===undefined) throw new Error('Gateway domain is unavailable.')
      const adapter = await getAdapter(activeSource.id,address,undefined,gatewaySigningGuard({
        owner:address,recipient:target,sourceDomain:from.gateway.domain,destDomain:to.gateway.domain,sourceToken:tokenAddress('USDC',activeSource.id)!,destToken:tokenAddress('USDC',dest.id)!,value:parsed.raw,feeCap:fresh.feeTotal.raw}),[activeSource.id],undefined,()=>assertFresh(fresh.createdAt))
      if(quoteExpired(fresh.createdAt)) throw new Error('Fee quote expired. Review again.')
      const current=await appKit.unifiedBalance.getBalances({sources:{address},networkType:'testnet',includePending:false})
      const available=current.breakdown.flatMap(a=>a.breakdown).find(x=>String(x.chain)===activeSource.kit)?.confirmedBalance
      if(!available || parsed.add(fresh.feeTotal).gt(Amount.parse(available,6))) throw new Error('Confirmed Gateway balance no longer covers amount and fees.')
      const estimated=await appKit.unifiedBalance.estimateSpend(spendParams(adapter))
      const fees=estimated.fees.map(f=>({type:String(f.type),token:f.token,amount:f.amount}))
      if(feeFingerprint(fees)!==feeFingerprint(fresh.fees)){
        setReviewed({key,fees,feeTotal:Amount.sum(fees.filter(f=>f.token.toUpperCase()==='USDC').map(f=>Amount.parse(f.amount,6)),6),createdAt:Date.now()})
        throw new Error('Gateway fees changed. Review the new quote before signing.')
      }
      assertFresh(fresh.createdAt)
      attempted=true
      const result = await appKit.unifiedBalance.spend(spendParams(adapter))
      const url = result.explorerUrl ?? txUrl(destId, result.txHash)
      updateActivity(address, id, { status: 'success', txHash: result.txHash, txUrl: url, transferId:result.transferId })
      setDone({ amount: parsed.toString(), to: target, network:dest.name, url })
      setAmount('')
      setReviewed(null)
      onDone()
    } catch (e) {
      logWalletError('gateway spend', e)
      const p = parseOnchainError(e)
      updateActivity(address, id, {status:attempted?'pending':'cancelled',error:p.message,note:attempted?'Verify Gateway transfer status before retrying.':undefined})
      setError(p)
    } finally {
      appKit.off('unifiedBalance.gateway.spend.step.fetchAttestation',onAttestation)
      releaseWalletLock()
      setBusy(false)
    }
  }

  if (!address) return (
    <div className="login-empty">
      <Notice>Connect your wallet to {mode === 'send' ? 'send USDC from Gateway to another wallet.' : 'withdraw USDC from Gateway to your wallet.'}</Notice>
      <ConnectButton />
    </div>
  )

  if (sources.length === 0) {
    return <Notice tone="info">Your Gateway balance is empty or still confirming. Deposit USDC first, then come back to {mode === 'send' ? 'send' : 'withdraw'}.</Notice>
  }

  return (
    <div className="space-y-4">
      <Field label="Spend from">
        <ChainSelect label="Spend from network" value={activeSource?.id ?? RAIL_CHAINS[0].id} onChange={setSourceId} options={sources} />
      </Field>
      <Field label={mode === 'send' ? 'Deliver on' : 'Withdraw to'}>
        <ChainSelect label="Destination network" value={destId} onChange={setDestId} />
      </Field>
      {mode === 'send' && (
        <Field label="Recipient">
          <RecipientInput value={recipientInput} onChange={setRecipientInput} resolved={recipient} self={address} />
        </Field>
      )}
      <Field label="Amount to deliver">
        <AmountInput value={amount} onChange={setAmount} symbol="USDC" balance={max} balanceLabel={`Gateway on ${activeSource?.short}`} />
      </Field>

      <AnimatePresence initial={false}>
        {burnReason && <Notice key="burn" tone="danger">{burnReason}</Notice>}
        {tooMuch && (
          <Notice key="tooMuch" tone="danger">
            Amount is higher than your confirmed Gateway balance on {activeSource?.name}.
          </Notice>
        )}
        {fresh && (
          <motion.div
            key="fee-summary"
            variants={DISCLOSURE_VARIANTS}
            initial="initial"
            animate="animate"
            exit="exit"
            className="inner space-y-2 rounded-2xl p-4"
          >
            <Row label="Recipient receives" value={`${parsed?.toString() ?? amount} USDC`} />
            {fresh.fees.length === 0 && <Row label="Fees" value="None reported" />}
            {fresh.fees.map((f, i) => (
              <Row key={i} label={`Fee (${f.type})`} value={`${f.amount} ${f.token}`} />
            ))}
            {fresh.feeTotal && parsed && <Row label="Maximum reviewed debit" value={`${parsed.add(fresh.feeTotal).toString()} USDC`} />}
          </motion.div>
        )}
        {exceedsWithFees && (
          <Notice key="exceedsFees" tone="danger">
            Amount plus fees is more than your balance on {activeSource?.short}.
            {maxAfterFees ? ` You can deliver up to ${maxAfterFees.toFixed(6)} USDC.` : ''}
          </Notice>
        )}
        {stale && (
          <Notice key="stale" tone="info">
            Details changed. Check fees again before continuing.
          </Notice>
        )}
        {error && <ErrorNotice key="error" error={error} />}
      </AnimatePresence>

      {fresh ? (
        <PrimaryButton onClick={() => void onSpend()} disabled={!formOk || !fresh.feeTotal || exceedsWithFees || !idle} loading={busy}>
          {busy ? 'Waiting for wallet…' : mode === 'send' ? 'Send USDC from Gateway' : 'Withdraw USDC to wallet'}
        </PrimaryButton>
      ) : (
        <PrimaryButton onClick={() => void onReview()} disabled={!formOk || !idle} loading={reviewing}>
          {reviewing ? 'Checking fees…' : 'Check fees'}
        </PrimaryButton>
      )}
      <p className="text-xs leading-relaxed text-pretty" style={{ color: 'var(--subtle)' }}>
        Circle mints on the destination for you, so you only sign once on {activeSource?.short}. Fees come out of your Gateway balance on top of the amount.
      </p>
      <AnimatePresence initial={false}>
        {done && (
          <Notice key="done" tone="success">
            Sent {done.amount} USDC to {done.to.slice(0, 6)}…{done.to.slice(-4)} on {done.network}. {done.url && <ExplorerLink href={done.url} />}
          </Notice>
        )}
      </AnimatePresence>
    </div>
  )
}
