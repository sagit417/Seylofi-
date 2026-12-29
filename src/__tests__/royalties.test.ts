import { expect, it } from 'vitest'
import { allocate, basis, calculate, decodeSplit, equal, starter } from '@/lib/royalties'
const owner = '0x1111111111111111111111111111111111111111'
it('preserves every micro-unit even above JS safe integers', () => {
  for (let n = 2; n <= 10; n++)
    for (const pool of [1n, 1000000n, 2n ** 180n + 11n]) {
      const amounts = allocate(pool, equal(n).map(basis))
      expect(amounts).toHaveLength(n)
      expect(amounts.reduce((a, b) => a + b)).toBe(pool)
    }
})
it('assigns rounding by largest remainder then list order', () => {
  expect(allocate(7n, [5000, 3000, 2000])).toEqual([4n, 2n, 1n])
  expect(allocate(5n, [5000, 5000])).toEqual([3n, 2n])
})
it('requires exact shares', () => {
  for (const bad of ['1e2', '-1', '50.001', '']) expect(basis(bad)).toBe(0)
  expect(allocate(5n, [5000, 4999])).toEqual([])
  expect(allocate(5n, [5000, 5001])).toEqual([])
})
it('validates wallets, dust and payouts', () => {
  const p = starter()
  p.members.forEach((m, i) => {
    m.wallet = '0x' + String(i + 2).repeat(40)
  })
  p.amount = '100'
  expect(calculate(p, owner)).toMatchObject({ problem: undefined, payouts: ['50', '30', '20'] })
  p.amount = '0.000001'
  expect(calculate(p, owner).problem).toMatch(/Increase/)
  p.amount = '1'
  for (const w of [owner, 'abc', '0x' + '0'.repeat(40), p.members[1].wallet]) {
    p.members[0].wallet = w
    expect(calculate(p, owner).problem).toBeTruthy()
  }
})
it('rejects incomplete payout state', () => {
  expect(() => decodeSplit(JSON.stringify({ ...starter(), attempts: [] }))).toThrow()
})
