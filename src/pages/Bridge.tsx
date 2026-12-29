import { useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowDownUp, CheckCircle2, RotateCcw, XCircle } from 'lucide-react'
import { useSession } from '@/components/Session'
import type { BridgeParams, BridgeResult, BridgeStep, EstimateResult } from '@circle-fin/app-kit'
import { Amount } from '@/onchain-money'
import { assertFresh, positiveExactAmount, useQuoteTime, quoteExpired, feeFingerprint } from '@/lib/quote'
import { RAIL_CHAINS, railChain, txUrl, type RailChainId } from '@/lib/chains'
import { TOKENS, TOKEN_LIST, tokenAddress, type TokenSymbol } from '@/lib/tokens'
import { addActivity, updateActivity, useActivity, type ActivityStep, type ActivityEntry } from '@/lib/activity'
import { appKit, useAdapter, type AppAdapter } from '@/lib/appkit'
import { forgetFailedBridge, rememberFailedBridge, sourceCheckpoint, useFailedBridges } from '@/lib/bridgeSession'
import { logWalletError, parseOnchainError, type ParsedError } from '@/lib/errors'
import { DISCLOSURE_VARIANTS, EASE_SMOOTH, SPRING_SNAPPY } from '@/lib/motion'
import { acquireWalletLock, releaseWalletLock, useWalletLock } from '@/lib/walletLock'
import { recoverUsdcBridge, makeBridgeRecoveryEntry } from '@/lib/bridgeRecovery'
import { approvalOnly } from '@/lib/paymentChecks'
import { approvalGuard,isApproval,tokenManager } from '@/lib/approvalGuard'
import { publicClientFor } from '@/lib/rpc'
import type { Hash } from 'viem'
import { useBalances } from '@/hooks/useBalances'
import { useRecipient } from '@/hooks/useRecipient'
import { burnRecipientReason } from '@/lib/recipientGuard'
import { AmountInput } from '@/components/AmountInput'
import { RecipientInput } from '@/components/RecipientInput'
import { ChainSelect, TokenSelect } from '@/components/Selectors'
import { Card, ErrorNotice, ExplorerLink, Field, GhostButton, Notice, PrimaryButton, Row, SectionTitle, SegmentedControl, ToggleSwitch } from '@/components/ui'

type Speed = 'FAST' | 'SLOW'
type Estimate = EstimateResult<string, string>

interface Reviewed {
  estimate: Estimate
  key: string
  createdAt: number
}

/** Explains why a soft-failed transfer stopped, from the first step that reported an error. */
function failureOf(result: BridgeResult<string>): ParsedError | null {
  const step = result.steps.find((s) => s.state === 'error')
  if (!step) return null
  logWalletError(`bridge step ${step.name}`, step.error ?? step.errorMessage)
  return parseOnchainError(step.error ?? step.errorMessage ?? `The ${step.name} step failed.`)
}

function toSteps(result: BridgeResult<string>): ActivityStep[] {
  return result.steps.map((s) => ({ name: s.name, state: s.state, txHash: s.txHash, explorerUrl: s.explorerUrl }))
}

const STEP_LABEL: Record<string, string> = {
  approve: 'Approve',
  burn: 'Burn on source',
  fetchAttestation: 'Attestation',
  mint: 'Mint on destination',
  transfer: 'Transfer',
  forward: 'Relay to destination',
  approveFee: 'Approve fee',
}

const SPEED_OPTIONS = [
  {
    value: 'FAST' as const,
    label: (
      <>
        <span>Fast</span>
        <span className="text-xs font-normal opacity-75">seconds</span>
      </>
    ),
    ariaLabel: 'Fast (seconds)',
  },
  {
    value: 'SLOW' as const,
    label: (
      <>
        <span>Standard</span>
        <span className="text-xs font-normal opacity-75">~15-20 min</span>
      </>
    ),
    ariaLabel: 'Standard (about 15-20 min)',
  },
] as const

