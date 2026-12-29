import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { QRCodeSVG } from 'qrcode.react'
import { positiveExactAmount } from '@/lib/quote'
import { ConnectButton, useSession } from '@/components/Session'
import { Check, Copy, QrCode } from 'lucide-react'
import { toast } from 'sonner'
import { RAIL_CHAINS, addressUrl, type RailChainId } from '@/lib/chains'
import { TOKENS, tokensOnChain, type TokenSymbol } from '@/lib/tokens'
import { EASE_SMOOTH } from '@/lib/motion'
import { getShareBase } from '@/lib/share'
import { useBalances } from '@/hooks/useBalances'
import { AmountInput } from '@/components/AmountInput'
import { ChainSelect, TokenSelect } from '@/components/Selectors'
import { Card, ExplorerLink, Field, GhostButton, SectionTitle, Skeleton } from '@/components/ui'

function CopyIcon({ copied }: { copied: boolean }) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      {copied ? (
        <motion.span
          key="check"
          initial={{ opacity: 0, scale: 0.6 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.6 }}
          transition={{ duration: 0.14, ease: EASE_SMOOTH }}
          className="inline-flex"
          style={{ color: 'var(--success)' }}
        >
          <Check className="size-3.5" aria-hidden />
        </motion.span>
      ) : (
        <motion.span
          key="copy"
          initial={{ opacity: 0, scale: 0.6 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.6 }}
          transition={{ duration: 0.14, ease: EASE_SMOOTH }}
          className="inline-flex"
        >
          <Copy className="size-3.5" aria-hidden />
        </motion.span>
      )}
    </AnimatePresence>
  )
}

export function ReceivePage() {
  const { address } = useSession()
  const balances = useBalances(address)
  const [base, setBase] = useState<string | null>(null)
  const [copied, setCopied] = useState<'address' | 'link' | null>(null)
  const [chainId, setChainId] = useState<RailChainId>(RAIL_CHAINS[0].id)
  const [symbol, setSymbol] = useState<TokenSymbol>('USDC')
  const [amount, setAmount] = useState('')

  useEffect(() => {
    let alive = true
    void getShareBase().then((b) => {
      if (alive) setBase(b)
    })
    return () => {
      alive = false
    }
  }, [])

  const available = useMemo(() => tokensOnChain(chainId), [chainId])
  const activeSymbol: TokenSymbol = symbol
  const tokenAvailable=available.some(t=>t.symbol===symbol)

  const link = useMemo(() => {
    if (!base || !address || !tokenAvailable) return null
    const params = new URLSearchParams({ to: address, token: activeSymbol, chain: String(chainId) })
    if (amount) { const parsed=positiveExactAmount(amount,TOKENS[activeSymbol].decimals); if(!parsed) return null; params.set('amount',parsed.toString()) }
    return `${base}/?${params.toString()}`
  }, [base, address, activeSymbol, chainId, amount,tokenAvailable])

  async function copy(text: string, what: 'address' | 'link') {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(what)
      toast.success(what === 'address' ? 'Address copied' : 'Payment link copied')
      setTimeout(() => setCopied(null), 1800)
    } catch {
      toast.error('Copy failed. Select the text and copy it manually.')
    }
  }


  return (
    <div className="space-y-5">
      <Card>
        <SectionTitle title="Receive payment" subtitle="Share your wallet address or create a payment request." />
        {!address ? (
          <div className="login-empty">
            <div className="inner rounded-2xl px-5 py-7 text-center">
              <QrCode size={42} className="mx-auto mb-3 text-[var(--accent)]" />
              <p className="text-sm">Connect your wallet to see your address and QR code.</p>
            </div>
            <ConnectButton />
          </div>
        ) : (
          <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-start">
            <div className="rounded-2xl bg-white p-3.5 shadow-[0_18px_36px_-18px_rgba(0,0,0,0.7)] ring-1 ring-white/20">
              <QRCodeSVG value={address} size={148} level="M" />
            </div>
            <div className="min-w-0 flex-1 space-y-3.5">
              <div className="label">Your address</div>
              <div className="inner mono break-all rounded-2xl px-4 py-3 text-sm leading-relaxed" style={{ color: 'var(--ink-2)' }}>
                {address}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <GhostButton onClick={() => void copy(address, 'address')}>
                  <CopyIcon copied={copied === 'address'} />
                  {copied === 'address' ? 'Copied' : 'Copy address'}
                </GhostButton>
                <ExplorerLink href={addressUrl(chainId, address)} label="View on explorer" />
              </div>
            </div>
          </div>
        )}
      </Card>

      <Card>
        <SectionTitle title="Request a payment" subtitle="Choose a network, token and optional amount for your payment link." />
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Network">
              <ChainSelect label="Network" value={chainId} onChange={setChainId} />
            </Field>
            <Field label="Token">
              <TokenSelect label="Token" value={activeSymbol} onChange={setSymbol} options={available} />
            </Field>
          </div>
          <Field label="Amount (optional)">
            <AmountInput value={amount} onChange={setAmount} symbol={activeSymbol} />
          </Field>
          <div className="inner rounded-2xl p-4">
            <div className="label mb-1.5">Payment link</div>
            {!tokenAvailable ? (
              <p role="alert" className="text-sm">Select an available token on this network to create a payment link.</p>
            ) : amount && !positiveExactAmount(amount,TOKENS[activeSymbol].decimals) ? (
              <p className="text-sm">Correct or clear the amount to create a payment link.</p>
            ) : !address ? (
              <p className="text-sm text-[var(--subtle)]">Connect your wallet to generate a payment link.</p>
            ) : link ? (
              <div className="mono break-all text-xs leading-relaxed" style={{ color: 'var(--ink-2)' }}>
                {link}
              </div>
            ) : (
              <Skeleton className="h-4 w-3/4" />
            )}
          </div>
          {address && <GhostButton onClick={() => link && void copy(link, 'link')} disabled={!link}>
            <CopyIcon copied={copied === 'link'} />
            {copied === 'link' ? 'Link copied' : 'Copy payment link'}
          </GhostButton>}
        </div>
      </Card>

      {address && <Card>
        <SectionTitle title="Balances" subtitle="ERC-20 balances in your wallet. On Arc, USDC is also the gas token and is shown once." />
        <div className="space-y-4">
          {RAIL_CHAINS.map((c) => (
            <div key={c.id}>
              <div className="mb-2 flex items-center gap-2">
                <c.Icon size={18} className="chain-badge" variant="background" />
                <span className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                  {c.name}
                </span>
              </div>
              <div className="grid gap-2.5 xl:grid-cols-3">
                {tokensOnChain(c.id).map((t) => {
                  const bal = balances.get(c.id, t.symbol)
                  return (
                    <div
                      key={t.symbol}
                      className="inner flex items-center justify-between gap-2 rounded-xl px-3.5 py-3 transition-colors hover:bg-white/[0.04]"
                    >
                      <span className="flex items-center gap-2 text-sm font-semibold">
                        <t.Icon size={18} variant="branded" />
                        {TOKENS[t.symbol].symbol}
                      </span>
                      {balances.isLoading && !bal ? (
                        <Skeleton className="h-4 w-14 rounded-md" />
                      ) : (
                        <span className="text-sm font-medium tabular-nums" style={{ color: 'var(--ink-2)' }}>
                          {bal ? bal.toFixed(t.decimals === 8 ? 6 : 2) : '–'}
                        </span>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      </Card>}
    </div>
  )
}
