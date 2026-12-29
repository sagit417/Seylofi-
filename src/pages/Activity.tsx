import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ConnectButton, useSession } from '@/components/Session'
import { ArrowRight, Trash2 } from 'lucide-react'
import { approvalOnly } from '@/lib/paymentChecks'
import { Amount } from '@/onchain-money'
import { KIND_LABEL, clearActivity, removeActivity, updateActivity, useActivity, type ActivityEntry, type ActivityKind, type ActivityStatus } from '@/lib/activity'
import { RAIL_CHAINS, railChain } from '@/lib/chains'
import { EASE_SMOOTH } from '@/lib/motion'
import { TOKENS, type TokenSymbol } from '@/lib/tokens'
import { useFailedBridges } from '@/lib/bridgeSession'
import { FilterSelect } from '@/components/Selectors'
import { Card, Empty, ExplorerLink, GhostButton, SectionTitle, StatusBadge } from '@/components/ui'
import { shortAddress } from '@/components/RecipientInput'
import type { TabId } from '@/components/Layout'

const STATUS_FILTERS: readonly { id: 'all' | ActivityStatus; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending' },
  { id: 'success', label: 'Confirmed' },
  { id: 'failed', label: 'Failed' },
  { id: 'cancelled', label: 'Cancelled' },
]

