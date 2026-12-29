import { describe,expect,it } from 'vitest'
import { sanitize,settleInterrupted,samePending,type ActivityEntry } from '@/lib/activity'
const base:ActivityEntry={id:'a',kind:'bridge',status:'pending',token:'USDC',amount:'1',chainId:5042002,createdAt:1,updatedAt:1}
describe('activity storage integrity',()=>{
 it('rejects malformed and inherited activity kinds',()=>expect(sanitize([null,5,{...base,kind:'constructor'},{...base,kind:'nope'}])).toEqual([]))
 it('isolates malformed steps and drops untrusted fields and URLs',()=>{
  const [entry]=sanitize([{...base,steps:[null,{name:'burn',state:'success'}],counterparty:{bad:true},txUrl:'https://evil.invalid'}])
  expect(entry.steps).toEqual([{name:'burn',state:'success',txHash:undefined,explorerUrl:undefined}])
  expect(entry.counterparty).toBeUndefined();expect(entry.txUrl).toBeUndefined()
 })
 it('does not mark interrupted or burned bridges as failed',()=>{
  const {entries,changed}=settleInterrupted([{...base,steps:[{name:'burn',state:'success',txHash:'0x'+'a'.repeat(64)}]}])
  expect(changed).toBe(true);expect(entries[0].status).toBe('pending');expect(entries[0].note).toContain('unverified')
 })
 it('does not mark hashless send as failed',()=>expect(settleInterrupted([{...base,kind:'send'}]).entries[0].status).toBe('pending'))
 it('leaves known sends pending for receipt watcher',()=>expect(settleInterrupted([{...base,kind:'send',txHash:'0x'+'a'.repeat(64)}]).changed).toBe(false))
 it('blocks repeating an identical pending operation',()=>expect(samePending(base,{...base})).toBe(true))
 it('does not block verified terminal operation',()=>expect(samePending({...base,status:'success'},base)).toBe(false))
})
