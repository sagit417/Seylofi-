/** Validate the actual EIP-712 burn intent before the wallet signs it, not just the estimate.
 * Gateway's estimate fees already include its buffered maxFee. A single-source spend should
 * never authorize a greater aggregate debit than the reviewed amount plus those fees. */
export function gatewaySigningGuard(expected: {owner:string; recipient:string; sourceDomain:number; destDomain:number; sourceToken:string; destToken:string; value:bigint; feeCap:bigint}) {
  function address(v:unknown){
    if(typeof v!=='string'||!/^0x(?:[0-9a-f]{40}|0{24}[0-9a-f]{40})$/i.test(v)) throw new Error('Invalid Gateway address in signed intent.')
    return '0x'+v.slice(-40).toLowerCase()
  }
  function integer(v:unknown){
    if((typeof v!=='string'&&typeof v!=='number'&&typeof v!=='bigint')||!/^\d+$/.test(String(v))) throw new Error('Invalid Gateway intent amount.')
    return BigInt(v)
  }
  return (args:{method:string;params?:unknown})=>{
    if(!/^eth_signTypedData(?:_v[1-4])?$/.test(args.method)) throw new Error('Gateway spend requires a reviewed typed-data signature.')
    if(!Array.isArray(args.params)) throw new Error('Unexpected Gateway signature parameters.')
    const params:unknown[]=args.params
    const record=(v:unknown):Record<string,unknown>|undefined=>v!==null&&typeof v==='object'?v as Record<string,unknown>:undefined
    const raw:unknown=params.find(x=>typeof x==='string'&&x.startsWith('{')) ?? params.find(x=>x&&typeof x==='object')
    const data:unknown=typeof raw==='string'?JSON.parse(raw):raw
    const payload=record(data)
    const domain=record(payload?.domain)
    if(domain?.name!=='GatewayWallet'||domain.version!=='1'||!['BurnIntent','BurnIntentSet'].includes(String(payload?.primaryType))) throw new Error('Unrecognized Gateway EIP-712 domain or type.')
    const message=record(payload?.message)
    const intents:unknown[]=Array.isArray(message?.intents)?message.intents:Array.isArray(message?.burnIntents)?message.burnIntents:[message]
    if(!intents.length||intents.length>8) throw new Error('Unexpected Gateway burn-intent set.')
    let debit=0n,principal=0n,fees=0n
    for(const rawIntent of intents){
      const i=record(rawIntent)
      const spec=record(i?.spec)
      if(!spec||integer(spec.sourceDomain)!==BigInt(expected.sourceDomain)||integer(spec.destinationDomain)!==BigInt(expected.destDomain)||
         address(spec.sourceDepositor)!==expected.owner.toLowerCase()||address(spec.sourceSigner)!==expected.owner.toLowerCase()||address(spec.destinationRecipient)!==expected.recipient.toLowerCase()||
         address(spec.sourceToken)!==expected.sourceToken.toLowerCase()||address(spec.destinationToken)!==expected.destToken.toLowerCase()||
         address(spec.sourceContract)!=='0x0077777d7eba4688bdef3e311b846f25870a19b9'||address(spec.destinationContract)!=='0x0022222abe238cc2c7bb1f21003f0a260052475b') throw new Error('Gateway intent account, recipient or route differs from review.')
      const value=integer(spec.value),fee=integer(i?.maxFee)
      principal+=value;fees+=fee;debit+=value+fee
    }
    if(principal!==expected.value || fees>expected.feeCap || debit>expected.value+expected.feeCap) throw new Error('Gateway burn authorization exceeds the reviewed maximum debit. Review again.')
  }
}
