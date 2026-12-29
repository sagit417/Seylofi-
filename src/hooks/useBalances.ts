import { useCallback, useMemo } from 'react'
import { erc20Abi, type Address } from 'viem'
import { useReadContracts } from 'wagmi'
import { Amount } from '@/onchain-money'
import { RAIL_CHAINS, type RailChainId } from '@/lib/chains'
import { TOKENS, tokenAddress, tokensOnChain, type TokenSymbol } from '@/lib/tokens'

interface Call {
  chainId: RailChainId
  symbol: TokenSymbol
  address: Address
}

const CALLS: Call[] = RAIL_CHAINS.flatMap((c) =>
  tokensOnChain(c.id).map((t) => ({ chainId: c.id, symbol: t.symbol, address: tokenAddress(t.symbol, c.id) as Address })),
)

/**
 * ERC-20 balances of the connected wallet for every supported token on every Seylofi chain.
 * On Arc the USDC value is the ERC-20 view only; the native gas balance is never added on top.
 */
export function useBalances(owner: Address | undefined) {
  const { data, isLoading, isFetching, refetch } = useReadContracts({
    contracts: CALLS.map((c) => ({
      address: c.address,
      abi: erc20Abi,
      functionName: 'balanceOf' as const,
      args: [owner as Address] as const,
      chainId: c.chainId,
    })),
    query: { enabled: Boolean(owner), refetchInterval: 20_000 },
  })

  const map = useMemo(() => {
    const m = new Map<string, bigint>()
    CALLS.forEach((c, i) => {
      const r = data?.[i]
      if (r?.status === 'success') m.set(`${c.chainId}:${c.symbol}`, r.result)
    })
    return m
  }, [data])

  const failures = useMemo(() => {
    const f = new Set<string>()
    CALLS.forEach((c, i) => {
      if (data?.[i]?.status === 'failure') f.add(`${c.chainId}:${c.symbol}`)
    })
    return f
  }, [data])

  /** True when the balance read failed (for example the RPC is down), as opposed to still loading. */
  const unreadable = useCallback((chainId: number, symbol: TokenSymbol) => failures.has(`${chainId}:${symbol}`), [failures])

  const get = useCallback(
    (chainId: number, symbol: TokenSymbol): Amount | undefined => {
      const raw = map.get(`${chainId}:${symbol}`)
      return raw === undefined ? undefined : Amount.fromRaw(raw, TOKENS[symbol].decimals)
    },
    [map],
  )

  return { get, unreadable, isLoading, isFetching, refetch }
}