function when(ts: number): string {
  return new Date(ts).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function Stat({ label, value, tone }: { label: string; value: string | number; tone?: string }) {
  return (
    <div className="inner rounded-2xl p-3.5 transition-colors hover:bg-white/[0.04]">
      <div className="label">{label}</div>
      <div className="display mt-1 text-3xl font-bold tabular-nums" style={tone ? { color: tone } : undefined}>
        {value}
      </div>
    </div>
  )
}

function EntryRow({ entry, address, onTab }: { entry: ActivityEntry; address: string; onTab: (t: TabId) => void }) {
  const from = railChain(entry.chainId)
  const to = entry.toChainId !== undefined ? railChain(entry.toChainId) : undefined
  const failedBridges = useFailedBridges()
  const canResume = entry.kind === 'bridge' && failedBridges.some((f) => f.activityId === entry.id && f.owner===address.toLowerCase())

  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 8, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.16, ease: EASE_SMOOTH } }}
      transition={{ duration: 0.24, ease: EASE_SMOOTH }}
      className="inner rounded-2xl p-4 transition-colors hover:bg-white/[0.035]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--subtle)' }}>
            {KIND_LABEL[entry.kind]}
          </div>
          <div className="display mt-0.5 text-lg font-semibold tabular-nums">
            {entry.amount} {entry.token}
            {entry.tokenOut && (
              <>
                {' '}
                <ArrowRight className="mx-1 inline size-4 opacity-70" aria-hidden />
                {entry.amountOut ?? '…'} {entry.tokenOut}
              </>
            )}
          </div>
        </div>
        <StatusBadge status={entry.status} />
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" style={{ color: 'var(--subtle)' }}>
        <span className="inline-flex items-center gap-1.5">
          {from && <from.Icon size={14} className="chain-badge" variant="background" />}
          {from?.short ?? entry.chainId}
          {to && entry.toChainId !== entry.chainId && (
            <>
              <ArrowRight className="size-3" aria-hidden />
              <to.Icon size={14} className="chain-badge" variant="background" />
              {to.short}
            </>
          )}
        </span>
        {entry.counterparty && entry.counterparty.toLowerCase() !== address.toLowerCase() && (
          <span>
            to <span className="mono">{entry.counterpartyLabel ?? shortAddress(entry.counterparty)}</span>
          </span>
        )}
        <span>{when(entry.createdAt)}</span>
      </div>

      {entry.error && (
        <p className="mt-2 text-xs leading-relaxed text-pretty" style={{ color: 'var(--danger)' }}>
          {entry.error}
        </p>
      )}
      {entry.note && (
        <p className="mt-2 text-xs leading-relaxed text-pretty" style={{ color: 'var(--subtle)' }}>
          {entry.note}
        </p>
      )}

      {entry.steps && entry.steps.length > 0 && (
        <ol className="mt-3 space-y-1.5 border-l pl-3 text-xs" style={{ borderColor: 'var(--border)' }}>
          {entry.steps.map((s) => (
            <li key={s.name} className="flex items-center justify-between gap-3">
              <span style={{ color: 'var(--ink-2)' }}>{s.name}</span>
              <span className="flex items-center gap-3">
                {s.explorerUrl && <ExplorerLink href={s.explorerUrl} label="Tx" />}
                <span className="font-medium" style={{ color: s.state === 'error' ? 'var(--danger)' : s.state === 'success' ? 'var(--success)' : 'var(--warn)' }}>
                  {s.state === 'error' ? 'failed' : s.state === 'success' ? 'done' : s.state === 'noop' ? 'skipped' : 'pending'}
                </span>
              </span>
            </li>
          ))}
        </ol>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {entry.txUrl && <ExplorerLink href={entry.txUrl} />}
        {entry.transferId && <span className="mono break-all text-xs">Gateway transfer ID: {entry.transferId}</span>}
        {entry.status==='pending' && ((!entry.txHash && !entry.transferId && !entry.steps?.some(s=>s.txHash)) || (entry.kind==='bridge' && approvalOnly(entry.steps??[],entry.txHash))) && (
          <GhostButton onClick={()=>{
            if(window.confirm(entry.kind==='bridge'?'Confirm in your wallet and explorer that no bridge burn or transfer was submitted. An approval may remain active. Confirm no transfer?':'Only clear this pending record if you have personally verified in your wallet and explorer that no payment was submitted. Do you confirm no transaction or Gateway intent was sent?')) updateActivity(address,entry.id,{status:'cancelled',note:'User manually confirmed no submission; not an on-chain verification.'})
          }}>Confirm not submitted</GhostButton>)}
        {entry.status==='pending' && (!entry.transferId || entry.manualReference) && ['gateway-send','gateway-withdraw'].includes(entry.kind) && (
          <GhostButton onClick={()=>{
            const value=window.prompt('Enter the original Circle Gateway transfer ID to check its status. No new transfer will be initiated.')?.trim()
            if(value && /^[a-zA-Z0-9_-]{1,128}$/.test(value)) updateActivity(address,entry.id,{transferId:value,manualReference:true,note:'Transfer ID supplied by user; awaiting independent receipt verification.'})
          }}>{entry.transferId?'Correct Gateway transfer ID':'Add Gateway transfer ID'}</GhostButton>)}
        {entry.status==='pending' && (!entry.txHash || entry.manualReference) && ['send','swap','gateway-deposit'].includes(entry.kind) && (
          <GhostButton onClick={()=>{
            const value=window.prompt('Enter the original transaction hash to check its status. No new transaction will be sent.')?.trim()
            if(value && /^0x[0-9a-f]{64}$/i.test(value)) updateActivity(address,entry.id,{txHash:value,manualReference:true,note:'Hash supplied by user; waiting for independent verification.'})
          }}>{entry.txHash?'Correct original hash':'Add original hash'}</GhostButton>)}
        {entry.status==='pending' && <span className="text-xs" style={{color:'var(--warn)'}}>Verify status before retrying.</span>}
        {canResume && (
          <GhostButton onClick={() => onTab('bridge')}>
            Resume in Bridge
          </GhostButton>
        )}
        {entry.status !== 'pending' && (
          <button
            type="button"
            onClick={() => removeActivity(address, entry.id)}
            className="ml-auto inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs transition-colors hover:bg-white/[0.06] hover:text-white"
            style={{ color: 'var(--subtle)' }}
            aria-label="Remove this entry"
          >
            <Trash2 className="size-3.5" aria-hidden /> Remove
          </button>
        )}
      </div>
    </motion.li>
  )
}

