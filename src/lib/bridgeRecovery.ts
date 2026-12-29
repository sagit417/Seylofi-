import { parseAbi, parseEventLogs, type Hash } from 'viem'
import { appKit } from './appkit'
import { railChain, txUrl } from './chains'
import { publicClientFor } from './rpc'
import { tokenAddress } from './tokens'
import { positiveExactAmount } from './quote'
import type { ActivityEntry } from './activity'
import type { FailedBridge } from './bridgeSession'

const ABI=parseAbi(['event DepositForBurn(address indexed burnToken,uint256 amount,address indexed depositor,bytes32 mintRecipient,uint32 destinationDomain,bytes32 destinationTokenMessenger,bytes32 destinationCaller,uint256 maxFee,uint32 indexed minFinalityThreshold,bytes hookData)'])
function unpad(value:string){return '0x'+value.slice(-40).toLowerCase()}

/** Rebuild a CCTP v2 USDC resume checkpoint from a real on-chain burn, never from unverifiable
 * local flags. No source-chain transaction can be produced by this function. */
export async function recoverUsdcBridge(owner:string,entry:ActivityEntry,hash:Hash):Promise<FailedBridge>{
  if(entry.kind!=='bridge'||entry.token!=='USDC'||!entry.counterparty||!/^0x[0-9a-f]{64}$/i.test(hash))throw new Error('A USDC bridge and source transaction hash are required.')
  const from=railChain(entry.chainId),to=railChain(entry.toChainId)
  if(!from||!to||from.id===to.id)throw new Error('Invalid bridge route.')
  const source=appKit.getSupportedChains('bridge').find(c=>String(c.chain)===from.kit)
  const destination=appKit.getSupportedChains('bridge').find(c=>String(c.chain)===to.kit)
  const v2=source?.cctp?.contracts?.v2
  if(!source||!destination?.cctp||!v2||!('tokenMessenger' in v2))throw new Error('CCTP v2 route unavailable.')
  const messenger=String(v2.tokenMessenger).toLowerCase()
  const wrapper='tokenMessengerWithFees' in v2?String(v2.tokenMessengerWithFees).toLowerCase():undefined
  const kit='kitContracts' in source ? source.kitContracts?.bridge?.toLowerCase():undefined
  const client=publicClientFor({chain:from.viem})
  const [receipt,tx]=await Promise.all([client.getTransactionReceipt({hash}),client.getTransaction({hash})])
  if(receipt.status!=='success'||tx.from.toLowerCase()!==owner.toLowerCase()||!tx.to||
     ![messenger,wrapper,kit].includes(tx.to.toLowerCase()))throw new Error('The source transaction is not a successful Circle burn from this wallet.')
  const amount=positiveExactAmount(entry.amount,6)
  const token=tokenAddress('USDC',from.id)
  const burn=parseEventLogs({abi:ABI,eventName:'DepositForBurn',logs:receipt.logs,strict:true}).find(l=>
    l.address.toLowerCase()===messenger && l.args.burnToken.toLowerCase()===token?.toLowerCase() &&
    l.args.amount===amount?.raw && l.args.destinationDomain===destination.cctp!.domain &&
    unpad(l.args.mintRecipient)===entry.counterparty!.toLowerCase() &&
    [owner.toLowerCase(),wrapper,kit].includes(l.args.depositor.toLowerCase()))
  if(!burn)throw new Error('The burn event does not match this payment amount, recipient and route.')
  // The original app records whether the user selected the forwarder, so an unknown old
  // record cannot silently choose a different execution mode.
  if(typeof entry.bridgeForwarded!=='boolean'||entry.bridgeForwarded!==(burn.args.hookData!=='0x'))throw new Error('The recorded forwarding mode does not match the burn event. Use Circle support or the original SDK result.')
  return {activityId:entry.id,owner:owner.toLowerCase(),fromId:from.id,toId:to.id,forwarded:entry.bridgeForwarded,recipient:entry.counterparty,
    result:{amount:amount!.toString(),token:'USDC',state:'pending',provider:'CCTPV2BridgingProvider',
      source:{address:owner,chain:source},destination:{address:entry.counterparty,recipientAddress:entry.counterparty,chain:destination,useForwarder:entry.bridgeForwarded},
      config:{transferSpeed:entry.bridgeSpeed==='SLOW'?'SLOW':'FAST',batchTransactions:false},
      steps:[{name:'approve',state:'noop'},{name:'burn',state:'success',txHash:hash,explorerUrl:txUrl(from.id,hash)}]}}
}

export function makeBridgeRecoveryEntry(item:FailedBridge):ActivityEntry{
 return {id:item.activityId,kind:'bridge',status:'pending',createdAt:0,updatedAt:0,token:item.result.token,amount:item.result.amount,chainId:item.fromId,toChainId:item.toId,counterparty:item.recipient,bridgeForwarded:item.forwarded,bridgeSpeed:item.result.config?.transferSpeed==='SLOW'?'SLOW':'FAST'}
}
