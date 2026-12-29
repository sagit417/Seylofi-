import {describe,it,expect} from 'vitest'
import {sanitizeAmount} from '@/components/AmountInput'
import {positiveExactAmount,quoteExpired,feeFingerprint} from '@/lib/quote'
import {approvalGuard} from '@/lib/approvalGuard'
import {gatewaySigningGuard} from '@/lib/gatewayGuard'
import {readPrefill} from '@/lib/paymentLink'
import {tokenAddress} from '@/lib/tokens'
const owner='0x1111111111111111111111111111111111111111',recipient='0x2222222222222222222222222222222222222222'
describe('amount and payment validation',()=>{
 it.each(['1e3','-1','1,5','1.2.3','1.1234567','0',''])('rejects %s without silently changing it',value=>{
  expect(sanitizeAmount(value,6)).toBe(value);expect(positiveExactAmount(value,6)).toBeUndefined()
 })
 it('rejects amounts exceeding the ERC-20 uint256 limit',()=>{
   expect(positiveExactAmount('1'.repeat(80),6)).toBeUndefined()
 })
 it.each(['5042002.0','5042002e0','%205042002'])('rejects ambiguous chain ID %s',chain=>{
   expect(readPrefill('?to='+owner+'&token=USDC&chain='+chain)?.invalid).toBeTruthy()
 })
 it('retains exact micro-units',()=>expect(positiveExactAmount('0.000001',6)?.raw).toBe(1n))
 it('rejects invalid token, chain and duplicate payment parameters',()=>{
  expect(readPrefill('?to='+owner+'&token=constructor&chain=5042002')?.invalid).toBeTruthy()
  expect(readPrefill('?to='+owner+'&token=USDC&chain=1')?.invalid).toBeTruthy()
  expect(readPrefill('?to='+owner+'&token=USDC&chain=5042002&amount=1&amount=2')?.invalid).toBeTruthy()
 })
 it('accepts valid supported payment link',()=>expect(readPrefill('?to='+owner+'&token=EURC&chain=5042002&amount=2')).toMatchObject({token:'EURC',amount:'2',chain:5042002}))
 it('configures official testnet token address defaults',()=>{expect(tokenAddress('EURC',5042002)).toBeTruthy();expect(tokenAddress('cirBTC',11155111)).toBeTruthy();expect(tokenAddress('cirBTC',84532)).toBeUndefined()})
 it('expires quote at 30 seconds; stable fee comparison ignores order',()=>{
  expect(quoteExpired(1000,30999)).toBe(false);expect(quoteExpired(1000,31000)).toBe(true)
  const fees=[{type:'provider',token:'USDC',amount:'1'},{type:'forwarder',token:'USDC',amount:'.1'}]
  expect(feeFingerprint(fees)).toBe(feeFingerprint([...fees].reverse()))
 })
})
describe('wallet signing constraints',()=>{
 const policy={chainId:5042002,owner,spenders:{[owner]:[recipient]}}
 const approval=(n:bigint)=>({activeChain:5042002,method:'eth_sendTransaction',params:[{to:owner,data:'0x095ea7b3'+recipient.slice(2).padStart(64,'0')+n.toString(16).padStart(64,'0')}]})
 it('blocks unlimited and over-cap approvals',async()=>{
   const guard=approvalGuard({[owner]:100n},policy)
   await expect(guard(approval(100n))).resolves.toBeUndefined()
   await expect(guard(approval(101n))).rejects.toThrow()
   await expect(guard(approval(2n**256n-1n))).rejects.toThrow()
 })
 it('checks approvals inside batches',async()=>{
   await expect(approvalGuard({[owner]:1n},policy)({activeChain:5042002,method:'wallet_sendCalls',params:[{calls:approval(2n).params}]})).rejects.toThrow()
 })
 const guard=gatewaySigningGuard({owner,recipient,sourceDomain:26,destDomain:6,sourceToken:owner,destToken:recipient,value:1000000n,feeCap:10000n})
 const intent=(fee:string,target=recipient)=>({method:'eth_signTypedData_v4',params:[owner,JSON.stringify({domain:{name:'GatewayWallet',version:'1'},primaryType:'BurnIntent',message:{maxFee:fee,spec:{sourceDomain:26,destinationDomain:6,value:'1000000',sourceDepositor:owner,sourceSigner:owner,destinationRecipient:target,sourceToken:owner,destinationToken:recipient,sourceContract:'0x0077777d7eba4688bdef3e311b846f25870a19b9',destinationContract:'0x0022222abe238cc2c7bb1f21003f0a260052475b'}}})]})
 it('accepts reviewed Gateway debit and rejects higher fee or different recipient',()=>{expect(()=>guard(intent('10000'))).not.toThrow();expect(()=>guard(intent('10001'))).toThrow();expect(()=>guard(intent('10000',owner))).toThrow()})
})
