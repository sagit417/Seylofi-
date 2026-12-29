import { describe, expect, it } from 'vitest'
import { zeroAddress } from 'viem'
import { burnRecipientReason } from '@/lib/recipientGuard'
import { RAIL_CHAINS } from '@/lib/chains'
import { tokenAddress } from '@/lib/tokens'

describe('burnRecipientReason', () => {
  it('blocks the zero and dead addresses', () => {
    expect(burnRecipientReason(zeroAddress)).toBeTruthy()
    expect(burnRecipientReason('0x000000000000000000000000000000000000dEaD')).toBeTruthy()
  })
  it('blocks every known USDC contract', () => {
    for (const c of RAIL_CHAINS) {
      const usdc = tokenAddress('USDC', c.id)
      if (usdc) expect(burnRecipientReason(usdc)).toBeTruthy()
    }
  })
  it('allows ordinary wallets and empty input', () => {
    expect(burnRecipientReason('0x1111111111111111111111111111111111111111')).toBeUndefined()
    expect(burnRecipientReason(undefined)).toBeUndefined()
  })
})
