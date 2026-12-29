import { ONCHAIN_CHAINS } from '@/onchain-facts'

const EXPLORER_ORIGINS = new Set(ONCHAIN_CHAINS.filter((c) => c.isTestnet).flatMap((c) => {
  try { return [new URL(c.explorerBase).origin] } catch { return [] }
}))

/** Only known testnet block explorer origins, not arbitrary HTTPS URLs. */
export function safeUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password && EXPLORER_ORIGINS.has(url.origin)
      ? url.href : undefined
  } catch {
    return undefined
  }
}
