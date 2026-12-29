import { arcTestnet, sepolia, baseSepolia, arbitrumSepolia, polygonAmoy } from 'viem/chains'
import type { Chain } from 'viem'
import NetworkArc from '@web3icons/react/icons/networks/NetworkArc'
import NetworkEthereum from '@web3icons/react/icons/networks/NetworkEthereum'
import NetworkBase from '@web3icons/react/icons/networks/NetworkBase'
import NetworkArbitrumOne from '@web3icons/react/icons/networks/NetworkArbitrumOne'
import NetworkPolygon from '@web3icons/react/icons/networks/NetworkPolygon'
import { buildAddressExplorerUrl, buildTxExplorerUrl, requireChain } from '@/onchain-facts'

/** App Kit chain identifiers used by Seylofi (testnet only). */
export type KitChain =
  | 'Arc_Testnet'
  | 'Ethereum_Sepolia'
  | 'Base_Sepolia'
  | 'Arbitrum_Sepolia'
  | 'Polygon_Amoy_Testnet'

type IconComponent = typeof NetworkArc

export type RailChainId =
  | typeof arcTestnet.id
  | typeof sepolia.id
  | typeof baseSepolia.id
  | typeof arbitrumSepolia.id
  | typeof polygonAmoy.id

export interface RailChain {
  id: RailChainId
  kit: KitChain
  name: string
  short: string
  viem: Chain
  Icon: IconComponent
}

export const RAIL_CHAINS: readonly RailChain[] = [
  { id: arcTestnet.id, kit: 'Arc_Testnet', name: 'Arc Testnet', short: 'Arc', viem: arcTestnet, Icon: NetworkArc },
  { id: sepolia.id, kit: 'Ethereum_Sepolia', name: 'Ethereum Sepolia', short: 'Ethereum', viem: sepolia, Icon: NetworkEthereum },
  { id: baseSepolia.id, kit: 'Base_Sepolia', name: 'Base Sepolia', short: 'Base', viem: baseSepolia, Icon: NetworkBase },
  { id: arbitrumSepolia.id, kit: 'Arbitrum_Sepolia', name: 'Arbitrum Sepolia', short: 'Arbitrum', viem: arbitrumSepolia, Icon: NetworkArbitrumOne },
  { id: polygonAmoy.id, kit: 'Polygon_Amoy_Testnet', name: 'Polygon Amoy', short: 'Polygon', viem: polygonAmoy, Icon: NetworkPolygon },
]

export const ARC_ID = arcTestnet.id
export const SEPOLIA_ID = sepolia.id

export function railChain(id: number | undefined): RailChain | undefined {
  return RAIL_CHAINS.find((c) => c.id === id)
}

export function railChainByKit(kit: string): RailChain | undefined {
  return RAIL_CHAINS.find((c) => c.kit === kit)
}

export function chainLabel(id: number | undefined): string {
  return railChain(id)?.name ?? (id ? `Chain ${id}` : 'Unknown')
}

export function txUrl(chainId: number, hash: string): string {
  return buildTxExplorerUrl(chainId, hash)
}

export function addressUrl(chainId: number, address: string): string {
  return buildAddressExplorerUrl(chainId, address)
}

export function explorerBase(chainId: number): string {
  return requireChain(chainId).explorerBase
}
