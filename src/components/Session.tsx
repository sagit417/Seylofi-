import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { useLogin, usePrivy, useWallets } from '@privy-io/react-auth'
import { useAccount } from 'wagmi'
import { useQueryClient } from '@tanstack/react-query'
import { LoaderCircle, Wallet } from 'lucide-react'
import { toast } from 'sonner'
import { linkedWallet, sessionAddress } from '@/lib/session'

function useWalletSession() {
  const { authenticated, ready, user, logout, connectWallet } = usePrivy()
  const { wallets, ready: walletsReady } = useWallets()
  const account = useAccount()
  const client = useQueryClient()
  const [slow, setSlow] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const { login } = useLogin({
    onError: error => {
      if (String(error) !== 'exited_auth_flow') toast.error('Sign-in failed. Check your connection and try again.')
    },
  })
  const waiting = !ready || (authenticated && !walletsReady)
  useEffect(() => {
    if (!waiting) return
    const timer = window.setTimeout(() => setSlow(true), 12000)
    return () => window.clearTimeout(timer)
  }, [waiting])
  const address = sessionAddress(
    ready && authenticated && walletsReady && account.isConnected && !leaving,
    linkedWallet(wallets, user?.linkedAccounts),
    account.address,
  )
  function signOut() {
    setLeaving(true)
    void logout().then(() => client.clear()).catch(() => toast.error('Could not sign out. Please try again.'))
      .finally(() => setLeaving(false))
  }
  function connect() {
    if (waiting) {
      toast.error('Privy is taking longer than expected. Check your connection and reload to retry.', {
        action: { label: 'Reload', onClick: () => window.location.reload() },
      })
    } else if (authenticated) {
      connectWallet({ walletChainType: 'ethereum-only', description: 'Choose a wallet linked to this account.' })
    } else {
      login()
    }
  }
  return {
    address, authenticated, signOut, connect, waiting, slow, leaving,
    chainId: address ? account.chainId : undefined,
  }
}

const Session = createContext<ReturnType<typeof useWalletSession> | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  return <Session.Provider value={useWalletSession()}>{children}</Session.Provider>
}

export function useSession() {
  const value = useContext(Session)
  if (!value) throw new Error('Missing wallet session')
  return value
}

export function ConnectButton({ compact = false }: { compact?: boolean }) {
  const { connect, authenticated, waiting, slow, leaving } = useSession()
  const loading = (waiting && !slow) || leaving
  return (
    <button
      type="button" onClick={connect} disabled={loading} aria-busy={loading}
      className={compact ? 'connect-small btn-primary' : 'connect-wide btn-primary'}
    >
      {loading ? <LoaderCircle className="animate-spin" size={18} /> : <Wallet size={18} />}
      {leaving ? 'Signing out…' : waiting && slow ? 'Connection help' : authenticated ? 'Reconnect wallet' : 'Connect wallet'}
    </button>
  )
}
