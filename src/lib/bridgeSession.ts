import { useSyncExternalStore } from 'react'
import type { BridgeResult } from '@circle-fin/app-kit'
import type { RailChainId } from './chains'
import { railChain } from './chains'
import { toast } from 'sonner'

export interface FailedBridge {
  activityId: string
  owner: string
  result: BridgeResult<string>
  fromId: RailChainId
  toId: RailChainId
  forwarded: boolean
  recipient?: string
}
const PREFIX='railfi:bridge:v2:'
const listeners = new Set<() => void>()
let failed: readonly FailedBridge[] = []
const address=(s:unknown):s is string => typeof s==='string' && /^0x[0-9a-f]{40}$/i.test(s)
export function isRecoveryRecord(item: unknown): item is FailedBridge {
  const x=item as Partial<FailedBridge>|null
  if(!x || !address(x.owner)|| !x.activityId || typeof x.activityId!=='string' || x.activityId.length>100 ||
      !railChain(x.fromId) || !railChain(x.toId) || x.fromId===x.toId || typeof x.forwarded!=='boolean' || !address(x.recipient)) return false
  const r=x.result
  return !!r && ['pending','error'].includes(r.state) && ['CCTPV2BridgingProvider','CCTPXBridgingProvider'].includes(r.provider) &&
    r.source?.address?.toLowerCase()===x.owner.toLowerCase() &&
    (r.destination?.recipientAddress ?? r.destination?.address)?.toLowerCase()===x.recipient.toLowerCase() &&
    r.source.chain?.chain===railChain(x.fromId)?.kit && r.destination.chain?.chain===railChain(x.toId)?.kit &&
    Array.isArray(r.steps) && r.steps.every(s=>!!s && typeof s.name==='string' && ['pending','success','error','noop'].includes(s.state))
}
function refresh(){
  const list:FailedBridge[]=[]
  try{
    for(let i=0;i<localStorage.length;i++){
      const k=localStorage.key(i)
      if(!k?.startsWith(PREFIX)) continue
      try{
        const x:unknown=JSON.parse(localStorage.getItem(k)??'null',(_k:string,v:unknown):unknown=>{
          if(v && typeof v==='object' && Object.keys(v).length===1 && '__railfiBigInt' in v && typeof v.__railfiBigInt==='string' && /^-?\d{1,80}$/.test(v.__railfiBigInt)) return BigInt(v.__railfiBigInt)
          return v
        })
        if(isRecoveryRecord(x)) list.push(x)
      }catch{ /* isolate corrupt checkpoint */ }
    }
  }catch{ /* unavailable storage */ }
  failed=list
  for(const l of listeners) l()
}
if(typeof window!=='undefined'){
  refresh()
  window.addEventListener('storage',e=>{if(e.key===null || e.key.startsWith(PREFIX)) refresh()})
}
export function rememberFailedBridge(item: FailedBridge): boolean {
  if(!isRecoveryRecord(item)) return false
  try {
    const raw=JSON.stringify(item, (k:string,v:unknown):unknown=>k==='error' ? undefined : typeof v==='bigint'?{__railfiBigInt:v.toString()}:v)
    localStorage.setItem(PREFIX+item.owner.toLowerCase()+':'+item.activityId,raw)
    refresh();return true
  }catch{toast.error('Could not save the bridge checkpoint. Keep the transaction hash and verify it on the explorer.');return false}
}
export function forgetFailedBridge(owner:string,activityId:string){
  try{localStorage.removeItem(PREFIX+owner.toLowerCase()+':'+activityId);refresh()}catch{toast.error('Could not clear the bridge checkpoint.')}
}
export function useFailedBridges():readonly FailedBridge[]{
  return useSyncExternalStore((l)=>{listeners.add(l);return()=>{listeners.delete(l)}},()=>failed,()=>[])
}
export function sourceCheckpoint(result: BridgeResult<string>){
  return result.steps.find(s=>(s.name==='burn'||s.name==='transfer')&&s.state==='success'&&typeof s.txHash==='string'&&/^0x[0-9a-f]{64}$/i.test(s.txHash))
}
