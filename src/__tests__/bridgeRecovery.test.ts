import {describe,it,expect,vi,beforeEach} from 'vitest'
import {encodeAbiParameters,encodeEventTopics,parseAbi,type Hash} from 'viem'
const mocks=vi.hoisted(()=>({receipt:vi.fn(),transaction:vi.fn()}))
const owner='0x1111111111111111111111111111111111111111',recipient='0x2222222222222222222222222222222222222222'
const messenger='0x3333333333333333333333333333333333333333',hash=('0x'+'a'.repeat(64)) as Hash
const token='0x3600000000000000000000000000000000000000'
vi.mock('@/lib/appkit',()=>({appKit:{getSupportedChains:()=>[
 {chain:'Arc_Testnet',cctp:{domain:26,contracts:{v2:{tokenMessenger:messenger}}}},
 {chain:'Base_Sepolia',cctp:{domain:6,contracts:{v2:{tokenMessenger:messenger}}}}
]}}))
vi.mock('@/lib/rpc',()=>({publicClientFor:()=>({getTransactionReceipt:mocks.receipt,getTransaction:mocks.transaction})}))
import {recoverUsdcBridge} from '@/lib/bridgeRecovery'
import type {ActivityEntry} from '@/lib/activity'
const abi=parseAbi(['event DepositForBurn(address indexed burnToken,uint256 amount,address indexed depositor,bytes32 mintRecipient,uint32 destinationDomain,bytes32 destinationTokenMessenger,bytes32 destinationCaller,uint256 maxFee,uint32 indexed minFinalityThreshold,bytes hookData)'])
const pad=(s:string)=>('0x'+s.slice(2).padStart(64,'0')) as `0x${string}`
const entry:ActivityEntry={id:'recovery',kind:'bridge',status:'pending',chainId:5042002,toChainId:84532,token:'USDC',amount:'1',counterparty:recipient,bridgeForwarded:false,createdAt:0,updatedAt:0}
function receipt(to:string=recipient,amount=1000000n,domain=6){
 const topics=encodeEventTopics({abi,eventName:'DepositForBurn',args:{burnToken:token,depositor:owner,minFinalityThreshold:2000}})
 const data=encodeAbiParameters([{type:'uint256'},{type:'bytes32'},{type:'uint32'},{type:'bytes32'},{type:'bytes32'},{type:'uint256'},{type:'bytes'}],[amount,pad(to),domain,pad(messenger),pad('0x'+'0'.repeat(40)),0n,'0x'])
 return {status:'success',logs:[{address:messenger,topics,data}]}
}
describe('recover original CCTP burn without broadcasting',()=>{
 beforeEach(()=>{mocks.transaction.mockResolvedValue({from:owner,to:messenger});mocks.receipt.mockResolvedValue(receipt())})
 it('builds checkpoint from matching source receipt and never creates a new burn',async()=>{
  const item=await recoverUsdcBridge(owner,entry,hash)
  expect(item.result.steps[item.result.steps.length-1]).toMatchObject({name:'burn',state:'success',txHash:hash})
  expect(item.result.destination.recipientAddress).toBe(recipient)
 })
 it('rejects wrong recipient, amount or destination domain',async()=>{
  for(const bad of [receipt(owner),receipt(recipient,2000000n),receipt(recipient,1000000n,0)]){
   mocks.receipt.mockResolvedValueOnce(bad)
   await expect(recoverUsdcBridge(owner,entry,hash)).rejects.toThrow()
  }
 })
 it('rejects another wallet or unrecognized source contract',async()=>{
  mocks.transaction.mockResolvedValueOnce({from:recipient,to:messenger})
  await expect(recoverUsdcBridge(owner,entry,hash)).rejects.toThrow()
 })
})
