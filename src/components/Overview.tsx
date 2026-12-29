import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowUpRight, ChevronDown, Droplets, Eye, EyeOff, RefreshCw } from 'lucide-react'
import { ARC_ID, RAIL_CHAINS, explorerBase, railChain, type RailChainId } from '@/lib/chains'
import { tokensOnChain } from '@/lib/tokens'
import { useBalances } from '@/hooks/useBalances'
import { DISCLOSURE_VARIANTS } from '@/lib/motion'
import { useSession } from './Session'
import { ChainSelect } from './Selectors'
import { Skeleton } from './ui'

function WalletOverview() {
  const { address, chainId } = useSession()
  const [network, setNetwork] = useState(railChain(chainId)?.id ?? ARC_ID)
  const [hidden, setHidden] = useState(false)
  const balances = useBalances(address)
  return (
    <div className="wallet-overview">
      <div className="flex items-center gap-2">
        <h1>Wallet balances</h1>
        <button className="icon-button" aria-label={hidden ? 'Show balances' : 'Hide balances'} onClick={() => setHidden(!hidden)}>
          {hidden ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
        <button className="icon-button" aria-label="Refresh balances" disabled={balances.isFetching} onClick={() => void balances.refetch()}>
          <RefreshCw size={16} className={balances.isFetching ? 'animate-spin' : ''} />
        </button>
      </div>
      <ChainSelect label="Balance network" value={network} onChange={setNetwork} />
      <div className="overview-tokens">
        {tokensOnChain(network).map(token => {
          const amount = balances.get(network, token.symbol)
          return (
            <div key={token.symbol}>
              <span><token.Icon size={19} variant="branded" /> {token.symbol}</span>
              {hidden ? <b>••••</b> : balances.isLoading ? <Skeleton className="mt-1 h-6 w-16" /> :
                <b title={amount?.toString()}>{amount ? amount.toFixed(token.decimals === 8 ? 6 : 2) : '—'}</b>}
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function Overview() {
  const { address } = useSession()
  return (
    <section className="panorama">
      <div className="landscape" aria-hidden="true"><div /></div>
      {address ? <WalletOverview /> : (
        <div className="welcome">
          <h1>Move money<br /><span>across chains.</span></h1>
          <p>Send, swap, and bridge assets across five testnets.</p>
        </div>
      )}
    </section>
  )
}

export function Networks() {
  const [open, setOpen] = useState<RailChainId>()
  return (
    <aside className="network-stack">
      <section className="card networks">
        <div className="heading-row">
          <h2>Supported networks</h2>
          <span className="network-count">{RAIL_CHAINS.length}</span>
        </div>
        <ul>
          {RAIL_CHAINS.map(chain => {
            const assets = tokensOnChain(chain.id)
            const expanded = open === chain.id
            return (
              <li key={chain.id}>
                <button type="button" className="network-line" aria-expanded={expanded} onClick={() => setOpen(expanded ? undefined : chain.id)}>
                  <span className="network-icon"><chain.Icon size={33} className="chain-badge" variant="background" /></span>
                  {chain.name}
                  <span className="tokens" aria-label={assets.map(t => t.symbol).join(', ')}>
                    {assets.map(t => <span key={t.symbol} title={t.symbol}><t.Icon size={21} variant="branded" /></span>)}
                  </span>
                  <ChevronDown aria-hidden size={16} />
                </button>
                <AnimatePresence initial={false}>
                  {expanded && (
                    <motion.div variants={DISCLOSURE_VARIANTS} initial="initial" animate="animate" exit="exit" className="network-details">
                      <p>{assets.map(t => t.symbol).join(' · ')}</p>
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <span>Chain ID {chain.id}</span>
                        <a href={explorerBase(chain.id)} target="_blank" rel="noopener noreferrer">Explorer <ArrowUpRight size={14} /></a>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </li>
            )
          })}
        </ul>
      </section>
      <a className="card faucet" href="https://faucet.circle.com" target="_blank" rel="noopener noreferrer">
        <span className="drop-icon"><Droplets size={22} /></span>
        <span><strong>Get test tokens</strong><small>Open Circle Faucet</small></span>
        <ArrowUpRight size={19} aria-hidden />
      </a>
    </aside>
  )
}
