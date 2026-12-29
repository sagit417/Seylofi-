import { useSyncExternalStore } from 'react'
import { safeUrl } from './safe'
import { toast } from 'sonner'

export type ActivityKind =
  | 'send'
  | 'swap'
  | 'bridge'
  | 'gateway-deposit'
  | 'gateway-withdraw'
  | 'gateway-send'
  | 'gateway-initiate-remove'
  | 'gateway-remove'

export type ActivityStatus = 'pending' | 'success' | 'failed' | 'cancelled'

export interface ActivityStep {
  name: string
  state: string
  txHash?: string
  explorerUrl?: string
}

export interface ActivityEntry {
  id: string
  kind: ActivityKind
  status: ActivityStatus
  createdAt: number
  updatedAt: number
  /** Token symbol moved (or sold, for swaps). */
  token: string
  amount: string
  /** Token received (swaps). */
  tokenOut?: string
  amountOut?: string
  /** Source chain ID. */
  chainId: number
  /** Destination chain ID (bridge, swap, Gateway spend). */
  toChainId?: number
  counterparty?: string
  counterpartyLabel?: string
  txHash?: string
  manualReference?: boolean
  transferId?: string
  bridgeForwarded?: boolean
  bridgeSpeed?: "FAST" | "SLOW"
  txUrl?: string
  steps?: ActivityStep[]
  note?: string
  error?: string
}

export const KIND_LABEL: Record<ActivityKind, string> = {
  send: 'Send',
  swap: 'Swap',
  bridge: 'Bridge',
  'gateway-deposit': 'Gateway deposit',
  'gateway-withdraw': 'Gateway withdraw',
  'gateway-send': 'Gateway send',
  'gateway-initiate-remove': 'Emergency withdraw: start',
  'gateway-remove': 'Emergency withdraw: complete',
}

const LEGACY = 'railfi:activity:v1:'
const PREFIX = 'railfi:activity:v2:'
const EMPTY: readonly ActivityEntry[] = []
const cache = new Map<string, readonly ActivityEntry[]>()
const listeners = new Set<() => void>()
const key = (owner: string) => owner.toLowerCase()
const ownerPrefix = (owner: string) => PREFIX + key(owner) + ':'
const entryKey = (owner: string, id: string) => ownerPrefix(owner) + id
const STATUSES: readonly string[] = ['pending', 'success', 'failed', 'cancelled']
const text = (v: unknown, size=1000) => typeof v === 'string' && v.length <= size ? v : undefined
const hash = (v: unknown) => typeof v === 'string' && /^0x[0-9a-f]{64}$/i.test(v) ? v : undefined

export function sanitize(raw: unknown): ActivityEntry[] {
  if (!Array.isArray(raw)) return []
  const out: ActivityEntry[] = []
  for (const item of raw) {
    const e = item as Partial<ActivityEntry> | null
    if (!e || typeof e !== 'object') continue
    if (!text(e.id,100) || !text(e.token,20) || !text(e.amount,96)) continue
    if (!Number.isSafeInteger(e.chainId) || !Number.isFinite(e.createdAt)) continue
    if (!e.kind || !Object.prototype.hasOwnProperty.call(KIND_LABEL,e.kind) || !STATUSES.includes(e.status as string)) continue
    const steps: ActivityStep[] | undefined = Array.isArray(e.steps) ? e.steps.flatMap((s) => {
      if (!s || typeof s !== 'object' || !text(s.name,100) || !['pending','success','error','noop'].includes(s.state)) return []
      return [{name:s.name,state:s.state,txHash:hash(s.txHash),explorerUrl:safeUrl(s.explorerUrl)}]
    }) : undefined
    out.push({
      id:e.id!, kind:e.kind, status:e.status!, token:e.token!, amount:e.amount!,
      chainId:e.chainId!, createdAt:e.createdAt!, updatedAt:Number.isFinite(e.updatedAt) ? e.updatedAt! : e.createdAt!,
      tokenOut:text(e.tokenOut,20), amountOut:text(e.amountOut,96),
      toChainId:Number.isSafeInteger(e.toChainId) ? e.toChainId : undefined,
      counterparty:text(e.counterparty,128), counterpartyLabel:text(e.counterpartyLabel,256),
      bridgeForwarded:typeof e.bridgeForwarded==="boolean"?e.bridgeForwarded:undefined, bridgeSpeed:e.bridgeSpeed==="FAST"||e.bridgeSpeed==="SLOW"?e.bridgeSpeed:undefined,
      manualReference:e.manualReference===true||/^(Hash|Transfer ID) supplied by user/.test(text(e.note)??''),
      txHash:hash(e.txHash), transferId:typeof e.transferId==="string" && /^[a-zA-Z0-9_-]{1,128}$/.test(e.transferId) ? e.transferId : undefined, txUrl:safeUrl(e.txUrl), steps, note:text(e.note), error:text(e.error),
    })
  }
  return out
}

const INTERRUPTED = 'Completion is unverified. Check transaction status or resume from its saved checkpoint; do not repeat the payment.'

/** Preserve ambiguous operations; a closed browser is not evidence of a failed transfer. */
export function settleInterrupted(entries: ActivityEntry[]): { entries: ActivityEntry[]; changed: boolean } {
  const next = entries.map(e => e.status === 'pending' && !e.note && !(e.kind === 'send' && e.txHash)
    ? { ...e, note: INTERRUPTED } : e)
  return { entries: next, changed: next.some((e,i)=>e!==entries[i]) }
}