export function ActivityPage({ onTab }: { onTab: (t: TabId) => void }) {
  const { address } = useSession()
  const entries = useActivity(address)
  const [status, setStatus] = useState<'all' | ActivityStatus>('all')
  const [kind, setKind] = useState<'all' | ActivityKind>('all')
  const [chain, setChain] = useState<string>('all')

  const counts = useMemo(
    () => ({
      total: entries.length,
      pending: entries.filter((e) => e.status === 'pending').length,
      success: entries.filter((e) => e.status === 'success').length,
      failed: entries.filter((e) => e.status === 'failed').length,
      cancelled: entries.filter((e) => e.status === 'cancelled').length,
    }),
    [entries],
  )

  const volume = useMemo(() => {
    const totals = new Map<TokenSymbol, Amount>()
    for (const e of entries) {
      if (e.status !== 'success' || (e.kind !== 'send' && e.kind !== 'gateway-send')) continue
      const symbol = e.token as TokenSymbol
      const meta = TOKENS[symbol]
      if (!meta) continue
      try {
        const a = Amount.parse(e.amount, meta.decimals)
        const prev = totals.get(symbol)
        totals.set(symbol, prev ? prev.add(a) : a)
      } catch {
        // Skip entries with unparsable amounts.
      }
    }
    return [...totals.entries()]
  }, [entries])

  const visible = entries.filter(
    (e) =>
      (status === 'all' || e.status === status) &&
      (kind === 'all' || e.kind === kind) &&
      (chain === 'all' || String(e.chainId) === chain || String(e.toChainId) === chain),
  )


  return (
    <div className="space-y-5">
      <Card>
        <SectionTitle title="Activity" subtitle="Review transfers and their status on this device." />
        <div className="stats grid grid-cols-2 gap-3 sm:grid-cols-5">
          <Stat label="Total" value={counts.total} />
          <Stat label="Pending" value={counts.pending} tone="var(--warn)" />
          <Stat label="Confirmed" value={counts.success} tone="var(--success)" />
          <Stat label="Failed" value={counts.failed} tone="var(--danger)" />
          <Stat label="Cancelled" value={counts.cancelled} tone="var(--subtle)" />
        </div>
        {volume.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {volume.map(([symbol, total]) => (
              <span key={symbol} className="inner inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold tabular-nums">
                {(() => {
                  const Icon = TOKENS[symbol].Icon
                  return <Icon size={14} variant="branded" />
                })()}
                {total.toString()} {symbol} sent
              </span>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <FilterSelect label="Status" value={status} onChange={setStatus} options={STATUS_FILTERS} />
          <FilterSelect
            label="Type"
            value={kind}
            onChange={setKind}
            options={[{ id: 'all', label: 'All' }, ...(Object.keys(KIND_LABEL) as ActivityKind[]).map((k) => ({ id: k, label: KIND_LABEL[k] }))]}
          />
          <FilterSelect
            label="Network"
            value={chain}
            onChange={setChain}
            options={[{ id: 'all', label: 'All' }, ...RAIL_CHAINS.map((c) => ({ id: String(c.id), label: c.short }))]}
          />
          {address && entries.length > 0 && (
            <button
              type="button"
              onClick={() => clearActivity(address)}
              className="ml-auto min-h-10 rounded-xl px-3 text-xs font-semibold transition-colors hover:bg-white/[0.06] hover:text-white"
              style={{ color: 'var(--subtle)' }}
            >
              Clear completed
            </button>
          )}
        </div>

        <AnimatePresence mode="wait" initial={false}>
          {!address ? (
            <div className="login-empty" key="login">
              <Empty title="Your transaction history" body="Connect your wallet to view payments, swaps, bridges and Gateway transfers saved in this browser." />
              <ConnectButton />
            </div>
          ) : visible.length === 0 ? (
            <motion.div
              key="empty"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18, ease: EASE_SMOOTH }}
            >
              <Empty
                title={entries.length === 0 ? 'No activity yet' : 'Nothing matches these filters'}
                body={entries.length === 0 ? 'Send, swap, bridge or use Gateway and your transactions will show up here with live status.' : undefined}
              />
            </motion.div>
          ) : (
            <ul key="list" className="space-y-3">
              <AnimatePresence initial={false}>
                {visible.map((e) => (
                  <EntryRow key={e.id} entry={e} address={address} onTab={onTab} />
                ))}
              </AnimatePresence>
            </ul>
          )}
        </AnimatePresence>
      </Card>
    </div>
  )
}
