import { isAddress, type Address } from 'viem'
import { positiveExactAmount } from './quote'
import { burnRecipientReason } from './recipientGuard'
import { Amount } from '@/onchain-money'

export interface Member {
  name: string
  wallet: string
  share: string
}
export interface Plan {
  title: string
  amount: string
  members: Member[]
}
export interface Split extends Plan {
  attempts?: (string | null)[]
}
export const starter = (): Plan => ({
  title: 'Studio royalties',
  amount: '',
  members: ['Creator', 'Producer', 'Designer'].map((name, i) => ({
    name,
    wallet: '',
    share: ['50', '30', '20'][i],
  })),
})
export function basis(value: string) {
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(value)) return 0
  const [whole, part = ''] = value.split('.')
  return Number(whole) * 100 + Number(part.padEnd(2, '0'))
}
export function equal(n: number) {
  return Array.from({ length: n }, (_, i) => String((Math.floor(10000 / n) + (i < 10000 % n ? 1 : 0)) / 100))
}
export function allocate(raw: bigint, weights: number[]) {
  if (
    raw <= 0n ||
    weights.some((w) => !Number.isInteger(w) || w <= 0) ||
    weights.reduce((a, b) => a + b, 0) !== 10000
  )
    return []
  const scaled = weights.map((w) => raw * BigInt(w))
  const amounts = scaled.map((n) => n / 10000n)
  const left = Number(raw - amounts.reduce((a, b) => a + b, 0n))
  // Equal remainders go to the first listed recipient.
  scaled
    .map((v, i) => ({ i, r: Number(v % 10000n) }))
    .sort((a, b) => b.r - a.r)
    .slice(0, left)
    .forEach(({ i }) => {
      amounts[i] += 1n
    })
  return amounts
}
export function calculate(plan: Plan, owner?: Address) {
  const { members } = plan
  const weights = members.map((m) => basis(m.share))
  const total = weights.reduce((a, b) => a + b, 0)
  const pool = positiveExactAmount(plan.amount, 6)
  const amounts = pool ? allocate(pool.raw, weights) : []
  const wallets = members.map((m) => m.wallet.trim())
  const errors = wallets.map((w, i) => {
    if (!w) return 'Enter a wallet address.'
    if (!isAddress(w)) return 'Check the address and checksum.'
    if (w.toLowerCase() === owner?.toLowerCase()) return 'Use a different wallet from the sender.'
    if (wallets.some((a, j) => i !== j && a.toLowerCase() === w.toLowerCase())) return 'Duplicate wallet.'
    return burnRecipientReason(w)
  })
  const problem =
    members.length < 2 || members.length > 10
      ? 'Use 2 to 10 recipients.'
      : !plan.title.trim()
        ? 'Name your split.'
        : !pool
          ? 'Enter a positive USDC amount with up to six decimal places.'
          : weights.includes(0) || total !== 10000
            ? 'Use positive shares with up to two decimals totaling 100%.'
            : amounts.includes(0n)
              ? 'Increase the pool so everyone receives at least 0.000001 USDC.'
              : errors.find(Boolean)
  return {
    weights,
    total,
    amounts,
    payouts: amounts.map((n) => Amount.fromRaw(n, 6).toString()),
    wallets,
    errors,
    problem,
  }
}
export function decodeSplit(raw: string): Split {
  const p = JSON.parse(raw) as Split
  if (
    typeof p.title !== 'string' ||
    typeof p.amount !== 'string' ||
    !Array.isArray(p.members) ||
    p.members.length < 2 ||
    p.members.length > 10 ||
    p.members.some((m) => !m || [m.name, m.share, m.wallet].some((v) => typeof v !== 'string')) ||
    (p.attempts !== undefined &&
      (!Array.isArray(p.attempts) ||
        p.attempts.length !== p.members.length ||
        p.attempts.some((id) => id !== null && (typeof id !== 'string' || !id))))
  )
    throw Error('Invalid saved split')
  return p
}
