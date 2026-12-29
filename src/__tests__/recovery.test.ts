import {describe,expect,it,vi,afterEach} from 'vitest'
import {encodeFunctionData,erc20Abi,parseAbi,type Address} from 'viem'
import {samePending,sanitize,type ActivityEntry} from '@/lib/activity'
import {approvalOnly,nextPending,matchesPayment,GATEWAY_WALLET,ARC_ADAPTER,DEPOSIT_ABI,SWAP_ABI} from '@/lib/paymentChecks'
import {approvalGuard,tokenManager} from '@/lib/approvalGuard'
import {assertFresh} from '@/lib/quote'
import {tokenAddress} from '@/lib/tokens'
const read=vi.hoisted(()=>vi.fn())
vi.mock('@/lib/rpc',()=>({publicClientFor:()=>({readContract:read})}))
const owner='0x1111111111111111111111111111111111111111',recipient='0x2222222222222222222222222222222222222222'
const hash='0x'+'a'.repeat(64), chainId=5042002
const token=tokenAddress('USDC',chainId)!, output=tokenAddress('EURC',chainId)!
const base:ActivityEntry={id:'1',amount:'1',token:'USDC',kind:'send',chainId,status:'pending',createdAt:1,updatedAt:1,counterparty:recipient,txHash:hash}
const swap:ActivityEntry={...base,kind:'swap',tokenOut:'EURC'}
const transfer=(to:Address,amount:bigint)=>encodeFunctionData({abi:erc20Abi,functionName:'transfer',args:[to,amount]})
const tx={from:owner,to:token,input:transfer(recipient,1000000n)}
afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers()})
describe('payment reconciliation',()=>{
 it('never settles a send from unrelated reverted calldata',()=>{
  expect(matchesPayment(tx,base,owner)).toBe(true)
  for(const patch of [{to:recipient},{from:recipient},{input:transfer(owner,1000000n)},{input:transfer(recipient,1n)},{input:'0x' as const}]){
   expect(matchesPayment({...tx,...patch},base,owner)).toBe(false)
  }
 })
 it('requires the correct Gateway wallet, asset and amount',()=>{
  const deposit:ActivityEntry={...base,kind:'gateway-deposit'}
  const input=encodeFunctionData({abi:DEPOSIT_ABI,functionName:'deposit',args:[token,1000000n]})
  expect(matchesPayment({...tx,to:GATEWAY_WALLET,input},deposit,owner)).toBe(true)
  expect(matchesPayment({...tx,input},deposit,owner)).toBe(false)
  expect(matchesPayment({...tx,to:GATEWAY_WALLET,input},{...deposit,amount:'2'},owner)).toBe(false)
 })
 it('requires the reviewed swap adapter, input and beneficiary',()=>{
  const input=encodeFunctionData({abi:SWAP_ABI,functionName:'execute',args:[
    {instructions:[],tokens:[{token:output,beneficiary:owner}],execId:1n,deadline:1n,metadata:'0x'},
    [{permitType:0,token,amount:1000000n,permitCalldata:'0x'}],'0x']})
  expect(matchesPayment({...tx,to:ARC_ADAPTER,input},swap,owner)).toBe(true)
  expect(matchesPayment({...tx,to:ARC_ADAPTER,input},{...swap,tokenOut:'cirBTC'},owner)).toBe(false)
  expect(matchesPayment({...tx,to:ARC_ADAPTER,input},{...swap,amount:'2'},owner)).toBe(false)
 })
 it('distinguishes swaps by output token',()=>{
  expect(samePending(swap,{...swap,tokenOut:'cirBTC'})).toBe(false)
  expect(samePending(swap,{...swap,amount:'01.00'})).toBe(true)
 })
 it('keeps manually entered references correctable after reload and migration',()=>{
  expect(sanitize([{...base,manualReference:true}])[0].manualReference).toBe(true)
  expect(sanitize([{...base,note:'Hash supplied by user; waiting for independent verification.'}])[0].manualReference).toBe(true)
  expect(sanitize([base])[0].manualReference).toBe(false)
 })
 it('distinguishes rejected burns from actual source transfers',()=>{
  const approval={name:'approve',state:'success',txHash:hash}
  expect(approvalOnly([approval,{name:'burn',state:'error'}],hash)).toBe(true)
  expect(approvalOnly([approval,{name:'burn',state:'pending',txHash:hash}])).toBe(false)
  expect(approvalOnly([approval,{name:'transfer',state:'success'}])).toBe(false)
  expect(approvalOnly([approval],'0x'+'b'.repeat(64))).toBe(false)
 })
 it('rotates over more than twenty pending transactions and skips missing hashes',()=>{
  const entries=Array.from({length:66},(_,i)=>({...base,id:String(i),txHash:i<21?undefined:hash}))
  const first=nextPending(entries), second=nextPending(entries,first[19].id),third=nextPending(entries,second[19].id)
  expect(first[0].id).toBe('21')
  expect(new Set([...first,...second,...third].map(e=>e.id)).size).toBe(45)
 })
})
describe('signing limits',()=>{
 const policy={chainId,owner,spenders:{[token]:[recipient]}}
 const guard=approvalGuard({[token]:100n},policy)
 const request=(spender:Address,method:'approve'|'increaseAllowance'='approve')=>({
   method:'eth_sendTransaction',activeChain:chainId,params:[{to:token,data:encodeFunctionData({
    abi:parseAbi(['function approve(address,uint256)','function increaseAllowance(address,uint256)']),functionName:method,args:[spender,90n]})}]})
 it('rejects other spenders and networks including batched approvals',async()=>{
  await expect(guard(request(owner))).rejects.toThrow('spender')
  await expect(guard({...request(recipient),activeChain:84532})).rejects.toThrow()
  await expect(guard({method:'wallet_sendCalls',activeChain:chainId,params:[{calls:request(owner).params}]})).rejects.toThrow('spender')
 })
 it('caps allowance increments including existing approval',async()=>{
  read.mockResolvedValueOnce(10n).mockResolvedValueOnce(11n)
  await expect(guard(request(recipient,'increaseAllowance'))).resolves.toBeUndefined()
  await expect(guard(request(recipient,'increaseAllowance'))).rejects.toThrow('Combined')
 })
 it('rejects a stale quote after a slow allowance check',async()=>{
  vi.useFakeTimers();vi.setSystemTime(1000)
  read.mockImplementationOnce(()=>{vi.setSystemTime(31000);return Promise.resolve(0n)})
  await expect(approvalGuard({[token]:100n},{...policy,createdAt:1000})(request(recipient,'increaseAllowance'))).rejects.toThrow('expired')
  expect(()=>assertFresh(1000)).toThrow('expired')
 })
 it('matches the token manager to the pinned token and domain',async()=>{
  vi.stubGlobal('fetch',()=>Promise.resolve(Response.json({data:[{tokenId:'a',deployments:[{tokenId:'a',tokenAddress:token,tokenManagerAddress:recipient,domainId:26}]}]})))
  await expect(tokenManager(26,token)).resolves.toBe(recipient)
  await expect(tokenManager(6,token)).rejects.toThrow()
  await expect(tokenManager(26,output)).rejects.toThrow()
 })
})
