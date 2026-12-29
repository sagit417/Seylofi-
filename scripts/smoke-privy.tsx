// Browser-test double for the Privy session boundary. Only loaded by smoke-build.mjs.
import { useSyncExternalStore, type ReactNode } from 'react'
const address = '0x1111111111111111111111111111111111111111'
const wallet = {
  address, chainId: 'eip155:5042002', meta: { id: 'test', name: 'Test wallet' },
  walletClientType: 'metamask', getEthereumProvider: () => Promise.resolve((window as Window & { ethereum?: unknown }).ethereum),
}
const wallets = [wallet]
const user = { linkedAccounts: [{ type: 'wallet', chainType: 'ethereum', address }] }
const subscribe = (listener: () => void) => {
  window.addEventListener('testSession', listener)
  return () => window.removeEventListener('testSession', listener)
}
function setSession(on: boolean) {
  sessionStorage.setItem('smokeSession', String(on))
  window.dispatchEvent(new Event('testSession'))
}

export function PrivyProvider({ children }: { children: ReactNode }) { return children }
export function usePrivy() {
  const authenticated = useSyncExternalStore(subscribe, () => sessionStorage.getItem('smokeSession') === 'true')
  return { authenticated, ready: true, user: authenticated ? user : null,
    logout: () => Promise.resolve(setSession(false)), connectWallet: () => setSession(true) }
}
export function useWallets() { return { wallets, ready: true } }
export function useLogin() { return { login: () => setSession(true) } }
export function useConnectWallet() { return {} }
export function useConnectOrCreateWallet() { return {} }
