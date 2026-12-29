import { describe,expect,it } from 'vitest'
import { safeUrl } from '@/lib/safe'
describe('safe explorer URLs',()=>{
 it('keeps a supported testnet explorer',()=>expect(safeUrl('https://explorer.testnet.arc.io/tx/0x1')).toBe('https://explorer.testnet.arc.io/tx/0x1'))
 it('drops script, data, HTTP, spoof origins and user info',()=>{
  for(const bad of ['javascript:alert(1)','data:text/html,x','http://explorer.testnet.arc.io','https://evil.invalid','https://explorer.testnet.arc.io.evil.invalid','https://evil@explorer.testnet.arc.io/tx/a','',undefined,42])expect(safeUrl(bad)).toBeUndefined()
 })
})
