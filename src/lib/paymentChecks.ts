import { decodeFunctionData, erc20Abi, parseAbi, type Hex } from 'viem'
import { ARC_ID } from './chains'
import { TOKENS, tokenAddress, type TokenSymbol } from './tokens'
import { positiveExactAmount } from './quote'
import type { ActivityEntry, ActivityStep } from './activity'

// Pinned testnet addresses from App Kit 1.24.2.
export const GATEWAY_WALLET='0x0077777d7EBA4688BDeF3E311b846F25870A19B9'
export const ARC_ADAPTER='0xBBD70b01a1CAbc96d5b7b129Ae1AAabdf50dd40b'
export const DEPOSIT_ABI=parseAbi(['function deposit(address token,uint256 value)','function depositFor(address token,address depositor,uint256 value)'])
export const SWAP_ABI=parseAbi([
  'struct Instruction { address target; bytes data; uint256 value; address tokenIn; uint256 amountToApprove; address tokenOut; uint256 minTokenOut; }',
  'struct Recipient { address token; address beneficiary; }',
  'struct Params { Instruction[] instructions; Recipient[] tokens; uint256 execId; uint256 deadline; bytes metadata; }',
  'struct Input { uint8 permitType; address token; uint256 amount; bytes permitCalldata; }',
  'function execute(Params params,Input[] tokenInputs,bytes signature) payable',
])
const same=(a:string|null|undefined,b:string|undefined)=>!!a&&!!b&&a.toLowerCase()===b.toLowerCase()

export function matchesPayment(tx:{from:string;to:string|null;input:Hex},entry:ActivityEntry,owner:string){
  if(!same(tx.from,owner)||!Object.prototype.hasOwnProperty.call(TOKENS,entry.token))return false
  const symbol=entry.token as TokenSymbol
  const token=tokenAddress(symbol,entry.chainId)
  const amount=positiveExactAmount(entry.amount,TOKENS[symbol].decimals)?.raw
  if(!token||!amount)return false
  try{
    if(entry.kind==='send'&&same(tx.to,token)){
      const call=decodeFunctionData({abi:erc20Abi,data:tx.input})
      return call.functionName==='transfer'&&same(call.args[0],entry.counterparty)&&call.args[1]===amount
    }
    if(entry.kind==='gateway-deposit'&&symbol==='USDC'&&same(tx.to,GATEWAY_WALLET)){
      const call=decodeFunctionData({abi:DEPOSIT_ABI,data:tx.input})
      return same(call.args[0],token)&&(call.functionName==='deposit'?call.args[1]===amount:same(call.args[1],owner)&&call.args[2]===amount)
    }
    if(entry.kind==='swap'&&entry.chainId===ARC_ID&&same(tx.to,ARC_ADAPTER)&&entry.tokenOut&&Object.prototype.hasOwnProperty.call(TOKENS,entry.tokenOut)){
      const output=tokenAddress(entry.tokenOut as TokenSymbol,ARC_ID)
      const {args:[plan,inputs]}=decodeFunctionData({abi:SWAP_ABI,data:tx.input})
      return inputs.length===1&&same(inputs[0].token,token)&&inputs[0].amount===amount&&
        plan.tokens.some(t=>same(t.token,output)&&same(t.beneficiary,owner))
    }
  }catch{ return false }
  return false
}

export function approvalOnly(steps:readonly ActivityStep[],hash?:string){
  const approvals=steps.filter(s=>s.name==='approve'||s.name==='approveFee')
  return approvals.length>0&&(!hash||approvals.some(s=>same(s.txHash,hash)))&&
    steps.every(s=>approvals.includes(s)||(!s.txHash&&s.state!=='success'))
}

export function nextPending(entries:readonly ActivityEntry[],after?:string){
  const pending=entries.filter(e=>e.status==='pending'&&(e.txHash||e.transferId||e.steps?.some(s=>s.txHash)))
  const start=pending.findIndex(e=>e.id===after)+1
  return [...pending.slice(start),...pending.slice(0,start)].slice(0,20)
}
