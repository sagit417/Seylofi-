export type ErrorKind = 'cancelled' | 'busy' | 'error'

export interface ParsedError {
  kind: ErrorKind
  /** True only when the user dismissed or rejected a wallet prompt. */
  cancelled: boolean
  /** Plain-language message for the user. */
  message: string
  /** Raw name, code and message of the error chain, for the "Technical details" panel. */
  details: string
}

interface Link {
  name: string
  code?: number | string
  message: string
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : undefined
}

/** Collects every error in the chain: `cause`, wallet `data.originalError`, and SDK `cause.trace.originalError`. */
function collect(error: unknown): Link[] {
  const links: Link[] = []
  const seen = new Set<unknown>()
  const queue: unknown[] = [error]
  while (queue.length > 0 && links.length < 12) {
    const current = queue.shift()
    if (current === null || current === undefined || seen.has(current)) continue
    seen.add(current)
    if (typeof current === 'string') {
      links.push({ name: 'Error', message: current })
      continue
    }
    const rec = asRecord(current)
    if (!rec) continue
    const code = typeof rec.code === 'number' || typeof rec.code === 'string' ? rec.code : undefined
    links.push({
      name: typeof rec.name === 'string' ? rec.name : 'Error',
      code,
      message: typeof rec.message === 'string' ? rec.message : '',
    })
    queue.push(rec.cause)
    queue.push(asRecord(rec.data)?.originalError)
    queue.push(asRecord(asRecord(rec.cause)?.trace)?.originalError)
    queue.push(asRecord(rec.trace)?.originalError)
  }
  return links
}

const REJECT_PHRASES = [
  'user rejected',
  'user denied',
  'user declined',
  'user cancel',
  'rejected by user',
  'denied by user',
  'action_rejected',
  'user_rejected',
  'request rejected',
]

const isCode = (link: Link, ...codes: (number | string)[]) => link.code !== undefined && codes.some((c) => String(c) === String(link.code))

export function parseOnchainError(error: unknown): ParsedError {
  const links = collect(error)
  const text = links.map((l) => l.message).join(' | ')
  const lower = text.toLowerCase()

  const details = links
    .map((l) => `${l.name}${l.code !== undefined ? ` [${String(l.code)}]` : ''}: ${l.message.split('\n')[0]}`)
    .join('\n')
    .slice(0, 700)

  const rejected =
    links.some((l) => isCode(l, 4001) || l.name === 'UserRejectedRequestError') || REJECT_PHRASES.some((p) => lower.includes(p))
  const busy =
    links.some((l) => isCode(l, -32002)) ||
    lower.includes('-32002') ||
    lower.includes('already pending') ||
    lower.includes('request of type') ||
    lower.includes('resource unavailable')

  if (busy && !links.some((l) => isCode(l, 4001))) {
    return {
      kind: 'busy',
      cancelled: false,
      message: 'Your wallet already has a request waiting. Open your wallet, approve or reject it, then try again.',
      details,
    }
  }
  if (rejected) {
    return { kind: 'cancelled', cancelled: true, message: 'You cancelled a wallet request. Check activity before trying again; earlier steps may already have executed.', details }
  }
  if (lower.includes('insufficient funds') || lower.includes('exceeds balance') || lower.includes('insufficient balance')) {
    return { kind: 'error', cancelled: false, message: 'Insufficient balance for this amount or for network fees.', details }
  }
  if (lower.includes('unsupported_route') || lower.includes('route is not supported') || lower.includes('not supported')) {
    return { kind: 'error', cancelled: false, message: 'This route or token is not supported on testnet.', details }
  }
  if (lower.includes('rate limit') || lower.includes('429')) {
    return { kind: 'error', cancelled: false, message: 'Rate limited. Wait a moment and try again.', details }
  }
  if (lower.includes('gateway_api') || lower.includes('gateway api')) {
    return {
      kind: 'error',
      cancelled: false,
      message: 'Gateway could not process this request. Make sure the deposit is confirmed and the amount leaves room for fees, then check the transaction status before trying again.',
      details,
    }
  }
  if (lower.includes('reverted')) {
    return { kind: 'error', cancelled: false, message: 'The transaction reverted. Check the amount and recipient, then try again.', details }
  }
  if (lower.includes('network') || lower.includes('timeout') || lower.includes('http request failed')) {
    return { kind: 'error', cancelled: false, message: 'Network issue. Check the transaction status before trying again.', details }
  }
  if (lower.includes('did not switch')) {
    return { kind: 'error', cancelled: false, message: links[0]?.message ?? 'Switch network in your wallet and try again.', details }
  }
  const first = (links[0]?.message ?? '').split('\n')[0]?.slice(0, 180)
  return { kind: 'error', cancelled: false, message: first || 'Something went wrong. Please try again.', details }
}

/** Logs the raw error so it can be inspected in the browser console. */
export function logWalletError(context: string, error: unknown) {
  if (import.meta.env.DEV) console.error(`[seylofi] ${context} failed`, parseOnchainError(error).kind)
}
