import { createConfig, type SetActiveWalletForWagmiType } from '@privy-io/wagmi'
import type { PrivyClientConfig } from '@privy-io/react-auth'
import { arcTestnet, sepolia, baseSepolia, arbitrumSepolia, polygonAmoy } from 'viem/chains'
import { transportFor } from './lib/rpc'
import { linkedWallet } from './lib/session'

const chains = [arcTestnet, sepolia, baseSepolia, arbitrumSepolia, polygonAmoy] as const
export const privyAppId = import.meta.env.VITE_PRIVY_APP_ID?.trim() || 'cmy6h4u9901ix0gjnu1mh8wcv'

export const privyConfig: PrivyClientConfig = {
  appearance: {
    theme: '#16151f',
    accentColor: '#bfa5ff',
    logo: new URL('/seylofi.svg', window.location.origin).href,
    landingHeader: 'Sign in to Seylofi',
    showWalletLoginFirst: true,
    walletChainType: 'ethereum-only',
    walletList: ['detected_wallets', 'metamask', 'coinbase_wallet', 'rainbow', 'wallet_connect'],
  },
  loginMethods: ['wallet', 'email', 'google'],
  embeddedWallets: { ethereum: { createOnLogin: 'users-without-wallets' } },
  defaultChain: arcTestnet,
  supportedChains: [...chains],
  walletConnectCloudProjectId: import.meta.env.VITE_WALLETCONNECT_PROJECT_ID?.trim() || undefined,
}

export const activeWallet: SetActiveWalletForWagmiType = ({ wallets, user }) =>
  linkedWallet(wallets, user?.linkedAccounts)

export const config = createConfig({
  chains,
  transports: {
    [arcTestnet.id]: transportFor(arcTestnet.id),
    [sepolia.id]: transportFor(sepolia.id),
    [baseSepolia.id]: transportFor(baseSepolia.id),
    [arbitrumSepolia.id]: transportFor(arbitrumSepolia.id),
    [polygonAmoy.id]: transportFor(polygonAmoy.id),
  },
})