export function BridgePage() {
  const { address } = useSession()
  const getAdapter = useAdapter()
  const balances = useBalances(address)
  const entries=useActivity(address)
  const allFailedBridges = useFailedBridges()
  const failedBridges = useMemo(() => allFailedBridges.filter((f) => f.owner === address?.toLowerCase()), [allFailedBridges, address])

  const [fromId, setFromId] = useState<RailChainId>(RAIL_CHAINS[0].id)
  const [toId, setToId] = useState<RailChainId>(RAIL_CHAINS[2].id)
  const [symbol, setSymbol] = useState<TokenSymbol>('USDC')
  const [amount, setAmount] = useState('')
  const [speed, setSpeed] = useState<Speed>('FAST')
  const [useForwarder, setUseForwarder] = useState(true)
  const [recipientInput, setRecipientInput] = useState('')
  const [flipCount, setFlipCount] = useState(0)

  const [reviewed, setReviewed] = useState<Reviewed | null>(null)
  const [quoting, setQuoting] = useState(false)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<ParsedError | null>(null)
  const lock = useWalletLock()
  const [liveSteps, setLiveSteps] = useState<ActivityStep[]>([])
  const [completed,setCompleted]=useState<{recipient:string;network:string}>()
  const [finalState, setFinalState] = useState<'success' | 'failed' | null>(null)
  const stepsRef = useRef<ActivityStep[]>([])

  const recipient = useRecipient(recipientInput)
  const token = TOKENS[symbol]
  const isUsdc = symbol === 'USDC'
  const forwarded = isUsdc && useForwarder
  const target = recipientInput.trim() ? recipient.address : address
  const balance = balances.get(fromId, symbol)

  const parsed = useMemo(() => {
    return positiveExactAmount(amount, token.decimals)
  }, [amount, token.decimals])

  const key = `${address?.toLowerCase() ?? ""}|${fromId}|${toId}|${symbol}|${amount}|${speed}|${forwarded}|${target ?? ''}`
  const quoteNow=useQuoteTime(reviewed?.createdAt)
  const stale = reviewed ? (reviewed.key !== key || quoteExpired(reviewed.createdAt,quoteNow)) : false
  const sameChain = fromId === toId
  const insufficient = Boolean(parsed && balance && parsed.gt(balance))
  const burnReason = recipientInput.trim() ? burnRecipientReason(recipient.address) : undefined
  const recipientOk = (!recipientInput.trim() || recipient.status === 'resolved') && !burnReason
  const large = isUsdc && Number(amount) > 100
  const routeSupported = Boolean(tokenAddress(symbol,fromId) && tokenAddress(symbol,toId))
  const canQuote = routeSupported && Boolean(address) && Boolean(parsed?.isPositive()) && Boolean(balance) && !sameChain && !insufficient && recipientOk && !quoting && !running && !lock.busy

  function buildParams(adapter: AppAdapter): BridgeParams {
    const from = railChain(fromId)
    const to = railChain(toId)
    if (!from || !to || !target) throw new Error('Missing bridge details.')
    const base = { amount: parsed!.toString(), token: token.bridgeAlias, config: { transferSpeed: speed, batchTransactions: false } }
    if (forwarded) {
      return { ...base, from: { adapter, chain: from.kit }, to: { chain: to.kit, recipientAddress: target, useForwarder: true } }
    }
    return {
      ...base,
      from: { adapter, chain: from.kit },
      to: { adapter, chain: to.kit, ...(target !== address ? { recipientAddress: target } : {}) },
    }
  }

  function flip() {
    setFlipCount((c) => c + 1)
    setFromId(toId)
    setToId(fromId)
  }

  async function onQuote() {
    if (!address || !canQuote || !await acquireWalletLock('Bridge quote')) return
    setQuoting(true)
    setError(null)
    setFinalState(null)
    setLiveSteps([])
    try {
      const adapter = await getAdapter(fromId, address)
      const estimate = await appKit.estimateBridge(buildParams(adapter))
      if(estimate.source.address.toLowerCase()!==address.toLowerCase() || (estimate.destination.recipientAddress??estimate.destination.address).toLowerCase()!==target?.toLowerCase()) throw new Error('Bridge quote does not match the reviewed accounts.')
      setReviewed({ estimate, key, createdAt: Date.now() })
    } catch (e) {
      logWalletError('bridge quote', e)
      setError(parseOnchainError(e))
      setReviewed(null)
    } finally {
      releaseWalletLock()
      setQuoting(false)
    }
  }

  async function onBridge() {
    if (!address || !reviewed || stale || !target || !canQuote || quoteExpired(reviewed.createdAt)) { setReviewed(null); return }
    if (!await acquireWalletLock('Bridge')) return
    setRunning(true)
    setError(null)
    setFinalState(null)
    stepsRef.current = []
    setLiveSteps([])

    const activityId = addActivity(address, {
      kind: 'bridge',
      status: 'pending',
      token: symbol,
      amount: parsed!.toString(),
      chainId: fromId,
      toChainId: toId,
      counterparty: target,
      counterpartyLabel: recipient.ensName,
      bridgeForwarded:forwarded, bridgeSpeed:speed,
    })

    if (!activityId) { releaseWalletLock(); setRunning(false); return }
    const sourceDef=appKit.getSupportedChains('bridge').find(c=>String(c.chain)===railChain(fromId)?.kit)
    const destDef=appKit.getSupportedChains('bridge').find(c=>String(c.chain)===railChain(toId)?.kit)
    const checkpointSteps: BridgeStep[]=[]
    let attempted=false
    const execution:{sourceHash?:string;expired?:boolean}={}
    const checkpoint: {current?:BridgeResult<string>} = {}
    // Persist actual SDK states and the full recovery step as soon as a confirmed burn arrives.
    const onEvent = (payload: unknown) => {
      const p=payload as {protocol?:string;method?:string;values?:BridgeStep} | undefined
      if(!p?.method || !p.values || !['success','pending','error','noop'].includes(p.values.state)) return
      const name=p.method.replace(/^bridge\./,'')
      const step={...p.values,name}
      const i=checkpointSteps.findIndex(s=>s.name===name)
      if(i===-1) checkpointSteps.push(step); else checkpointSteps[i]=step
      const next:ActivityStep={name,state:step.state,txHash:step.txHash,explorerUrl:step.explorerUrl}
      stepsRef.current=[...stepsRef.current.filter(s=>s.name!==name),next]
      setLiveSteps(stepsRef.current)
      updateActivity(address,activityId,{steps:stepsRef.current,...(next.txHash?{txHash:next.txHash}:{})})
      if(sourceDef && destDef && (p.protocol==='cctp'||p.protocol==='cctpx')){
        checkpoint.current={amount:parsed!.toString(),token:token.bridgeAlias,state:'pending',provider:p.protocol==='cctp'?'CCTPV2BridgingProvider':'CCTPXBridgingProvider',
          source:{address,chain:sourceDef},destination:{address:target,recipientAddress:target,chain:destDef,useForwarder:forwarded},
          config:{transferSpeed:speed,batchTransactions:false},steps:[...checkpointSteps]}
        if(sourceCheckpoint(checkpoint.current)) rememberFailedBridge({owner:address.toLowerCase(),activityId,result:checkpoint.current,fromId,toId,forwarded,recipient:target})
      }
    }
    appKit.on('*', onEvent)

    try {
      const caps:Record<string,bigint>={[tokenAddress(symbol,fromId)!]:parsed!.raw}
      for(const f of reviewed.estimate.fees){
        const feeToken=f.token as TokenSymbol
        if(f.amount && Object.prototype.hasOwnProperty.call(TOKENS,feeToken)){
          const addr=tokenAddress(feeToken,fromId)
          if(addr)caps[addr]=(caps[addr]??0n)+Amount.parse(f.amount,TOKENS[feeToken].decimals).raw
        }
      }
      const principal=tokenAddress(symbol,fromId)!
      const spenders:Record<string,string[]>={}
      if(isUsdc){
        const contracts=sourceDef?.cctp?.contracts?.v2
        if(!contracts||!('tokenMessenger' in contracts))throw new Error('Bridge contracts unavailable.')
        // App Kit prefers its deployed bridge over TokenMessenger for direct burns.
        const direct=sourceDef&&'kitContracts' in sourceDef?sourceDef.kitContracts?.bridge:undefined
        spenders[principal]=[direct||contracts.tokenMessenger]
        if('tokenMessengerWithFees' in contracts&&contracts.tokenMessengerWithFees){
          for(const addr of Object.keys(caps))spenders[addr]=[...(spenders[addr]??[]),contracts.tokenMessengerWithFees]
        }
      }else{
        if(!sourceDef?.cctp||!sourceDef.cctpx?.serviceAddress)throw new Error('Token route unavailable.')
        for(const addr of Object.keys(caps))spenders[addr]=[sourceDef.cctpx.serviceAddress]
        const manager=await tokenManager(sourceDef.cctp.domain,principal)
        spenders[principal]=[manager,...(reviewed.estimate.fees.some(f=>f.token===symbol&&Number(f.amount)>0)?[sourceDef.cctpx.serviceAddress]:[])]
      }
      const adapter = await getAdapter(fromId,address,undefined,approvalGuard(caps,{owner:address,chainId:fromId,spenders}),[fromId,toId],event=>{
        const name=isApproval(event.data)?'approve':event.chainId===fromId?'burn':'mint'
        if(name==='burn')execution.sourceHash=event.hash
        const step:ActivityStep={name,state:'pending',txHash:event.hash,explorerUrl:txUrl(event.chainId,event.hash)}
        stepsRef.current=[...stepsRef.current.filter(s=>s.name!==name),step]
        updateActivity(address,activityId,{steps:stepsRef.current,txHash:event.hash,txUrl:step.explorerUrl})
        setLiveSteps(stepsRef.current)
      },chain=>{
        if(chain===fromId&&quoteExpired(reviewed.createdAt)){
          execution.expired=true
          assertFresh(reviewed.createdAt)
        }
      })
      const params = buildParams(adapter)
      if (quoteExpired(reviewed.createdAt)) { setReviewed(null); throw new Error('Quote expired. Review again.') }
      const refreshed=await appKit.estimateBridge(params)
      if(feeFingerprint(refreshed.fees.map(f=>({...f,amount:f.amount??undefined})))!==feeFingerprint(reviewed.estimate.fees.map(f=>({...f,amount:f.amount??undefined})))){
        setReviewed({estimate:refreshed,key,createdAt:Date.now()})
        throw new Error('Bridge fees changed. Review the updated quote before signing.')
      }
      const usdcFees=token.symbol==='USDC' ? Amount.sum(refreshed.fees.filter(f=>f.token.toUpperCase()==='USDC'&&f.amount!==null).map(f=>Amount.parse(f.amount!,6)),6).toString() : undefined
      assertFresh(reviewed.createdAt)
      attempted=true
      const result = await appKit.bridge({...params,config:{...params.config,...(usdcFees!==undefined?{maxFee:usdcFees}:{})},quote:refreshed.quote})
      const steps = toSteps(result)
      if(execution.sourceHash&&!steps.some(s=>s.txHash===execution.sourceHash))steps.push({name:'burn',state:'pending',txHash:execution.sourceHash,explorerUrl:txUrl(fromId,execution.sourceHash)})
      setLiveSteps(steps)
      const ok = result.state === 'success'
      const last = [...steps].reverse().find((s) => s.txHash)
      const reason = ok ? null : failureOf(result)
      const cancelled = (reason?.cancelled || execution.expired) && !execution.sourceHash &&
        !checkpointSteps.some(s=>['burn','transfer'].includes(s.name)&&(s.txHash||s.state==='success'))
      const burned = steps.some((s) => (s.name === 'burn' || s.name === 'transfer') && s.state === 'success')
      const safeToCancel=cancelled && !burned && (!steps.some(s=>s.txHash)||approvalOnly(steps))
      updateActivity(address, activityId, {
        status: ok ? 'success' : safeToCancel ? 'cancelled' : 'pending',
        steps,
        txHash: last?.txHash,
        txUrl: last?.explorerUrl ?? (last?.txHash ? txUrl(last.name==='mint' ? toId : fromId,last.txHash) : undefined),
        error: ok || safeToCancel ? undefined : (reason?.message ?? 'Transfer did not complete. You can resume it from the Bridge tab.'),
      })
      if (ok) {
        forgetFailedBridge(address,activityId)
        setCompleted({recipient:target,network:railChain(toId)!.name})
        setFinalState('success')
        setAmount('')
        setReviewed(null)
        void balances.refetch()
      } else {
        if (reason) setError(reason)
        if (safeToCancel) {
          setFinalState(null)
        } else {
          setFinalState('failed')
          if(sourceCheckpoint(result)) rememberFailedBridge({ owner: address.toLowerCase(), activityId, result, fromId, toId, forwarded, recipient: target })
        }
      }
    } catch (e) {
      logWalletError('bridge', e)
      const p = parseOnchainError(e)
      const unsubmitted=!attempted || ((p.cancelled||execution.expired)&&!execution.sourceHash&&!stepsRef.current.some(s=>!['approve','approveFee'].includes(s.name)&&(s.txHash||s.state==='success')))
      updateActivity(
        address,
        activityId,
        unsubmitted ? {status:'cancelled',error:p.message,steps:stepsRef.current} : {status:'pending',error:p.message,note:'Do not start over. Check the source transaction and resume from the saved checkpoint if available.',steps:stepsRef.current},
      )
      setError(p)
      if(checkpoint.current && sourceCheckpoint(checkpoint.current)) rememberFailedBridge({owner:address.toLowerCase(),activityId,result:checkpoint.current,fromId,toId,forwarded,recipient:target})
      if (attempted) setReviewed(null)
      setFinalState(unsubmitted ? null : 'failed')
    } finally {
      appKit.off('*', onEvent)
      releaseWalletLock()
      setRunning(false)
    }
  }

  async function onRetry(item: (typeof failedBridges)[number]) {
    if (!address || item.owner!==address.toLowerCase() || !sourceCheckpoint(item.result)) return
    if (!await acquireWalletLock('Bridge resume')) return
    setRunning(true)
    setError(null)
    updateActivity(address, item.activityId, { status: 'pending', error: undefined })
    try {
      // Never trust a browser journal to authorize a source burn. Verify the source receipt
      // and signer, and use canonical SDK chain definitions for the retry.
      const burn=sourceCheckpoint(item.result)!
      const src=railChain(item.fromId)!
      const client=publicClientFor({chain:src.viem})
      const [receipt,tx]=await Promise.all([client.getTransactionReceipt({hash:burn.txHash as Hash}),client.getTransaction({hash:burn.txHash as Hash})])
      if(receipt.status!=='success'||tx.from.toLowerCase()!==address.toLowerCase()) throw new Error('Source payment could not be verified for this wallet; do not repeat it.')
      const source=appKit.getSupportedChains('bridge').find(c=>String(c.chain)===src.kit)
      const destination=appKit.getSupportedChains('bridge').find(c=>String(c.chain)===railChain(item.toId)?.kit)
      if(!source||!destination) throw new Error('Recovery route is unavailable.')
      const contracts=source.cctp?.contracts?.v2
      const approvedTargets=[contracts && 'tokenMessenger' in contracts ? contracts.tokenMessenger : undefined,
        contracts && 'tokenMessengerWithFees' in contracts ? contracts.tokenMessengerWithFees : undefined,
        source.cctpx?.serviceAddress, 'kitContracts' in source ? source.kitContracts?.bridge : undefined].filter((a):a is string=>typeof a==='string').map(a=>a.toLowerCase())
      if(!tx.to || !approvedTargets.includes(tx.to.toLowerCase())) throw new Error('Source hash is not a verified Circle bridge transaction. Manual review required.')
      let canonical:BridgeResult<string>={...item.result,source:{...item.result.source,chain:source},destination:{...item.result.destination,chain:destination}}
      if(item.result.token==='USDC'){
        const verified=await recoverUsdcBridge(address,makeBridgeRecoveryEntry(item),burn.txHash as Hash)
        canonical=verified.result
      }
      const adapter = await getAdapter(item.fromId,address,item.toId,approvalGuard({}),[item.toId])
      const result = await appKit.retryBridge(canonical, item.forwarded ? { from: adapter } : { from: adapter, to: adapter })
      const steps = toSteps(result)
      const ok = result.state === 'success'
      const last = [...steps].reverse().find((s) => s.txHash)
      updateActivity(address, item.activityId, {
        status: ok ? 'success' : 'pending',
        steps,
        txHash: last?.txHash,
        txUrl: last?.explorerUrl ?? (last?.txHash ? txUrl(last.name==='mint' ? item.toId : item.fromId,last.txHash) : undefined),
        error: ok ? undefined : 'Retry did not complete.',
      })
      if (ok) {
        forgetFailedBridge(address,item.activityId)
        void balances.refetch()
      } else {
        rememberFailedBridge({ ...item, result })
      }
    } catch (e) {
      logWalletError('bridge resume', e)
      const p = parseOnchainError(e)
      updateActivity(address, item.activityId, { status: 'pending', error: p.message })
      setError(p)
    } finally {
      releaseWalletLock()
      setRunning(false)
    }
  }

  async function recoverFromHash(entry:ActivityEntry) {
    if(!address || entry.token!=='USDC' || running || lock.busy)return
    const suggestion=entry.steps?.find(s=>s.name==='burn'&&s.txHash)?.txHash??''
    const value=window.prompt('Enter the original USDC source burn transaction hash. This only verifies and saves a recovery checkpoint; it will not send funds.',suggestion)
    if(!value)return
    setRunning(true);setError(null)
    try{
      const item=await recoverUsdcBridge(address,entry,value.trim() as Hash)
      rememberFailedBridge(item)
      updateActivity(address,entry.id,{steps:item.result.steps.map(s=>({name:s.name,state:s.state,txHash:s.txHash,explorerUrl:s.explorerUrl})),note:'Source burn verified. Resume to complete the same transfer.'})
    }catch(e){setError(parseOnchainError(e))}
    finally{setRunning(false)}
  }

  const est = reviewed?.estimate
  const fromChain = railChain(fromId)
  const toChain = railChain(toId)

  return (
    <div className="space-y-5">
      <Card>
        <SectionTitle title="Bridge assets" subtitle="Move tokens between two test networks." />
        <div className="space-y-4">
          <div className="grid items-end gap-3 sm:grid-cols-[1fr_auto_1fr]">
            <Field label="From">
              <ChainSelect label="Source network" value={fromId} onChange={setFromId} />
            </Field>
            <motion.button
              type="button"
              onClick={flip}
              aria-label="Swap source and destination"
              whileTap={{ scale: 0.9 }}
              whileHover={{ scale: 1.06 }}
              transition={SPRING_SNAPPY}
              className="inner mx-auto flex size-11 items-center justify-center rounded-full transition-colors hover:bg-white/10"
            >
              <motion.span animate={{ rotate: flipCount * 180 }} transition={SPRING_SNAPPY} className="inline-flex">
                <ArrowDownUp className="size-4 sm:rotate-90" aria-hidden />
              </motion.span>
            </motion.button>
            <Field label="To">
              <ChainSelect label="Destination network" value={toId} onChange={setToId} />
            </Field>
          </div>

          <Field label="Token">
            <TokenSelect label="Token" value={symbol} onChange={setSymbol} options={TOKEN_LIST.filter(t=>tokenAddress(t.symbol,fromId)&&tokenAddress(t.symbol,toId))} />
          </Field>

          <Field label="Amount">
            <AmountInput value={amount} onChange={setAmount} symbol={symbol} balance={balance} balanceLabel={`Balance on ${fromChain?.short}`} />
          </Field>

          <Field label="Recipient (optional)">
            <RecipientInput
              value={recipientInput}
              onChange={setRecipientInput}
              resolved={recipient}
              self={address}
              placeholder="Your wallet by default"
            />
          </Field>

          <Field label="Transfer speed">
            <SegmentedControl
              layoutId="bridgeSpeed"
              ariaLabel="Transfer speed"
              value={speed}
              onChange={setSpeed}
              options={SPEED_OPTIONS}
            />
          </Field>

          <AnimatePresence initial={false}>
            {isUsdc && (
              <motion.div key="forwarder-toggle" variants={DISCLOSURE_VARIANTS} initial="initial" animate="animate" exit="exit">
                <ToggleSwitch
                  checked={useForwarder}
                  onChange={setUseForwarder}
                  label="Auto-complete on destination"
                  description={`Circle submits the mint for you, so you sign once and need no gas on ${toChain?.short ?? 'the destination'}. A forwarding fee applies.`}
                />
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence initial={false}>
            {!routeSupported && <Notice key="route" tone="warn">This token is not configured on both networks. Choose a supported token and route.</Notice>}
            {sameChain && <Notice key="same" tone="warn">Choose two different networks.</Notice>}
            {burnReason && <Notice key="burn" tone="danger">{burnReason}</Notice>}
            {balances.unreadable(fromId, symbol) && (
              <Notice key="unreadable" tone="warn">
                We couldn't read your {symbol} balance on {fromChain?.name}, so the amount can't be checked. Try again in a moment.
              </Notice>
            )}
            {insufficient && (
              <Notice key="insufficient" tone="danger">
                Amount is higher than your {symbol} balance on {fromChain?.name}.
              </Notice>
            )}
            {large && (
              <Notice key="large" tone="warn">
                This is a large testnet amount. Review the destination carefully.
              </Notice>
            )}
            {error && <ErrorNotice key="error" error={error} />}
          </AnimatePresence>

          <AnimatePresence initial={false}>
            {est && !stale && (
              <motion.div
                key="bridge-quote"
                variants={DISCLOSURE_VARIANTS}
                initial="initial"
                animate="animate"
                exit="exit"
                className="inner space-y-2 rounded-2xl p-4"
              >
                <Row label="You bridge" value={`${est.amount} ${symbol}`} />
                <Row label="Route" value={`${fromChain?.short} → ${toChain?.short}`} />
                {est.fees.map((f, i) => (
                  <Row key={`f${i}`} label={`Fee (${f.type})`} value={f.amount ? `${f.amount} ${f.token}` : 'n/a'} />
                ))}
                {est.gasFees.map((g, i) => (
                  <Row key={`g${i}`} label={`Gas (${g.name})`} value={g.fees ? `${g.fees.fee} ${g.token}` : 'n/a'} />
                ))}
              </motion.div>
            )}
            {stale && (
              <Notice key="stale" tone="info">
                Inputs changed. Get a fresh quote before bridging.
              </Notice>
            )}
          </AnimatePresence>

          {est && !stale ? (
            <PrimaryButton onClick={() => void onBridge()} loading={running} disabled={lock.busy || !routeSupported || insufficient || !recipientOk}>
              {running ? 'Bridging… keep this tab open' : `Bridge ${amount} ${symbol}`}
            </PrimaryButton>
          ) : (
            <PrimaryButton onClick={() => void onQuote()} disabled={!canQuote} loading={quoting}>
              {quoting ? 'Getting quote…' : 'Review quote'}
            </PrimaryButton>
          )}

          <AnimatePresence initial={false}>
            {(liveSteps.length > 0 || finalState) && (
              <motion.div
                key="bridge-progress"
                variants={DISCLOSURE_VARIANTS}
                initial="initial"
                animate="animate"
                exit="exit"
                className="inner space-y-2.5 rounded-2xl p-4"
                aria-live="polite"
              >
                <div className="label">Progress</div>
                <div className="space-y-2">
                  {liveSteps.map((s) => (
                    <motion.div
                      key={s.name}
                      initial={{ opacity: 0, x: -6 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.2, ease: EASE_SMOOTH }}
                      className="flex items-center justify-between gap-3 text-sm"
                    >
                      <span className="flex items-center gap-2">
                        {s.state === 'error' ? (
                          <XCircle className="size-4 shrink-0" style={{ color: 'var(--danger)' }} aria-hidden />
                        ) : s.state === 'success' ? (
                          <CheckCircle2 className="size-4 shrink-0" style={{ color: 'var(--success)' }} aria-hidden />
                        ) : <span className="size-4 rounded-full border border-current" aria-hidden />}
                        {STEP_LABEL[s.name] ?? s.name}
                      </span>
                      <span className="flex items-center gap-3">
                        {s.txHash && s.explorerUrl && <ExplorerLink href={s.explorerUrl} label="Tx" />}
                        <span className="text-xs font-semibold" style={{ color: s.state === 'error' ? 'var(--danger)' : s.state === 'success' ? 'var(--success)' : 'var(--warn)' }}>
                          {s.state === 'error' ? 'Failed' : s.state === 'success' ? 'Done' : s.state === 'noop' ? 'Skipped' : 'Pending'}
                        </span>
                      </span>
                    </motion.div>
                  ))}
                </div>
                {finalState === 'success' && completed && (
                  <Notice tone="success">
                    Bridge complete. Funds arrive at {`${completed.recipient.slice(0, 6)}…${completed.recipient.slice(-4)}`} on {completed.network}.
                  </Notice>
                )}
                {finalState === 'failed' && !running && (
                  <Notice tone="danger">Completion is unverified. Resume if a verified checkpoint is available, otherwise check Activity and the explorer. Do not start over.</Notice>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </Card>

      {entries.filter(e=>e.kind==='bridge'&&e.status==='pending'&&e.token==='USDC'&&!failedBridges.some(f=>f.activityId===e.id)).length>0 && <Card>
        <SectionTitle title="Recover from a source hash" subtitle="Verify an interrupted USDC bridge using its original burn transaction. No new burn is authorized."/>
        {entries.filter(e=>e.kind==='bridge'&&e.status==='pending'&&e.token==='USDC'&&!failedBridges.some(f=>f.activityId===e.id)).map(e=><div key={e.id} className="inner rounded-2xl p-3 mt-2 flex items-center justify-between"><span>{e.amount} USDC · {railChain(e.chainId)?.short} → {railChain(e.toChainId)?.short}</span><GhostButton disabled={running||lock.busy} onClick={()=>void recoverFromHash(e)}>Verify source hash</GhostButton></div>)}
      </Card>}
      <AnimatePresence initial={false}>
        {failedBridges.length > 0 && (
          <motion.div key="resume-card" variants={DISCLOSURE_VARIANTS} initial="initial" animate="animate" exit="exit">
            <Card>
              <SectionTitle title="Resume transfers" subtitle="These transfers stopped partway. Resume them to avoid paying twice." />
              <div className="space-y-3">
                {failedBridges.map((f) => (
                  <div key={f.activityId} className="inner flex items-center justify-between gap-3 rounded-2xl p-4">
                    <div className="min-w-0 text-sm">
                      <div className="font-semibold tabular-nums">
                        {f.result.amount} {String(f.result.token)}
                      </div>
                      <div className="text-xs" style={{ color: 'var(--subtle)' }}>
                        {railChain(f.fromId)?.short} → {railChain(f.toId)?.short}
                      </div>
                    </div>
                    <GhostButton onClick={() => void onRetry(f)} disabled={running || lock.busy}>
                      <RotateCcw className="size-3.5" aria-hidden /> Resume
                    </GhostButton>
                  </div>
                ))}
              </div>
            </Card>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
