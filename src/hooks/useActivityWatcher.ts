import { useEffect, useRef } from 'react'
import { erc20Abi, parseEventLogs, type Hash, type TransactionReceipt } from 'viem'
import { getActivitySnapshot, updateActivity, type ActivityEntry } from '@/lib/activity'
import { railChain, txUrl } from '@/lib/chains'
import { publicClientFor } from '@/lib/rpc'
import { TOKENS, tokenAddress, type TokenSymbol } from '@/lib/tokens'
import { positiveExactAmount } from '@/lib/quote'

import { GATEWAY_WALLET, matchesPayment, nextPending } from '@/lib/paymentChecks'
const validHash=(v:unknown):v is Hash=>typeof v==='string'&&/^0x[0-9a-f]{64}$/i.test(v)
export function matchingTransfer(receipt:TransactionReceipt,entry:ActivityEntry,chainId:number,to:string,from?:string){
  const symbol=entry.token as TokenSymbol
  if(!Object.prototype.hasOwnProperty.call(TOKENS,symbol)) return false
  const token=tokenAddress(symbol,chainId),amount=positiveExactAmount(entry.amount,TOKENS[symbol].decimals)
  if(!token||!amount||receipt.status!=='success') return false
  return parseEventLogs({abi:erc20Abi,eventName:'Transfer',logs:receipt.logs,strict:true}).some(log=>
    log.address.toLowerCase()===token.toLowerCase() && log.args.to.toLowerCase()===to.toLowerCase() &&
    (!from||log.args.from.toLowerCase()===from.toLowerCase()) && log.args.value===amount.raw)
}

