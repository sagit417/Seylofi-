import { erc20Abi, isAddress, type Address } from 'viem'
import { publicClientFor } from './rpc'
import { railChain } from './chains'
import { assertFresh } from './quote'

type Request={method:string;params?:unknown;activeChain?:number}
type Policy={chainId:number;owner:string;spenders:Record<string,readonly string[]>;createdAt?:number}
export function isApproval(data?:string){
  return /^0x(095ea7b3|39509351)/i.test(data??'')
}

/** Token managers are per deployment. Match both the pinned token and the
 * source domain in Circle's sandbox registry before permitting an approval. */
export async function tokenManager(domain:number,token:string){
  const url=new URL('https://iris-api-sandbox.circle.com/v2/cctpx/tokens')
  for(let page=0;page<20;page++){
    const response=await fetch(url,{signal:AbortSignal.timeout(8000),redirect:'error',credentials:'omit'})
    if(!response.ok)throw new Error('Circle token registry unavailable.')
    const body=await response.json() as {data:{tokenId:string;deployments:{tokenId:string;tokenAddress:string;domainId:number;enabled?:boolean;tokenManagerAddress:string}[]}[];nextPageAfter?:string}
    for(const row of body.data){
      for(const d of row.deployments){
        if(d.domainId===domain&&d.enabled!==false&&d.tokenId===row.tokenId&&d.tokenAddress.toLowerCase()===token.toLowerCase()&&isAddress(d.tokenManagerAddress,{strict:false}))return d.tokenManagerAddress
      }
    }
    if(!body.nextPageAfter)break
    url.searchParams.set('pageAfter',body.nextPageAfter)
  }
  throw new Error('No verified token manager found for this route.')
}

export function approvalGuard(caps:Record<string,bigint>,policy?:Policy){
  const limits=new Map(Object.entries(caps).map(([k,v])=>[k.toLowerCase(),v] as const))
  const allowed=new Map(Object.entries(policy?.spenders??{}).map(([k,v])=>[k.toLowerCase(),v.map(s=>s.toLowerCase())] as const))
  return async (args:Request)=>{
    const first:unknown=Array.isArray(args.params)?args.params[0]:undefined
    if(!['eth_sendTransaction','eth_signTransaction','wallet_sendCalls'].includes(args.method))throw new Error('Unexpected signing request.')
    const calls:unknown=args.method==='wallet_sendCalls'?(first as {calls?:unknown}|undefined)?.calls:[first]
    if(!Array.isArray(calls)||!calls.length)throw new Error('Cannot verify wallet request.')
    const seen=new Set<string>()
    for(const tx of calls){
      const o=tx as {to?:unknown;data?:unknown;value?:unknown}|undefined
      if(!o||typeof o.data!=='string'||typeof o.to!=='string')throw new Error('Missing transaction data.')
      const data=o.data.toLowerCase()
      if(!isApproval(data))continue
      const token=o.to.toLowerCase()
      const cap=limits.get(token)
      if(!policy||args.activeChain!==policy.chainId||cap===undefined||!/^0x[0-9a-f]{8}0{24}[0-9a-f]{104}$/.test(data)||
        (o.value!==undefined&&Number(o.value)!==0)||seen.has(token))throw new Error('Unrecognized token approval.')
      seen.add(token)
      const spender=('0x'+data.slice(34,74)) as Address
      if(!allowed.get(token)?.includes(spender)||/^0x0{40}$/.test(spender))throw new Error('Unverified approval spender.')
      const amount=BigInt('0x'+data.slice(74))
      if(amount>cap)throw new Error('Token allowance exceeds reviewed amount.')
      if(data.startsWith('0x39509351')){
        const chain=railChain(policy.chainId)
        if(!chain||!isAddress(policy.owner)||!isAddress(token))throw new Error('Invalid allowance context.')
        const current=await publicClientFor({chain:chain.viem}).readContract({
          address:token,abi:erc20Abi,functionName:'allowance',args:[policy.owner,spender],blockTag:'pending'
        })
        if(current+amount>cap)throw new Error('Combined allowance exceeds reviewed amount.')
      }
    }
    // Destination-only minting may continue after a source burn.
    if(policy?.createdAt!==undefined&&args.activeChain===policy.chainId)assertFresh(policy.createdAt)
  }
}
