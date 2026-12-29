import { useQuery } from '@tanstack/react-query'
import type { Address } from 'viem'
import { appKit } from '@/lib/appkit'
import { railChainByKit } from '@/lib/chains'

export interface GatewayChainBalance {
  kit: string
  chainId: number | undefined
  confirmed: string
  pending: string
}

export interface GatewayBalanceData {
  total: string
  totalPending: string
  chains: GatewayChainBalance[]
}

/** Unified USDC balance held in Gateway for `owner`, with a per-chain breakdown. Read-only. */
export function useGatewayBalance(owner: Address | undefined) {
  return useQuery<GatewayBalanceData>({
    queryKey: ['gateway-balance', owner],
    enabled: Boolean(owner),
    refetchInterval: 20_000,
    queryFn: async () => {
      const res = await appKit.unifiedBalance.getBalances({
        sources: { address: owner as Address },
        networkType: 'testnet',
        includePending: true,
      })
      const chains: GatewayChainBalance[] = []
      for (const account of res.breakdown) {
        for (const row of account.breakdown) {
          const kit = String(row.chain)
          chains.push({
            kit,
            chainId: railChainByKit(kit)?.id,
            confirmed: row.confirmedBalance,
            pending: row.pendingBalance ?? '0',
          })
        }
      }
      return {
        total: res.totalConfirmedBalance,
        totalPending: res.totalPendingBalance ?? '0',
        chains,
      }
    },
  })
}
