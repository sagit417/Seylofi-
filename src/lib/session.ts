import type { Address } from 'viem'

type Account = { type: string; address?: string; chainType?: string }
type Wallet = { address: string }

// A browser extension can expose an account before login or after the user switches accounts.
export function linkedWallet<T extends Wallet>(wallets: readonly T[], accounts?: readonly Account[]) {
  return wallets.find(wallet => accounts?.some(account =>
    account.type === 'wallet' && account.chainType === 'ethereum' &&
    account.address?.toLowerCase() === wallet.address.toLowerCase(),
  ))
}

export function sessionAddress(
  authenticated: boolean,
  wallet: Wallet | undefined,
  address: Address | undefined,
) {
  return authenticated && wallet && address && wallet.address.toLowerCase() === address.toLowerCase()
    ? address
    : undefined
}
