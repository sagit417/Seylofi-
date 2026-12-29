import { describe, expect, it } from 'vitest'
import { linkedWallet, sessionAddress } from '@/lib/session'

const address = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
const wallet = { address }
const other = { address: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' } as const
const account = { type: 'wallet', chainType: 'ethereum', address: address.toUpperCase() }

describe('Privy wallet binding', () => {
  it('finds only a connected wallet linked to this user, case insensitively', () => {
    expect(linkedWallet([other, wallet], [account])).toBe(wallet)
    expect(linkedWallet([other], [account])).toBeUndefined()
    expect(linkedWallet([wallet])).toBeUndefined()
    expect(linkedWallet([wallet], [{ ...account, chainType: 'solana' }])).toBeUndefined()
    expect(linkedWallet([wallet], [{ ...account, type: 'email' }])).toBeUndefined()
  })

  it('withholds a signer until the session and wagmi account agree', () => {
    expect(sessionAddress(false, wallet, address)).toBeUndefined()
    expect(sessionAddress(true, undefined, address)).toBeUndefined()
    expect(sessionAddress(true, wallet, undefined)).toBeUndefined()
    expect(sessionAddress(true, wallet, other.address)).toBeUndefined()
    expect(sessionAddress(true, wallet, address)).toBe(address)
  })
})
