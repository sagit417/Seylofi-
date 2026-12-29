import { createPublicClient, fallback, http, type Chain, type PublicClient } from 'viem'
import { getChain } from '@/onchain-facts'

/** Preferred public RPC overrides per chain (read from .env). Public values only. */
function overrides(chainId: number): string[] {
  const env = import.meta.env
  if (chainId === 80002 && env.VITE_POLYGON_AMOY_RPC) return [env.VITE_POLYGON_AMOY_RPC]
  return []
}

/** Ordered RPC URLs for a chain: override, then Arc Studio's registry. viem's default is appended by callers. */
export function rpcUrlsFor(chainId: number): string[] {
  const registry = getChain(chainId)?.rpcUrls ?? []
  return [...new Set([...overrides(chainId), ...registry])]
}

export function transportFor(chainId: number) {
  return fallback([...rpcUrlsFor(chainId).map((url) => http(url)), http()])
}

export function publicClientFor({ chain }: { chain: Chain }): PublicClient {
  return createPublicClient({ chain, transport: transportFor(chain.id) })
}