function migrate(owner: string) {
  const oldKey=LEGACY+key(owner)
  const raw=localStorage.getItem(oldKey)
  if (!raw) return
  let old: ActivityEntry[]
  try { old=sanitize(JSON.parse(raw)) } catch { return }
  for (const e of old) {
    const k=entryKey(owner,e.id)
    if (!localStorage.getItem(k)) localStorage.setItem(k,JSON.stringify(e))
  }
  localStorage.removeItem(oldKey)
}

function readStorage(owner: string): ActivityEntry[] {
  migrate(owner)
  const prefix=ownerPrefix(owner)
  const values: ActivityEntry[]=[]
  for(let i=0;i<localStorage.length;i++){
    const k=localStorage.key(i)
    if (!k?.startsWith(prefix)) continue
    try {values.push(...sanitize([JSON.parse(localStorage.getItem(k) ?? 'null')]))} catch { /* one malformed record cannot erase others */ }
  }
  return values.sort((a,b)=>b.createdAt-a.createdAt)
}

function load(owner: string): readonly ActivityEntry[] {
  const k=key(owner)
  const current=cache.get(k)
  if(current) return current
  let entries: ActivityEntry[]=[]
  try { entries=settleInterrupted(readStorage(owner)).entries } catch { /* unavailable storage: writes fail closed */ }
  cache.set(k,entries)
  return entries
}

function emit(owner: string) {
  cache.delete(key(owner))
  for(const l of listeners) l()
}

if(typeof window !== 'undefined') window.addEventListener('storage',e=>{
  if(e.key===null || e.key.startsWith(PREFIX) || e.key.startsWith(LEGACY)){
    cache.clear()
    for(const l of listeners) l()
  }
})

export function newActivityId(): string { return crypto.randomUUID() }

function write(owner: string, e: ActivityEntry): boolean {
  try {
    localStorage.setItem(entryKey(owner,e.id),JSON.stringify(e))
    emit(owner)
    return true
  } catch {
    toast.error('Could not save the transaction journal. Do not repeat an unverified payment.')
    return false
  }
}

/** Refuse a repeat of an unresolved identical operation, including after reload. */
function canonicalAmount(value:string){
  if(!/^\d+(?:\.\d*)?$/.test(value)&&!/^\.\d+$/.test(value))return value
  const [whole='',fraction='']=value.split('.')
  const integer=whole.replace(/^0+(?=\d)/,'')||'0'
  const decimal=fraction.replace(/0+$/,'')
  return decimal?integer+'.'+decimal:integer
}
export function samePending(a: ActivityEntry, b: Pick<ActivityEntry,'kind'|'token'|'amount'|'chainId'|'toChainId'|'counterparty'|'tokenOut'>): boolean {
  return a.status==='pending' && a.kind===b.kind && a.chainId===b.chainId && a.toChainId===b.toChainId &&
    a.token===b.token && (a.kind!=='swap'||a.tokenOut===b.tokenOut) && canonicalAmount(a.amount)===canonicalAmount(b.amount) && (a.counterparty??'').toLowerCase()===(b.counterparty??'').toLowerCase()
}

export function addActivity(owner: string, entry: Omit<ActivityEntry,'id'|'createdAt'|'updatedAt'> & {id?:string}): string | undefined {
  try {
    if(readStorage(owner).some(e=>samePending(e,entry))){
      toast.error('A matching payment is awaiting verification. Check Activity before repeating it.')
      return undefined
    }
    const id=entry.id ?? newActivityId()
    const now=Date.now()
    return write(owner,{...entry,id,createdAt:now,updatedAt:now}) ? id : undefined
  } catch {
    toast.error('Durable transaction storage is unavailable. No payment was submitted.')
    return undefined
  }
}

export function updateActivity(owner: string, id:string, patch: Partial<Omit<ActivityEntry,'id'|'createdAt'>>) {
  try{
    const current=readStorage(owner).find(e=>e.id===id)
    // A late SDK timeout must not undo a receipt already confirmed by the watcher.
    if (!current || current.status === 'success') return
    const next = {...current,...patch,id,createdAt:current.createdAt,updatedAt:Date.now()}
    // Some SDK status responses omit identifiers captured during broadcast.
    if (!hash(patch.txHash) && current.txHash) {
      next.txHash = current.txHash
      next.txUrl = current.txUrl
    } else if (patch.txHash && patch.txHash !== current.txHash) {
      next.txUrl = patch.txUrl
    }
    next.transferId = patch.transferId ?? current.transferId
    write(owner,next)
  }catch{toast.error('Could not update transaction status. Verify it before retrying.')}
}

export function removeActivity(owner:string,id:string){
  try{
    const entry=readStorage(owner).find(e=>e.id===id)
    if(entry && entry.status!=='pending'){ localStorage.removeItem(entryKey(owner,id)); emit(owner) }
  } catch { toast.error('Could not remove activity.') }
}
export function clearActivity(owner: string){
  try{
    for(const e of readStorage(owner)) if(e.status!=='pending') localStorage.removeItem(entryKey(owner,e.id))
    emit(owner)
  } catch { toast.error('Could not clear activity.') }
}

function subscribe(listener:()=>void){ listeners.add(listener); return ()=>{listeners.delete(listener)} }
export function getActivitySnapshot(owner:string){return readStorage(owner)}
export function useActivity(owner:string|undefined):readonly ActivityEntry[]{
  return useSyncExternalStore(subscribe,()=>owner ? load(owner) : EMPTY,()=>EMPTY)
}
