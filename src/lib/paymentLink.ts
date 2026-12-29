import { railChain } from './chains'
import { TOKENS, tokenAddress, type TokenSymbol } from './tokens'
import { positiveExactAmount } from './quote'
import type { SendPrefill } from '@/pages/Send'

export function readPrefill(search: string): SendPrefill | undefined {
  const p=new URLSearchParams(search)
  if (!['to','token','chain','amount'].some(k=>p.has(k))) return undefined
  const recipient=p.get('to')?.trim()
  const token=p.get('token')
  const chain=railChain(Number(p.get('chain')))
  const amount=p.get('amount')
  if (['to','token','chain','amount'].some(k=>p.getAll(k).length>1) ||
      !recipient || recipient.length>255 || !token || !Object.prototype.hasOwnProperty.call(TOKENS,token) ||
      !chain || String(chain.id)!==p.get('chain') || !tokenAddress(token as TokenSymbol,chain.id) ||
      (amount!==null && !positiveExactAmount(amount,TOKENS[token as TokenSymbol].decimals))) {
    return {invalid:'This payment link has invalid, ambiguous, or unavailable payment details. Request a corrected link, or start a new manual payment.'}
  }
  return {to:recipient,token:token as TokenSymbol,chain:chain.id,amount:amount??undefined}
}
