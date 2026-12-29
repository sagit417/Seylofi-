import { useRef, type ReactNode } from 'react'
import { motion } from 'framer-motion'
import {
  ArrowDownLeft, ArrowLeftRight, ArrowUpRight, ChartPie, CircleHelp,
  Copy, History, Landmark, Layers, LogOut, ShieldCheck, Wallet, X,
} from 'lucide-react'
import { toast } from 'sonner'
import { railChain } from '@/lib/chains'
import { SPRING_PILL } from '@/lib/motion'
import { useWalletLock } from '@/lib/walletLock'
import { shortAddress } from './RecipientInput'
import { Logo } from './Logo'
import { Notice } from './ui'
import { ConnectButton, useSession } from './Session'
import { Overview, Networks } from './Overview'

const TABS = [
  { id: 'send', label: 'Send', Icon: ArrowUpRight },
  { id: 'receive', label: 'Receive', Icon: ArrowDownLeft },
  { id: 'swap', label: 'Swap', Icon: ArrowLeftRight },
  { id: 'bridge', label: 'Bridge', Icon: Layers },
  { id: 'gateway', label: 'Gateway', Icon: Landmark },
  { id: 'royalties', label: 'Royalties', Icon: ChartPie },
  { id: 'activity', label: 'Activity', Icon: History },
] as const

export type TabId = (typeof TABS)[number]['id']

function Help() {
  const dialog = useRef<HTMLDialogElement>(null)
  return (
    <>
      <button type="button" className="icon-button" onClick={() => dialog.current?.showModal()} aria-label="Help">
        <CircleHelp size={21} />
      </button>
      <dialog className="panel-dialog" aria-labelledby="help-title" ref={dialog}>
        <div className="heading-row">
          <h2 id="help-title">Using Seylofi</h2>
          <button type="button" className="icon-button" aria-label="Close help" onClick={() => dialog.current?.close()}><X /></button>
        </div>
        <h3>Connect a wallet</h3>
        <p>Sign in with Privy using an existing wallet, email or Google. If you don’t have a wallet, Privy can create one for you.</p>
        <h3>Get test tokens</h3>
        <p>Copy your address from Receive and use the <a href="https://faucet.circle.com" target="_blank" rel="noopener noreferrer">Circle faucet</a>. Test tokens have no cash value. On Arc, leave some USDC for network fees.</p>
        <h3>Move assets</h3>
        <p>Use Send for payments on one network, Swap to exchange tokens on Arc, or Bridge to move tokens between networks. Gateway combines USDC deposits. Royalties divides a payment between recipients.</p>
        <h3>Check progress</h3>
        <p>Review pending transfers in Activity before retrying. Your transaction history and saved splits stay in this browser for the connected wallet.</p>
      </dialog>
    </>
  )
}

function Account() {
  const { address, authenticated, signOut, chainId, leaving } = useSession()
  const { busy } = useWalletLock()
  const dialog = useRef<HTMLDialogElement>(null)
  const network = railChain(chainId)
  return (
    <>
      {address ? (
        <button type="button" onClick={() => dialog.current?.showModal()} className="account-trigger">
          <Wallet size={17} /> {shortAddress(address)}
        </button>
      ) : (
        <>
          <ConnectButton compact />
          {authenticated && <button type="button" disabled={leaving || busy} className="icon-button" onClick={signOut} aria-label="Sign out"><LogOut size={18} /></button>}
        </>
      )}
      {address && (
        <dialog className="panel-dialog" ref={dialog} aria-labelledby="account-title">
          <div className="heading-row">
            <h2 id="account-title">Wallet</h2>
            <button type="button" className="icon-button" aria-label="Close wallet" onClick={() => dialog.current?.close()}><X /></button>
          </div>
          <h3>{network?.name ?? 'Unsupported network'}</h3>
          <p className="mono break-all">{address}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button type="button" className="btn-primary connect-small" onClick={() => {
              if (!navigator.clipboard) {
                toast.error('Select the address and copy it manually.')
                return
              }
              void navigator.clipboard.writeText(address).then(() => toast.success('Address copied')).catch(() => toast.error('Select the address and copy it manually.'))
            }}><Copy size={16} /> Copy address</button>
            <button type="button" disabled={busy} className="account-trigger" onClick={signOut}><LogOut size={16} /> Sign out</button>
          </div>
        </dialog>
      )}
    </>
  )
}

export function Layout({ tab, onTab, pendingCount, children }: {
  tab: TabId
  onTab: (tab: TabId) => void
  pendingCount: number
  children: ReactNode
}) {
  const lock = useWalletLock()
  const { address, authenticated, waiting } = useSession()
  const showNetworks = ['send', 'receive', 'swap', 'bridge'].includes(tab)
  return (
    <div className="shell">
      <header className="app-header">
        <Logo />
        <div className="header-actions">
          <span className="testnet"><i />Testnet</span>
          <Help />
          <Account />
        </div>
      </header>
      <Overview />
      <nav className="nav-bar" aria-label="Sections">
        {TABS.map(({ id, label, Icon }) => (
          <button
            key={id} type="button" aria-current={tab === id ? 'page' : undefined}
            onClick={event => {
              event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center' })
              onTab(id)
            }}
          >
            {tab === id && <motion.span className="active-tab" layoutId="current" transition={SPRING_PILL} />}
            <Icon aria-hidden size={19} /> <span>{label}</span>
            {id === 'activity' && pendingCount > 0 && <b aria-label={pendingCount + ' pending'}>{pendingCount}</b>}
          </button>
        ))}
      </nav>
      {lock.busy && <div className="mb-4"><Notice tone="warn">Open your wallet to approve or reject {lock.label}. Other actions are paused until it finishes.</Notice></div>}
      {authenticated && !waiting && !address && <div className="mb-4"><Notice>Reconnect a wallet linked to your Privy account, or sign out to use another account.</Notice></div>}
      <main className={showNetworks ? 'workspace with-networks' : 'workspace'}>
        <div className="min-w-0">{children}</div>
        {showNetworks && <Networks />}
      </main>
      <footer>
        <span><ShieldCheck size={15} /> Testnet only · No real funds</span>
        <span>Wallet authentication by <a href="https://www.privy.io/" target="_blank" rel="noopener noreferrer">Privy</a></span>
      </footer>
    </div>
  )
}
