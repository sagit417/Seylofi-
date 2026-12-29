import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {addActivity,getActivitySnapshot,updateActivity,clearActivity,type ActivityEntry} from '@/lib/activity'
const owner='0x1111111111111111111111111111111111111111'
const b={kind:'send' as const,status:'pending' as const,chainId:5042002,token:'USDC',amount:'1',counterparty:owner}
function mockStorage(){
 const values=new Map<string,string>()
 return {get length(){return values.size},key:(i:number)=>[...values.keys()][i]??null,getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>{values.set(k,v)},removeItem:(k:string)=>{values.delete(k)},clear:()=>values.clear()}
}
describe('durable per-entry journal',()=>{
 beforeEach(()=>vi.stubGlobal('localStorage',mockStorage()))
 afterEach(()=>vi.unstubAllGlobals())
 it('does not overwrite independent entries and can recover after module reinitialization',async()=>{
   const a=addActivity(owner,{...b,id:'a'});expect(a).toBe('a')
   const second=addActivity(owner,{...b,amount:'2',id:'b'});expect(second).toBe('b')
   expect(getActivitySnapshot(owner).map(e=>e.id).sort()).toEqual(['a','b'])
   vi.resetModules()
   const fresh=await import('@/lib/activity')
   expect(fresh.getActivitySnapshot(owner).map(e=>e.id).sort()).toEqual(['a','b'])
 })
 it('blocks repeating the same pending amount even with different decimal formatting',()=>{
   expect(addActivity(owner,{...b,id:'A'})).toBe('A')
   expect(addActivity(owner,{...b,amount:'01.000',id:'B'})).toBeUndefined()
   updateActivity(owner,'A',{status:'success'})
   expect(addActivity(owner,{...b,id:'C'})).toBe('C')
   clearActivity(owner)
   expect(getActivitySnapshot(owner).map(e=>e.id)).toEqual(['C'])
 })
 it('corrects a manual hash without creating another payment',()=>{
   const id=addActivity(owner,{...b,id:'fix'})!
   updateActivity(owner,id,{txHash:'0x'+'a'.repeat(64),manualReference:true})
   updateActivity(owner,id,{txHash:'0x'+'b'.repeat(64),manualReference:true})
   const rows=getActivitySnapshot(owner)
   expect(rows).toHaveLength(1)
   expect(rows[0]).toMatchObject({id,txHash:'0x'+'b'.repeat(64),status:'pending',manualReference:true})
   expect(addActivity(owner,b)).toBeUndefined()
 })
 it('migrates old records without overwriting another entry',()=>{
   const old:ActivityEntry={...b,id:'old',createdAt:1,updatedAt:1}
   localStorage.setItem('railfi:activity:v1:'+owner,JSON.stringify([old]))
   expect(getActivitySnapshot(owner)[0].id).toBe('old')
   expect(localStorage.getItem('railfi:activity:v1:'+owner)).toBeNull()
 })
 it('retains the broadcast hash if the SDK omits it on a later update',()=>{
   const txHash='0x'+'a'.repeat(64)
   const id=addActivity(owner,{...b,kind:'swap',tokenOut:'EURC',txHash})!
   updateActivity(owner,id,{txHash:undefined,txUrl:undefined})
   expect(getActivitySnapshot(owner)[0].txHash).toBe(txHash)
 })
 it('keeps a confirmed swap settled when a late poll times out',()=>{
   const id=addActivity(owner,{...b,kind:'swap',tokenOut:'EURC'})!
   updateActivity(owner,id,{status:'success',amountOut:'0.93'})
   updateActivity(owner,id,{status:'pending',error:'Timeout'})
   expect(getActivitySnapshot(owner)[0]).toMatchObject({status:'success',error:undefined})
 })
 it('fails closed when storage cannot write',()=>{
   vi.stubGlobal('localStorage',{...mockStorage(),setItem:()=>{throw new Error('Quota exceeded')}})
   expect(addActivity(owner,b)).toBeUndefined()
 })
})
