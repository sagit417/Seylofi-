import { getAddress, type Address } from 'viem'
import TokenUSDC from '@web3icons/react/icons/tokens/TokenUSDC'
import TokenEURC from '@web3icons/react/icons/tokens/TokenEURC'
import TokenBTC from '@web3icons/react/icons/tokens/TokenBTC'
import { getUsdc } from '@/onchain-facts'
import { ARC_ID, SEPOLIA_ID } from './chains'
import { baseSepolia } from 'viem/chains'

export type TokenSymbol = 'USDC' | 'EURC' | 'cirBTC'

type IconComponent = typeof TokenUSDC

export interface TokenMeta {
  symbol: TokenSymbol
  name: string
  decimals: number
  /** Alias App Kit expects for bridging (case-sensitive). */
  bridgeAlias: 'USDC' | 'EURC' | 'cirBTC'
  /** Alias App Kit expects for swapping. */
  swapAlias: 'USDC' | 'EURC' | 'CIRBTC'
  Icon: IconComponent
}

export const TOKENS: Record<TokenSymbol, TokenMeta> = {
  USDC: { symbol: 'USDC', name: 'USD Coin', decimals: 6, bridgeAlias: 'USDC', swapAlias: 'USDC', Icon: TokenUSDC },
  EURC: { symbol: 'EURC', name: 'Euro Coin', decimals: 6, bridgeAlias: 'EURC', swapAlias: 'EURC', Icon: TokenEURC },
  cirBTC: { symbol: 'cirBTC', name: 'Circle Bitcoin', decimals: 8, bridgeAlias: 'cirBTC', swapAlias: 'CIRBTC', Icon: TokenBTC },
}

export const TOKEN_LIST: readonly TokenMeta[] = [TOKENS.USDC, TOKENS.EURC, TOKENS.cirBTC]

/** Pinned Circle-published testnet deployments. Never silently replace assets via environment input.
 * Sources: https://www.circle.com/eurc and
 * https://developers.circle.com/gateway/quickstarts/unified-balance-evm */
const EXTRA_TOKEN_ADDRESSES: Record<'EURC' | 'cirBTC', Record<number, Address | undefined>> = {
  EURC: {
    [ARC_ID]: getAddress('0x89B50855Aa3bE2F677cD6303Cec089B5F319D72a'),
    [SEPOLIA_ID]: getAddress('0x08210F9170F89Ab7658F0B5E3fF39b0E03C594D4'),
    [baseSepolia.id]: getAddress('0x808456652fdb597867f38412077A9182bf77359F'),
  },
  cirBTC: {
    [ARC_ID]: getAddress('0xf0C4a4CE82A5746AbAAd9425360Ab04fbBA432BF'),
    [SEPOLIA_ID]: getAddress('0x3a3fe695F684Bf9b9e43CF43C2b895Ea5e392bB3'),
  },
}
/** Contract address of `symbol` on `chainId`, or undefined when Seylofi has no known deployment there. */
export function tokenAddress(symbol: TokenSymbol, chainId: number): Address | undefined {
  if (symbol === 'USDC') {
    const usdc = getUsdc(chainId)
    return usdc ? (usdc.address as Address) : undefined
  }
  return EXTRA_TOKEN_ADDRESSES[symbol][chainId]
}

export function tokensOnChain(chainId: number): TokenMeta[] {
  return TOKEN_LIST.filter((t) => tokenAddress(t.symbol, chainId))
}
