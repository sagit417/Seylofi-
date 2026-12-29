import { useMemo } from 'react'
import { isAddress, type Address } from 'viem'
import { normalize } from 'viem/ens'
import { useEnsAddress } from 'wagmi'
import { SEPOLIA_ID } from '@/lib/chains'

export type RecipientStatus = 'empty' | 'invalid' | 'resolving' | 'resolved' | 'not-found'

export interface ResolvedRecipient {
  status: RecipientStatus
  address?: Address
  /** ENS name when the input was a name. */
  ensName?: string
  hint?: string
}

/**
 * Resolves user input to an address. Accepts 0x addresses and ENS names.
 * ENS names resolve on Ethereum Sepolia only (testnet).
 */
export function useRecipient(input: string): ResolvedRecipient {
  const trimmed = input.trim()
  const isHex = isAddress(trimmed, { strict: false })
  const looksLikeName = !isHex && trimmed.includes('.') && !trimmed.startsWith('0x')

  const normalized = useMemo(() => {
    if (!looksLikeName) return undefined
    try {
      return normalize(trimmed)
    } catch {
      return undefined
    }
  }, [looksLikeName, trimmed])

  const ens = useEnsAddress({
    name: normalized,
    chainId: SEPOLIA_ID,
    query: { enabled: Boolean(normalized) },
  })

  if (!trimmed) return { status: 'empty' }
  if (isHex) {
    return isAddress(trimmed)
      ? { status: 'resolved', address: trimmed }
      : { status: 'invalid', hint: 'Address checksum is invalid. Check for typos.' }
  }
  if (looksLikeName) {
    if (!normalized) return { status: 'invalid', hint: 'This is not a valid ENS name.' }
    if (ens.isLoading) return { status: 'resolving', ensName: normalized }
    if (ens.isError) return { status: 'invalid', ensName: normalized, hint: 'Could not reach Sepolia ENS. Check your connection and try again.' }
    if (ens.data) return { status: 'resolved', address: ens.data, ensName: normalized }
    return { status: 'not-found', ensName: normalized, hint: 'No address found for this name on Sepolia ENS.' }
  }
  return { status: 'invalid', hint: 'Enter a 0x address or a Sepolia ENS name like alice.eth.' }
}