export function useActivityWatcher(owner:string|undefined,entries:readonly ActivityEntry[]){
  const cursor=useRef<string>()
  useEffect(()=>{
    if(!owner)return
    const state={stopped:false,running:false}
    const update=(entry:ActivityEntry,patch:Partial<ActivityEntry>)=>{if(state.stopped)return
      const current=getActivitySnapshot(owner).find(e=>e.id===entry.id)
      if(current?.status==='pending'&&current.txHash===entry.txHash&&current.transferId===entry.transferId)updateActivity(owner,entry.id,patch)}
    async function check(entry:ActivityEntry){
      if(entry.status!=='pending')return
      const source=railChain(entry.chainId),dest=railChain(entry.toChainId)
      if(!source)return
      if(entry.manualReference && entries.some(e=>e.id!==entry.id&&(
          (entry.txHash&&e.txHash?.toLowerCase()===entry.txHash.toLowerCase())||
          (entry.transferId&&e.transferId===entry.transferId))))return
      if((entry.kind==='send'||entry.kind==='gateway-deposit')&&validHash(entry.txHash)){
        const client=publicClientFor({chain:source.viem})
        const [receipt,tx]=await Promise.all([client.getTransactionReceipt({hash:entry.txHash}),client.getTransaction({hash:entry.txHash})])
        if(!matchesPayment(tx,entry,owner!)||tx.hash.toLowerCase()!==entry.txHash.toLowerCase()||receipt.transactionHash.toLowerCase()!==entry.txHash.toLowerCase()) return
        if(entry.manualReference){
          const block=await client.getBlock({blockHash:receipt.blockHash})
          if(Number(block.timestamp)*1000+60_000<entry.createdAt)return
        }
        if(receipt.status==='reverted') update(entry,{status:'failed',error:'Transaction reverted on-chain.',note:undefined})
        else if(matchingTransfer(receipt,entry,source.id,entry.kind==='send'?entry.counterparty??'':GATEWAY_WALLET,owner)) update(entry,{status:'success',error:undefined,note:entry.kind==='gateway-deposit'?'Source deposit confirmed. Gateway balance credit may require further confirmations.':undefined})
      }else if(entry.kind==='swap'&&source.kit==='Arc_Testnet'&&validHash(entry.txHash)){
        const client=publicClientFor({chain:source.viem})
        const [receipt,tx]=await Promise.all([client.getTransactionReceipt({hash:entry.txHash}),client.getTransaction({hash:entry.txHash})])
        if(!matchesPayment(tx,entry,owner!)||tx.hash.toLowerCase()!==entry.txHash.toLowerCase()||receipt.transactionHash.toLowerCase()!==entry.txHash.toLowerCase())return
        if(entry.manualReference){
          const block=await client.getBlock({blockHash:receipt.blockHash})
          if(Number(block.timestamp)*1000+60_000<entry.createdAt)return
        }
        if(receipt.status==='reverted'){update(entry,{status:'failed',error:'Source transaction reverted.',note:undefined});return}
        const {appKit}=await import('@/lib/appkit')
        const result=await appKit.getSwapStatus({txHash:entry.txHash,chainIn:'Arc_Testnet',chainOut:'Arc_Testnet'})
        if(result.source?.txHash&&result.source.txHash.toLowerCase()!==entry.txHash.toLowerCase())return
        if(result.progress.status==='DONE')update(entry,{status:'success',amountOut:result.destination?.amount,error:undefined,note:undefined})
        else if(result.progress.status==='FAILED')update(entry,{status:'failed',error:'Swap service reported failure; inspect its source receipt.',note:undefined})
      }else if((entry.kind==='gateway-send'||entry.kind==='gateway-withdraw')&&entry.transferId&&dest){
        if(!/^[a-zA-Z0-9_-]{1,128}$/.test(entry.transferId))return
        const response=await fetch('https://gateway-api-testnet.circle.com/v1/transfer/'+encodeURIComponent(entry.transferId),{signal:AbortSignal.timeout(10000)})
        if(!response.ok)return
        const data:unknown=await response.json()
        const result=data as {status?:unknown;transactionHash?:unknown;destinationDomain?:unknown}
        if(entry.manualReference){
          const {appKit}=await import('@/lib/appkit')
          const chain=appKit.unifiedBalance.getSupportedChains('USDC').find(c=>String(c.chain)===dest.kit)
          if(result.destinationDomain===undefined||result.destinationDomain!==chain?.gateway?.domain)return
        }
        if(['confirmed','finalized'].includes(String(result.status))&&validHash(result.transactionHash)&&entry.counterparty){
          const receipt=await publicClientFor({chain:dest.viem}).getTransactionReceipt({hash:result.transactionHash})
          if(matchingTransfer(receipt,entry,dest.id,entry.counterparty))update(entry,{status:'success',txHash:result.transactionHash,txUrl:txUrl(dest.id,result.transactionHash),error:undefined,note:undefined})
        }
        // Failed/expired forwarding can still require Circle recovery; never authorize another burn on that basis.
      }else if(entry.kind==='bridge'&&dest){
        const mint=entry.steps?.find(s=>(s.name==='mint'||s.name==='forward')&&s.state==='success'&&validHash(s.txHash))
        if(mint&&entry.counterparty){
          const receipt=await publicClientFor({chain:dest.viem}).getTransactionReceipt({hash:mint.txHash as Hash})
          // Bridge fees can reduce minted amount; verify through SDK recovery instead of equating source and destination amounts.
          if(matchingTransfer(receipt,entry,dest.id,entry.counterparty))update(entry,{status:'success',txHash:mint.txHash,txUrl:txUrl(dest.id,mint.txHash!),error:undefined,note:undefined})
        }
      }
    }
    const tick=async()=>{
      if(state.running||state.stopped)return
      state.running=true
      try{
        // Limit requests per pass; pending/no-hash entries remain visible for manual reconciliation.
        const batch=nextPending(entries,cursor.current)
        for(let i=0;i<batch.length&&!state.stopped;i+=4){
          const group=batch.slice(i,i+4)
          cursor.current=group[group.length-1].id
          await Promise.allSettled(group.map(check))
        }
      }finally{state.running=false}
    }
    void tick()
    const timer=window.setInterval(()=>void tick(),15_000)
    return()=>{state.stopped=true;window.clearInterval(timer)}
  },[owner,entries])
}
