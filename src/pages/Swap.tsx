import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowDownUp, Info } from 'lucide-react'
import { useSession } from '@/components/Session'
import type { SwapEstimate } from '@circle-fin/app-kit'
import { assertFresh, positiveExactAmount, useQuoteTime, quoteExpired } from '@/lib/quote'
import { ARC_ID, railChain, txUrl } from '@/lib/chains'
import { TOKENS, TOKEN_LIST, tokenAddress, type TokenSymbol } from '@/lib/tokens'
import { addActivity, updateActivity } from '@/lib/activity'
import { ARC_ADAPTER } from '@/lib/paymentChecks'
import { approvalGuard,isApproval } from '@/lib/approvalGuard'
import { appKit, useAdapter } from '@/lib/appkit'
import { logWalletError, parseOnchainError, type ParsedError } from '@/lib/errors'
import { DISCLOSURE_VARIANTS, SPRING_SNAPPY } from '@/lib/motion'
import { acquireWalletLock, releaseWalletLock, useWalletLock } from '@/lib/walletLock'
import { useBalances } from '@/hooks/useBalances'
import { AmountInput } from '@/components/AmountInput'
import { TokenSelect } from '@/components/Selectors'
import { Card, ErrorNotice, ExplorerLink, Field, Notice, PrimaryButton, Row, SectionTitle, SegmentedControl } from '@/components/ui'

const SLIPPAGE_OPTIONS = [
  { value: 50, label: '0.5%' },
  { value: 100, label: '1%' },
  { value: 300, label: '3%' },
] as const

interface Reviewed {
  estimate: SwapEstimate
  tokenIn: TokenSymbol
  tokenOut: TokenSymbol
  amountIn: string
  slippageBps: number
  account: string
  createdAt: number
}

const SWAP_TOKENS = TOKEN_LIST.filter((t) => tokenAddress(t.symbol, ARC_ID))

