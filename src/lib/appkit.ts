import { useCallback } from 'react'
import { AppKit } from '@circle-fin/app-kit'
import { createViemAdapterFromProvider } from '@circle-fin/adapter-viem-v2'
import { RAIL_CHAINS,type RailChainId } from './chains'
import { publicClientFor } from './rpc'
import { useEnsureChain,withAddChainFallback } from './wallet'
export type AppAdapter=Awaited<ReturnType<typeof createViemAdapterFromProvider>>
export const appKit=new AppKit()
/** Returns a function that switches the wallet to `chainId` (when needed) and builds an App Kit adapter. */
export function useAdapter() {
  const ensureChain = useEnsureChain()

  return useCallback(
    async (requiredChainId: RailChainId, expected: string | undefined, mintOnlyChain?: RailChainId, validateSign?: (args:{method:string;params?:unknown;activeChain?:number})=>void|Promise<void>, signChains:readonly RailChainId[]=[requiredChainId], onBroadcast?: (event:{hash:string;chainId:number;to?:string;data?:string})=>void, beforeSubmit?:(chain:number)=>void) => {
      if (!expected) throw new Error("Connect your wallet first.")
      const provider = await ensureChain(requiredChainId, expected)
      return createViemAdapterFromProvider({
        provider: withAddChainFallback(
          provider,
          RAIL_CHAINS.map((c) => c.viem),
          expected, mintOnlyChain, validateSign, signChains, onBroadcast, beforeSubmit,
        ),
        getPublicClient: publicClientFor,
      })
    },
    [ensureChain],
  )
}
