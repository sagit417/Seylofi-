import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useSession } from '@/components/Session'
import { RefreshCw } from 'lucide-react'
import { clsx } from 'clsx'
import { chainLabel, railChain } from '@/lib/chains'
import { EASE_SMOOTH } from '@/lib/motion'
import { useGatewayBalance } from '@/hooks/useGatewayBalance'
import { Card, Empty, GhostButton, Notice, SectionTitle, SegmentedControl, Skeleton } from '@/components/ui'
import { DepositForm } from './gateway/DepositForm'
import { SpendForm } from './gateway/SpendForm'

type GatewayTab = 'deposit' | 'withdraw' | 'send'

const TABS = [
  { value: 'deposit' as const, label: 'Deposit' },
  { value: 'withdraw' as const, label: 'Withdraw' },
  { value: 'send' as const, label: 'Send' },
] as const

function fmt(value: string): string {
  const n = Number(value)
  return Number.isFinite(n) ? n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6 }) : value
}

export function GatewayPage() {
  const { address } = useSession()
  const [tab, setTab] = useState<GatewayTab>('deposit')
  const balance = useGatewayBalance(address)
  const data = balance.data
  const rows = (data?.chains ?? []).filter((c) => Number(c.confirmed) > 0 || Number(c.pending) > 0)

  return (
    <div className="gateway-grid">
      <Card>
        <div className="mb-3 flex items-center justify-between gap-2">
          <span className="label">Gateway unified balance</span>
          <GhostButton onClick={() => void balance.refetch()} disabled={!address || balance.isFetching}>
            <RefreshCw className={clsx('size-3.5', balance.isFetching && 'animate-spin')} aria-hidden /> Refresh
          </GhostButton>
        </div>

        <div className="flex items-baseline gap-2.5">
          {balance.isLoading ? (
            <Skeleton className="h-12 w-44 rounded-2xl" />
          ) : (
            <motion.span
              key={data?.total ?? '0'}
              initial={{ opacity: 0.4, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: EASE_SMOOTH }}
              className="display text-5xl font-bold tabular-nums tracking-tight"
            >
              {data ? fmt(data.total) : '—'}
            </motion.span>
          )}
          <span className="text-lg font-medium" style={{ color: 'var(--subtle)' }}>
            USDC
          </span>
        </div>

        <p className="mt-2 max-w-prose text-xs leading-relaxed text-pretty" style={{ color: 'var(--subtle)' }}>
          Your confirmed USDC deposits across all five testnets.
          {data && Number(data.totalPending) > 0 ? ` ${fmt(data.totalPending)} USDC pending confirmation.` : ''}
        </p>

        <AnimatePresence initial={false}>
          {balance.isError && (
            <div className="mt-3">
              <Notice tone="danger">Could not load your Gateway balance. Try refreshing.</Notice>
            </div>
          )}
        </AnimatePresence>

        <div className="mt-5 space-y-2">
          {balance.isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-11 w-full rounded-xl" />
              <Skeleton className="h-11 w-full rounded-xl" />
            </div>
          ) : !address ? (
            <Empty title="Your unified balance" body="Connect a wallet to see your Gateway deposits across networks." />
          ) : balance.isError ? null : rows.length === 0 ? (
            <Empty title="No Gateway deposits yet" body="Deposit USDC from any network to start your unified balance." />
          ) : (
            <AnimatePresence initial={false}>
              {rows.map((r) => {
                const chain = railChain(r.chainId)
                return (
                  <motion.div
                    key={r.kit}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.22, ease: EASE_SMOOTH }}
                    className="inner flex items-center justify-between rounded-xl px-3.5 py-3 transition-colors hover:bg-white/[0.04]"
                  >
                    <span className="flex items-center gap-2 text-sm font-semibold">
                      {chain && <chain.Icon size={18} className="chain-badge" variant="background" />}
                      {chainLabel(r.chainId)}
                    </span>
                    <span className="text-sm font-medium tabular-nums" style={{ color: 'var(--ink-2)' }}>
                      {fmt(r.confirmed)} USDC
                      {Number(r.pending) > 0 && <span style={{ color: 'var(--warn)' }}> (+{fmt(r.pending)} pending)</span>}
                    </span>
                  </motion.div>
                )
              })}
            </AnimatePresence>
          )}
        </div>
      </Card>

      <Card>
        <SectionTitle title="Manage Gateway" subtitle="Deposit, withdraw, or send USDC across networks." />
        <div className="mb-5">
          <SegmentedControl
            layoutId="gatewaySubTab"
            role="tablist"
            ariaLabel="Gateway actions"
            value={tab}
            onChange={setTab}
            options={TABS}
          />
        </div>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18, ease: EASE_SMOOTH }}
          >
            {tab === 'deposit' && <DepositForm onDone={() => void balance.refetch()} />}
            {tab === 'withdraw' && <SpendForm mode="withdraw" gateway={data} onDone={() => void balance.refetch()} />}
            {tab === 'send' && <SpendForm mode="send" gateway={data} onDone={() => void balance.refetch()} />}
          </motion.div>
        </AnimatePresence>

        <div className="mt-5">
          <Notice tone="info">Gateway holds USDC only. To move EURC or cirBTC, use Send for a payment or Bridge to change networks.</Notice>
        </div>
      </Card>
    </div>
  )
}
