import { isAddressEqual, zeroAddress, type Address } from 'viem'
import { RAIL_CHAINS } from './chains'
import { TOKENS, tokenAddress, type TokenSymbol } from './tokens'

const DEAD_ADDRESS: Address = '0x000000000000000000000000000000000000dEaD'

const TOKEN_CONTRACTS: Address[] = RAIL_CHAINS.flatMap((c) =>
  (Object.keys(TOKENS) as TokenSymbol[]).flatMap((s) => {
    const a = tokenAddress(s, c.id)
    return a ? [a] : []
  }),
)

/** Explains why funds sent to this address would be lost, or returns undefined when the recipient is acceptable. */
export function burnRecipientReason(address: Address | undefined): string | undefined {
  if (!address) return undefined
  if (isAddressEqual(address, zeroAddress) || isAddressEqual(address, DEAD_ADDRESS)) {
    return 'This is a burn address. Funds sent there are lost, so this action is disabled.'
  }
  if (TOKEN_CONTRACTS.some((t) => isAddressEqual(address, t))) {
    return 'This is a token contract, not a wallet. Funds sent there are lost, so this action is disabled.'
  }
  return undefined
}
