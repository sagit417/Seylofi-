import { useEffect,useState } from 'react'
import { maxUint256 } from 'viem'
import { Amount } from '@/onchain-money'
export const QUOTE_TTL_MS = 30_000
export function quoteExpired(createdAt: number, now = Date.now()): boolean {
  return !Number.isFinite(createdAt) || now < createdAt || now - createdAt >= QUOTE_TTL_MS
}
export function feeFingerprint(fees: readonly {type: unknown; token: string; amount?: string}[]): string {
  return JSON.stringify(fees.map(f=>[String(f.type),f.token.toUpperCase(),f.amount ?? '']).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))))
}
export function positiveExactAmount(value: string, decimals: number): Amount | undefined {
  if (value.length > 96) return undefined
  try { const a = Amount.parse(value, decimals); return a.isPositive() && a.raw <= maxUint256 ? a : undefined } catch { return undefined }
}

export function useQuoteTime(createdAt:number|undefined){
 const [now,setNow]=useState(() => Date.now())
 useEffect(()=>{
   if(createdAt===undefined)return
   const timer=window.setInterval(()=>setNow(Date.now()),1000)
   return()=>window.clearInterval(timer)
 },[createdAt])
 return createdAt===undefined?now:Math.max(now,createdAt)
}

export function assertFresh(createdAt:number){
  if(quoteExpired(createdAt))throw new Error('Quote expired. Review again.')
}
