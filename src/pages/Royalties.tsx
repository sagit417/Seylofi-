import { useState } from 'react'
import { motion } from 'framer-motion'
import {
  ArrowRight,
  Check,
  Plus,
  Trash2,
  Equal,
  Bookmark,
  Layers3,
  ChevronLeft,
  ExternalLink,
} from 'lucide-react'
import { erc20Abi, type Address } from 'viem'
import { useWriteContract } from 'wagmi'
import { toast } from 'sonner'
import { calculate, decodeSplit, equal, starter, type Member, type Split } from '@/lib/royalties'
import { useActivity, addActivity, getActivitySnapshot, updateActivity, newActivityId } from '@/lib/activity'
import { ARC_ID, railChain, txUrl } from '@/lib/chains'
import { TOKENS, tokenAddress } from '@/lib/tokens'
import { acquireWalletLock, releaseWalletLock, useWalletLock } from '@/lib/walletLock'
import { useEnsureChain } from '@/lib/wallet'
import { parseOnchainError } from '@/lib/errors'
import { publicClientFor } from '@/lib/rpc'
import { PrimaryButton } from '@/components/ui'
import { useBalances } from '@/hooks/useBalances'
import './royalties.css'

const colors = [
  '#b79bff',
  '#67e0bc',
  '#ffc389',
  '#86caff',
  '#ff96bd',
  '#d1e78e',
  '#e88eff',
  '#7bb0ee',
  '#f7ed9b',
  '#ff8a88',
]
function Ring({ weights, total }: { weights: number[]; total: number }) {
  const scale = Math.max(10000, total)
  return (
    <div className="rs-ring" role="img" aria-label={String(total / 100) + '% allocated'}>
      <svg viewBox="0 0 180 180" aria-hidden>
        <circle cx="90" cy="90" r="75" fill="none" stroke="#ffffff10" strokeWidth="14" />
        {weights.map((w, i) => {
          const size = (w / scale) * 100
          const start = (weights.slice(0, i).reduce((a, b) => a + b, 0) / scale) * 100
          const gap = Math.min(size * 0.1, 0.85)
          return (
            <motion.circle
              key={i}
              cx="90"
              cy="90"
              r="75"
              pathLength="100"
              fill="none"
              stroke={colors[i]}
              strokeWidth="14"
              transform="rotate(-90 90 90)"
              initial={{ strokeDasharray: '0 100', strokeDashoffset: 0 }}
              animate={{ strokeDasharray: String(size - gap) + ' 100', strokeDashoffset: -start - gap / 2 }}
              transition={{ duration: 0.42, ease: 'easeOut' }}
            />
          )
        })}
      </svg>
      <div>
        <strong>{total / 100}%</strong>
        <span>Allocated</span>
      </div>
    </div>
  )
}
export default function Royalties({ owner }: { owner?: Address }) {
  const key = owner && 'railfi:royalties:v1:' + owner.toLowerCase()
  function readPlan() {
    if (!key) return null
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  }
  const [saved, setSaved] = useState(readPlan)
  const [loadedKey, setLoadedKey] = useState(key)
  function decode(raw: string | null) {
    try {
      return raw ? decodeSplit(raw) : starter()
    } catch {
      return starter()
    }
  }
  const [plan, setPlan] = useState<Split>(() => decode(saved))
  // Existing recovery records take priority over an anonymous draft.
  if (key !== loadedKey) {
    const raw = readPlan()
    setLoadedKey(key)
    setSaved(raw)
    if (raw) setPlan(decode(raw))
  }
  const [busy, setBusy] = useState(false)
  const lock = useWalletLock()
  const entries = useActivity(owner)
  const balances = useBalances(owner)
  const balance = balances.get(ARC_ID, 'USDC')
  const ensureChain = useEnsureChain()
  const { writeContractAsync } = useWriteContract()
  const { weights, total, payouts, amounts, errors, wallets, problem } = calculate(plan, owner)
  const review = !!plan.attempts
  const started = plan.attempts?.some(Boolean)
  const records = plan.members.map((_, i) => entries.find((e) => e.id === plan.attempts?.[i]))
  const confirmed = records.filter((e) => e?.status === 'success').length
  function persist(next: Split) {
    if (!key) return false
    try {
      if (localStorage.getItem(key) !== saved) {
        toast.error('The split changed in another tab. Reload to see the latest version.')
        return false
      }
      const raw = JSON.stringify(next)
      localStorage.setItem(key, raw)
      setSaved(raw)
      setPlan(next)
      return true
    } catch {
      toast.error('Cannot save the split on this device.')
      return false
    }
  }
  function edit(i: number, patch: Partial<Member>) {
    setPlan({ ...plan, members: plan.members.map((m, j) => (i === j ? { ...m, ...patch } : m)) })
  }
  function reset() {
    if (
      started &&
      !window.confirm(
        'Start a new payout with the same recipients? Previous transfers stay in Activity. Check them before paying anyone again.',
      )
    )
      return
    persist({ ...plan, amount: started ? '' : plan.amount, attempts: undefined })
  }
  async function pay(i: number) {
    if (!owner || !key || problem || !plan.attempts || busy || !(await acquireWalletLock('Royalty payout'))) return
    setBusy(true)
    let attempted = false
    let id: string | undefined
    try {
      const previous = plan.attempts[i]
      if (previous) {
        const old = getActivitySnapshot(owner).find((e) => e.id === previous)
        if (!old || !['failed', 'cancelled'].includes(old.status)) return
      }
      const address = tokenAddress('USDC', ARC_ID)!
      const recipient = wallets[i] as Address
      const client = publicClientFor({ chain: railChain(ARC_ID)!.viem })
      const call = {
        address,
        abi: erc20Abi,
        functionName: 'transfer',
        args: [recipient, amounts[i]],
        account: owner,
      } as const
      if ((await client.simulateContract(call)).result !== true) throw Error('Transfer simulation failed')
      await ensureChain(ARC_ID, owner)
      const next = newActivityId()
      const attempts = [...plan.attempts]
      attempts[i] = next
      if (!persist({ ...plan, attempts })) return
      id = addActivity(owner, {
        id: next,
        kind: 'send',
        status: 'pending',
        chainId: ARC_ID,
        token: 'USDC',
        amount: payouts[i],
        counterparty: recipient,
        note: 'Royalty • ' + plan.title,
      })
      if (!id) {
        if (localStorage.getItem(key) === JSON.stringify({ ...plan, attempts })) {
          localStorage.setItem(key, JSON.stringify(plan))
          setSaved(JSON.stringify(plan))
          setPlan(plan)
        }
        return
      }
      attempted = true
      const hash = await writeContractAsync({ ...call, chainId: ARC_ID })
      updateActivity(owner, id, { txHash: hash, txUrl: txUrl(ARC_ID, hash) })
      toast.success('Submitted. Check Activity for confirmation.')
      void balances.refetch()
    } catch (e) {
      const error = parseOnchainError(e)
      if (id)
        updateActivity(owner, id, {
          status: !attempted || error.cancelled ? 'cancelled' : 'pending',
          error: error.message,
        })
      toast.error(error.message)
    } finally {
      setBusy(false)
      releaseWalletLock()
    }
  }
  const { members } = plan
  return (
    <section className="rs">
      <div className="rs-top">
        <h1 className="display">Royalty splits</h1>
        {!owner ? null : review ? (
          <button disabled={busy || lock.busy} onClick={reset}>
            <ChevronLeft />
            {started ? 'New payout' : 'Edit split'}
          </button>
        ) : (
          <button
            onClick={() => {
              if (persist(plan)) toast.success('Split saved on this device')
            }}
          >
            <Bookmark />
            Save split
          </button>
        )}
      </div>
      <div className="rs-grid">
        <div className="rs-side">
          <div className="rs-panel rs-hero">
            <svg className="rs-waves" viewBox="0 0 400 200" preserveAspectRatio="none" aria-hidden>
              {Array.from({ length: 28 }, (_, i) => (
                <path
                  key={i}
                  d={`M-20 ${70 + i * 5} C130 ${230 - i * 6} 230 ${-50 + i * 8} 430 ${90 - i * 3}`}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth=".65"
                />
              ))}
            </svg>
            <div className="rs-over">
              <span className="rs-dot" />
              Arc Testnet
            </div>
            <label htmlFor="pool">Payout pool</label>
            <div className="rs-money">
              <input
                id="pool"
                className="display"
                inputMode="decimal"
                readOnly={review}
                placeholder="0.00"
                value={plan.amount}
                maxLength={96}
                onChange={(e) => setPlan({ ...plan, amount: e.target.value })}
              />
              <span>
                <TOKENS.USDC.Icon variant="branded" size={19} />
                USDC
              </span>
            </div>
            <small>{owner ? 'Wallet balance · ' + (balance ? balance.toString() + ' USDC' : 'Unavailable') : 'Split USDC between 2 to 10 wallets.'}</small>
          </div>
          <div className="rs-panel rs-summary">
            <h2>Allocation</h2>
            <Ring weights={weights} total={total} />
            <div className="rs-legend">
              {members.map((m, i) => (
                <div key={i}>
                  <i style={{ background: colors[i] }} />
                  <span>{m.name || 'Recipient ' + (i + 1)}</span>
                  <b>{weights[i] / 100}%</b>
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="rs-panel rs-form">
          <div className="rs-title">
            <Layers3 />
            <input
              aria-label="Split name"
              value={plan.title}
              readOnly={review}
              maxLength={50}
              placeholder="Split name"
              onChange={(e) => setPlan({ ...plan, title: e.target.value })}
            />
          </div>
          <div className="rs-heading">
            <h2>
              {review ? 'Review payouts' : 'Recipients'}{' '}
              <small>
                {review ? confirmed + '/' : ''}
                {members.length}
              </small>
            </h2>
            {!review && (
              <button
                onClick={() => {
                  const parts = equal(members.length)
                  setPlan({ ...plan, members: members.map((m, i) => ({ ...m, share: parts[i] })) })
                }}
              >
                <Equal />
                Split equally
              </button>
            )}
          </div>
          {members.map((m, i) => {
            const record = records[i]
            const unknown = plan.attempts?.[i] && !record
            const retry = record && ['failed', 'cancelled'].includes(record.status)
            return (
              <motion.div
                className="rs-row"
                key={i}
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.24, delay: i * 0.025 }}
              >
                <div className="rs-line">
                  <span className="rs-avatar" style={{ color: colors[i], background: colors[i] + '19' }}>
                    {m.name.trim().slice(0, 1).toUpperCase() || i + 1}
                  </span>
                  <input
                    aria-label={'Name ' + (i + 1)}
                    placeholder={'Recipient ' + (i + 1)}
                    value={m.name}
                    readOnly={review}
                    maxLength={35}
                    onChange={(e) => edit(i, { name: e.target.value })}
                  />
                  <label className="rs-pct">
                    <input
                      aria-label={'Share ' + (i + 1)}
                      readOnly={review}
                      inputMode="decimal"
                      maxLength={6}
                      value={m.share}
                      onChange={(e) => edit(i, { share: e.target.value })}
                    />
                    %
                  </label>
                  {!review && (
                    <button
                      disabled={members.length <= 2}
                      aria-label={'Remove recipient ' + (i + 1)}
                      onClick={() => setPlan({ ...plan, members: members.filter((_, j) => i !== j) })}
                    >
                      <Trash2 />
                    </button>
                  )}
                </div>
                {review ? (
                  <div className="mono rs-address">{wallets[i]}</div>
                ) : (
                  <input
                    className="mono rs-wallet"
                    aria-label={'Wallet ' + (i + 1)}
                    value={m.wallet}
                    placeholder="0x… wallet address"
                    spellCheck={false}
                    onChange={(e) => edit(i, { wallet: e.target.value })}
                  />
                )}
                {m.wallet && errors[i] && <small role="alert">{errors[i]}</small>}
                <div className="rs-foot">
                  <span>{payouts[i] ?? '—'} USDC</span>
                  {review &&
                    (unknown ? (
                      <small>Check Activity</small>
                    ) : record && !retry ? (
                      <span>
                        {record.status === 'success' ? (
                          <>
                            <Check />
                            Confirmed
                          </>
                        ) : (
                          'Pending'
                        )}
                        {record.txUrl && (
                          <a
                            href={record.txUrl}
                            target="_blank"
                            rel="noreferrer"
                            aria-label="View transaction"
                          >
                            <ExternalLink />
                          </a>
                        )}
                      </span>
                    ) : (
                      <button
                        className="rs-pay"
                        disabled={busy || lock.busy || !!problem || !balance || balance.raw <= amounts[i]}
                        onClick={() => void pay(i)}
                      >
                        {retry ? 'Retry' : 'Pay'} <ArrowRight />
                      </button>
                    ))}
                </div>
              </motion.div>
            )
          })}
          {!review && members.length < 10 && (
            <button
              className="rs-add"
              onClick={() => setPlan({ ...plan, members: [...members, { wallet: '', share: '', name: '' }] })}
            >
              <Plus />
              Add recipient
            </button>
          )}
          <div className="rs-bottom">
            {review ? (
              <>
                <p className="rs-address mono">Total · {plan.amount} USDC</p>
                <p>
                  {confirmed === members.length
                    ? 'All recipients confirmed.'
                    : 'Approve each transfer separately. Check pending or missing records in Activity before starting another payout.'}
                </p>
                {!balance ? (
                  <small>Waiting for your Arc balance.</small>
                ) : (
                  amounts.some((n, i) => n >= balance.raw && !records[i]) && (
                    <small>Leave enough USDC for the transfer and network gas.</small>
                  )
                )}
              </>
            ) : (
              <>
                <PrimaryButton
                  disabled={!!problem || lock.busy}
                  onClick={() => {
                    if (persist({ ...plan, attempts: members.map(() => null) })) window.scrollTo({ top: 0 })
                  }}
                >
                  Review payouts <ArrowRight />
                </PrimaryButton>
                {owner && <p aria-live="polite">{problem || 'One wallet approval per recipient. Gas is extra.'}</p>}
              </>
            )}
            <p>Saved splits stay in this browser for this wallet.</p>
          </div>
        </div>
      </div>
    </section>
  )
}
