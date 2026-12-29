import { useCallback } from 'react'
import { useAccount,useSwitchChain } from 'wagmi'
import { isAddress,numberToHex,type Chain,type EIP1193Provider } from 'viem'
import { railChain,type RailChainId } from './chains'

const isUnrecognizedChain = (error: unknown) => {
  const e = error as { code?: number; data?: { originalError?: { code?: number } } }
  return e?.code === 4902 || e?.data?.originalError?.code === 4902
}

/** Adds a missing chain to the wallet when a switch fails with 4902, then retries the switch. */
export async function assertActiveAccount(provider: EIP1193Provider, expected: string | undefined) {
  if (!expected || !isAddress(expected)) throw new Error('Connect the original wallet first.')
  const accounts = await provider.request({ method: 'eth_accounts' })
  if (!accounts[0] || accounts[0].toLowerCase() !== expected.toLowerCase()) {
    throw new Error('Wallet account changed. Reconnect the original account and review again.')
  }
}

const SIGNING_METHOD = /^(?:eth_sendTransaction|eth_sendRawTransaction|eth_signTransaction|eth_sign|personal_sign|eth_signTypedData(?:_v[1-4])?|wallet_sendCalls)$/

export function withAddChainFallback(provider: EIP1193Provider, chains: readonly Chain[], expected: string, mintOnlyChain?: number, validateSign?: (args: {method:string;params?:unknown;activeChain?:number})=>void|Promise<void>, signChains:readonly number[]=chains.map(c=>c.id), onBroadcast?: (event:{hash:string;chainId:number;to?:string;data?:string})=>void, beforeSubmit?:(chain:number)=>void): EIP1193Provider {
  const send = provider.request.bind(provider) as (args: { method: string; params?: unknown }) => Promise<unknown>
  const request = (async (args: { method: string; params?: unknown }) => {
    let signingChain:number|undefined
    if (SIGNING_METHOD.test(args.method)) {
      await assertActiveAccount(provider, expected)
      const active = await readWalletChain(provider)
      signingChain=active
      if (!signChains.includes(active) || !chains.some(c => c.id === active)) throw new Error('Refusing a wallet request outside supported testnets.')
      if (mintOnlyChain !== undefined && active !== mintOnlyChain) throw new Error('Recovery may only submit a destination-chain transaction. Source-chain signing is blocked.')
      const first:unknown = Array.isArray(args.params) ? args.params[0] : undefined
      if (/^eth_signTypedData/.test(args.method) && typeof first==='string' && /^0x[0-9a-f]{40}$/i.test(first) && first.toLowerCase()!==expected.toLowerCase()) throw new Error('Typed-data signing account differs from review.')
      const from = first && typeof first === 'object' ? (first as {from?: unknown}).from : undefined
      const requestedChain = first && typeof first==='object' ? (first as {chainId?:unknown}).chainId : undefined
      if(requestedChain!==undefined && Number(requestedChain)!==active) throw new Error('Wallet request chain differs from its active chain.')
      if (typeof from === 'string' && from.toLowerCase() !== expected.toLowerCase()) throw new Error('Signing account differs from the reviewed wallet.')
      if(validateSign){
        await validateSign({...args,activeChain:active})
        await assertActiveAccount(provider,expected)
        if(await readWalletChain(provider)!==active)throw new Error('Network changed during validation.')
      }
      beforeSubmit?.(active)
    }
    try {
      const response=await send(args)
      if(args.method==='eth_sendTransaction' && typeof response==='string' && /^0x[0-9a-f]{64}$/i.test(response)){
        const first:unknown=Array.isArray(args.params)?args.params[0]:undefined
        const tx=first&&typeof first==='object'?first as {to?:unknown;data?:unknown}:undefined
        if(onBroadcast&&signingChain!==undefined) onBroadcast({hash:response,chainId:signingChain,to:typeof tx?.to==='string'?tx.to:undefined,data:typeof tx?.data==='string'?tx.data:undefined})
      }
      return response
    } catch (error) {
      if (args.method !== 'wallet_switchEthereumChain' || !isUnrecognizedChain(error)) throw error
      const [{ chainId }] = args.params as [{ chainId: string }]
      const chain = chains.find((c) => c.id === Number(chainId))
      if (!chain) throw error
      await send({
        method: 'wallet_addEthereumChain',
        params: [
          {
            chainId: numberToHex(chain.id),
            chainName: chain.name,
            nativeCurrency: chain.nativeCurrency,
            rpcUrls: [...chain.rpcUrls.default.http],
            blockExplorerUrls: chain.blockExplorers ? [chain.blockExplorers.default.url] : undefined,
          },
        ],
      })
      return send(args)
    }
  }) as EIP1193Provider['request']

  return new Proxy(provider, {
    get(target, prop) {
      if (prop === 'request') return request
      const value: unknown = Reflect.get(target, prop, target)
      return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value
    },
  })
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function readWalletChain(provider: EIP1193Provider): Promise<number> {
  const hex = (await provider.request({ method: 'eth_chainId' })) as string
  return Number(hex)
}

/**
 * Returns a function that makes sure the wallet is on `chainId` and resolves with its provider.
 * It asks the wallet which chain it is on right now (not a possibly stale React value) and
 * only switches when needed, so no extra wallet request is opened.
 */
export function useEnsureChain() {
  const { connector } = useAccount()
  const { switchChainAsync } = useSwitchChain()

  return useCallback(
    async (requiredChainId: RailChainId, expected: string | undefined): Promise<EIP1193Provider> => {
      if (!connector) throw new Error('Connect your wallet first.')
      const provider = (await connector.getProvider()) as EIP1193Provider
      await assertActiveAccount(provider, expected)
      if ((await readWalletChain(provider)) !== requiredChainId) {
        await switchChainAsync({ chainId: requiredChainId })
        let ready = false
        for (let i = 0; i < 20 && !ready; i += 1) {
          ready = (await readWalletChain(provider)) === requiredChainId
          if (!ready) await sleep(250)
        }
        if (!ready) {
          throw new Error(
            `Your wallet did not switch to ${railChain(requiredChainId)?.name ?? 'the requested network'}. Switch network in your wallet and try again.`,
          )
        }
      }
      await assertActiveAccount(provider, expected)
      return provider
    },
    [connector, switchChainAsync],
  )
}

