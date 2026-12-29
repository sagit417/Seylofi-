import {describe,it,expect,vi} from 'vitest'
import {assertFresh} from '@/lib/quote'
import {withAddChainFallback} from '@/lib/wallet'
import {arcTestnet,baseSepolia} from 'viem/chains'
import {numberToHex,type EIP1193Provider,type RpcTransactionRequest} from 'viem'
const owner='0x1111111111111111111111111111111111111111', other='0x2222222222222222222222222222222222222222'
const hash='0x'+'a'.repeat(64)
describe('provider signing guard',()=>{
 function mock(account=owner,chain=arcTestnet.id){
  const request=vi.fn(({method}:{method:string})=>Promise.resolve(method==='eth_accounts'?[account]:method==='eth_chainId'?numberToHex(chain):hash))
  return {request,provider:{request} as unknown as EIP1193Provider}
 }
 const tx:{method:'eth_sendTransaction';params:[RpcTransactionRequest]}={method:'eth_sendTransaction',params:[{from:owner,to:other,value:'0x0'}]}
 it('blocks a changed account without forwarding the signature',async()=>{
  const {provider,request}=mock(other)
  await expect(withAddChainFallback(provider,[arcTestnet],owner).request(tx)).rejects.toThrow('Wallet account changed')
  expect(request.mock.calls.some(([arg])=>arg.method==='eth_sendTransaction')).toBe(false)
 })
 it('blocks source signing in destination recovery mode',async()=>{
  const {provider,request}=mock()
  await expect(withAddChainFallback(provider,[arcTestnet,baseSepolia],owner,baseSepolia.id).request(tx)).rejects.toThrow('destination-chain')
  expect(request.mock.calls.some(([arg])=>arg.method==='eth_sendTransaction')).toBe(false)
 })
 it('checks the quote again after slow asynchronous wallet validation',async()=>{
  const {provider,request}=mock()
  vi.useFakeTimers()
  try{
   vi.setSystemTime(1000)
   const guarded=withAddChainFallback(provider,[arcTestnet],owner,undefined,
     ()=>{vi.setSystemTime(31000)},[arcTestnet.id],undefined,()=>assertFresh(1000))
   await expect(guarded.request(tx)).rejects.toThrow('expired')
   expect(request.mock.calls.some(([arg])=>arg.method==='eth_sendTransaction')).toBe(false)
  }finally{vi.useRealTimers()}
 })
 it('journals the hash immediately after an allowed broadcast',async()=>{
  const {provider}=mock();const capture=vi.fn()
  const result=await withAddChainFallback(provider,[arcTestnet],owner,undefined,undefined,[arcTestnet.id],capture).request(tx)
  expect(result).toBe(hash);expect(capture).toHaveBeenCalledWith(expect.objectContaining({hash,chainId:arcTestnet.id}))
 })
})