export function SwapPage() {
  const arc = railChain(ARC_ID)
  const { address } = useSession()
  const getAdapter = useAdapter()
  const balances = useBalances(address)

  const [tokenIn, setTokenIn] = useState<TokenSymbol>('USDC')
  const [tokenOut, setTokenOut] = useState<TokenSymbol>(SWAP_TOKENS.find(t=>t.symbol!=='USDC')?.symbol ?? 'USDC')
  const [amount, setAmount] = useState('')
  const [slippageBps, setSlippageBps] = useState<number>(100)
  const [flipCount, setFlipCount] = useState(0)
  const [reviewed, setReviewed] = useState<Reviewed | null>(null)
  const [quoting, setQuoting] = useState(false)
  const [swapping, setSwapping] = useState(false)
  const [error, setError] = useState<ParsedError | null>(null)
  const lock = useWalletLock()
  const [done, setDone] = useState<{ amountOut?: string; url?: string; status: string } | null>(null)

  const balance = balances.get(ARC_ID, tokenIn)

  const parsed = useMemo(() => {
    return positiveExactAmount(amount, TOKENS[tokenIn].decimals)
  }, [amount, tokenIn])

  const insufficient = Boolean(parsed && balance && parsed.gt(balance))
  const sameToken = tokenIn === tokenOut
  const quoteNow=useQuoteTime(reviewed?.createdAt)
  const stale =
    reviewed &&
    (reviewed.tokenIn !== tokenIn || reviewed.tokenOut !== tokenOut || reviewed.amountIn !== amount || reviewed.slippageBps !== slippageBps || reviewed.account !== address || quoteExpired(reviewed.createdAt,quoteNow))
  const canQuote = Boolean(address) && Boolean(parsed?.isPositive()) && Boolean(balance) && !insufficient && !sameToken && !quoting && !swapping && !lock.busy && Boolean(tokenAddress(tokenIn, ARC_ID) && tokenAddress(tokenOut, ARC_ID))

  function flip() {
    setFlipCount((c) => c + 1)
    setTokenIn(tokenOut)
    setTokenOut(tokenIn)
    setReviewed(null)
    setDone(null)
  }

  async function onQuote() {
    if (!address) return
    if (!await acquireWalletLock('Swap quote')) return
    setQuoting(true)
    setError(null)
    setDone(null)
    try {
      const adapter = await getAdapter(ARC_ID, address)
      const estimate = await appKit.estimateSwap({
        from: { adapter, chain: 'Arc_Testnet' },
        tokenIn: TOKENS[tokenIn].swapAlias,
        tokenOut: TOKENS[tokenOut].swapAlias,
        amountIn: parsed!.toString(),
        config: { slippageBps, allowanceStrategy: 'approve' },
      })
      if(estimate.fromAddress.toLowerCase()!==address.toLowerCase() || estimate.toAddress.toLowerCase()!==address.toLowerCase()) throw new Error('Swap estimate does not match the connected wallet.')
      setReviewed({ estimate, tokenIn, tokenOut, amountIn: amount, slippageBps, account: address, createdAt: Date.now() })
    } catch (e) {
      logWalletError('swap quote', e)
      setError(parseOnchainError(e))
      setReviewed(null)
    } finally {
      releaseWalletLock()
      setQuoting(false)
    }
  }

  async function onSwap() {
    if (!address || !reviewed || stale || quoteExpired(reviewed.createdAt) || insufficient || !canQuote) { setReviewed(null); return }
    if (!await acquireWalletLock('Swap')) return
    setSwapping(true)
    setError(null)
    const id = addActivity(address, {
      kind: 'swap',
      status: 'pending',
      token: reviewed.tokenIn,
      amount: parsed!.toString(),
      tokenOut: reviewed.tokenOut,
      chainId: ARC_ID,
      toChainId: ARC_ID,
    })
    if (!id) { releaseWalletLock(); setSwapping(false); return }
    let attempted=false
    try {
      const adapter = await getAdapter(ARC_ID,address,undefined,approvalGuard({[tokenAddress(reviewed.tokenIn,ARC_ID)!]:parsed!.raw},{chainId:ARC_ID,owner:address,createdAt:reviewed.createdAt,spenders:{[tokenAddress(reviewed.tokenIn,ARC_ID)!]:[ARC_ADAPTER]}}),[ARC_ID],event=>{if(!isApproval(event.data))updateActivity(address,id,{txHash:event.hash,txUrl:txUrl(ARC_ID,event.hash)})},()=>assertFresh(reviewed.createdAt))
      if (quoteExpired(reviewed.createdAt)) throw new Error('Quote expired. Review again.')
      attempted=true
      const result = await appKit.swap({
        from: { adapter, chain: 'Arc_Testnet' },
        tokenIn: TOKENS[reviewed.tokenIn].swapAlias,
        tokenOut: TOKENS[reviewed.tokenOut].swapAlias,
        amountIn: parsed!.toString(),
        config: { slippageBps: reviewed.slippageBps, stopLimit: reviewed.estimate.stopLimit.amount, allowanceStrategy: 'approve', batchTransactions: false },
      })
      updateActivity(address,id,{ txHash: result.txHash, txUrl: result.txHash ? txUrl(ARC_ID,result.txHash) : undefined })
      let status = result.progress.status as string
      let amountOut = result.amountOut
      if (status !== 'DONE' && status !== 'FAILED') {
        updateActivity(address, id, { txHash: result.txHash, txUrl: result.txHash ? txUrl(ARC_ID, result.txHash) : undefined })
        const final = await appKit.waitForSwap({ result })
        status = final.progress.status
        amountOut = final.destination?.amount ?? amountOut
      }
      const ok = status === 'DONE'
      updateActivity(address, id, {
        status: ok ? 'success' : status === 'FAILED' ? 'failed' : 'pending',
        amountOut,
        txHash: result.txHash,
        txUrl: result.txHash ? txUrl(ARC_ID, result.txHash) : undefined,
        error: ok ? undefined : 'Swap did not complete.',
      })
      setDone({ amountOut, url: result.txHash ? txUrl(ARC_ID, result.txHash) : undefined, status })
      setReviewed(null)
      setAmount('')
      void balances.refetch()
    } catch (e) {
      logWalletError('swap', e)
      const p = parseOnchainError(e)
      updateActivity(address, id, { status: attempted?'pending':'cancelled', error: p.message, note: attempted?'Verify whether the swap was submitted before repeating.':undefined })
      setError(p)
      setReviewed(null)
    } finally {
      releaseWalletLock()
      setSwapping(false)
    }
  }

  const out = reviewed?.estimate.estimatedOutput
  const minOut = reviewed?.estimate.stopLimit

  return (
    <Card>
      {SWAP_TOKENS.length < 2 && <Notice tone="warn">Swap is unavailable until at least two verified Arc token addresses are configured.</Notice>}
      <SectionTitle title="Swap tokens" subtitle="Exchange USDC, EURC and cirBTC on Arc Testnet." />
      <div className="space-y-4">
        <Field label="Network">
          <div className="inner flex min-h-12 items-center gap-2.5 rounded-2xl px-3.5 text-sm font-semibold">
            {arc && <arc.Icon size={22} className="chain-badge" variant="background" />}
            {arc?.name ?? 'Arc Testnet'}
          </div>
        </Field>

        <Field label="From">
          <div className="space-y-2.5">
            <TokenSelect label="Token to sell" value={tokenIn} onChange={(s) => { setTokenIn(s); setReviewed(null) }} options={SWAP_TOKENS} />
            <AmountInput value={amount} onChange={(v) => { setAmount(v); setDone(null) }} symbol={tokenIn} balance={balance} />
          </div>
        </Field>

        <div className="flex justify-center">
          <motion.button
            type="button"
            onClick={flip}
            aria-label="Reverse swap direction"
            whileTap={{ scale: 0.9 }}
            whileHover={{ scale: 1.06 }}
            transition={SPRING_SNAPPY}
            className="inner flex size-11 items-center justify-center rounded-full transition-colors hover:bg-white/10"
          >
            <motion.span
              animate={{ rotate: flipCount * 180 }}
              transition={SPRING_SNAPPY}
              className="inline-flex"
            >
              <ArrowDownUp className="size-4" aria-hidden />
            </motion.span>
          </motion.button>
        </div>

        <Field label="To">
          <TokenSelect label="Token to buy" value={tokenOut} onChange={(s) => { setTokenOut(s); setReviewed(null) }} options={SWAP_TOKENS} />
        </Field>

        <Field label="Slippage tolerance">
          <SegmentedControl
            layoutId="swapSlippage"
            ariaLabel="Slippage tolerance"
            value={slippageBps}
            onChange={setSlippageBps}
            options={SLIPPAGE_OPTIONS}
            fullWidth={false}
          />
        </Field>

        <AnimatePresence initial={false}>
          {sameToken && (
            <Notice key="same" tone="warn">
              Choose two different tokens.
            </Notice>
          )}
          {insufficient && (
            <Notice key="insufficient" tone="danger">
              Amount is higher than your {tokenIn} balance on Arc Testnet.
            </Notice>
          )}
          {error && <ErrorNotice key="error" error={error} />}
        </AnimatePresence>

        <AnimatePresence initial={false}>
          {reviewed && !stale && out && (
            <motion.div
              key="swap-quote"
              variants={DISCLOSURE_VARIANTS}
              initial="initial"
              animate="animate"
              exit="exit"
              className="inner space-y-2 rounded-2xl p-4"
            >
              <Row label="You pay" value={`${reviewed.amountIn} ${reviewed.tokenIn}`} />
              <Row label="Estimated receive" value={`${out.amount} ${reviewed.tokenOut}`} />
              {minOut && <Row label="Minimum receive" value={`${minOut.amount} ${reviewed.tokenOut}`} />}
              {reviewed.estimate.fees?.map((f, i) => (
                <Row key={i} label={`Fee (${f.type})`} value={f.amount ? `${f.amount} ${f.token}` : 'n/a'} />
              ))}
              <Row label="Slippage" value={`${reviewed.slippageBps / 100}%`} />
            </motion.div>
          )}
          {stale && (
            <Notice key="stale" tone="info">
              Inputs changed. Get a fresh quote before swapping.
            </Notice>
          )}
        </AnimatePresence>

        {reviewed && !stale ? (
          <PrimaryButton onClick={() => void onSwap()} loading={swapping} disabled={lock.busy || insufficient}>
            {swapping ? 'Swapping…' : `Swap ${reviewed.amountIn} ${reviewed.tokenIn} to ${reviewed.tokenOut}`}
          </PrimaryButton>
        ) : (
          <PrimaryButton onClick={() => void onQuote()} disabled={!canQuote} loading={quoting}>
            {quoting ? 'Getting quote…' : 'Review quote'}
          </PrimaryButton>
        )}

        <AnimatePresence initial={false}>
          {done && (
            <Notice key="done" tone={done.status === 'DONE' ? 'success' : 'danger'}>
              {done.status === 'DONE' ? `Swap complete${done.amountOut ? `: received ${done.amountOut}` : ''}.` : 'Swap did not complete.'}{' '}
              {done.url && <ExplorerLink href={done.url} />}
            </Notice>
          )}
        </AnimatePresence>

        <p className="flex items-start gap-2 text-xs leading-relaxed text-pretty" style={{ color: 'var(--subtle)' }}>
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          Swaps are routed through a swap service provider (a third-party aggregator or Circle) that may vary by route, and are subject to that provider's terms.
          On Arc, USDC is also the gas token, so there is no USDC-to-native swap.
        </p>
      </div>
    </Card>
  )
}
