import { lazy, Suspense, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { useSession } from '@/components/Session'
import { Layout, type TabId } from '@/components/Layout'
import { PageSkeleton } from '@/components/ui'
import { useActivity } from '@/lib/activity'
import { readPrefill } from '@/lib/paymentLink'
import { PAGE_VARIANTS } from '@/lib/motion'
import { useActivityWatcher } from '@/hooks/useActivityWatcher'

const Royalties = lazy(() => import('@/pages/Royalties'))
const SendPage = lazy(() => import('@/pages/Send').then((x) => ({ default: x.SendPage })))
const ReceivePage = lazy(() => import('@/pages/Receive').then((x) => ({ default: x.ReceivePage })))
const SwapPage = lazy(() => import('@/pages/Swap').then((x) => ({ default: x.SwapPage })))
const BridgePage = lazy(() => import('@/pages/Bridge').then((x) => ({ default: x.BridgePage })))
const GatewayPage = lazy(() => import('@/pages/Gateway').then((x) => ({ default: x.GatewayPage })))
const ActivityPage = lazy(() => import('@/pages/Activity').then((x) => ({ default: x.ActivityPage })))

export default function App() {
  const { address } = useSession()
  // Keep an unsigned draft through login, but clear it on logout or a wallet change.
  const [session, setSession] = useState({ address, revision: 0 })
  if (session.address !== address) {
    setSession({ address, revision: session.revision + (session.address ? 1 : 0) })
  }
  const [prefill,setPrefill] = useState(()=>readPrefill(window.location.search))
  function consumePrefill(){
    setPrefill(undefined)
    const url=new URL(window.location.href)
    for(const k of ['to','token','chain','amount']) url.searchParams.delete(k)
    window.history.replaceState(null,'',url.toString())
  }
  const [tab, setTab] = useState<TabId>('send')
  const entries = useActivity(address)
  useActivityWatcher(address, entries)

  const pendingCount = useMemo(() => entries.filter((e) => e.status === 'pending').length, [entries])

  return (
    <Layout tab={tab} onTab={setTab} pendingCount={pendingCount}>
      {/* A new section enters immediately, even if a nested form is still animating. */}
      <motion.div key={tab + '-' + session.revision} variants={PAGE_VARIANTS} initial="initial" animate="animate">
        <Suspense fallback={<PageSkeleton />}>
          {tab === 'send' && <SendPage prefill={prefill} onConsumePrefill={consumePrefill} />}
          {tab === 'royalties' && <Royalties owner={address} />}
          {tab === 'receive' && <ReceivePage />}
          {tab === 'swap' && <SwapPage />}
          {tab === 'bridge' && <BridgePage />}
          {tab === 'gateway' && <GatewayPage />}
          {tab === 'activity' && <ActivityPage onTab={setTab} />}
        </Suspense>
      </motion.div>
    </Layout>
  )
}
