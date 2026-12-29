import { useSyncExternalStore } from 'react'
import { toast } from 'sonner'

interface LockState { busy: boolean; label: string }
const NAME = 'railfi:wallet-operation:v2'
const listeners = new Set<() => void>()
let state: LockState = { busy: false, label: '' }
let localBusy = false
let release: (() => void) | undefined

function set(next: LockState) {
  state = next
  for (const listener of listeners) listener()
}

/** Web Locks is atomic across tabs of this origin and automatically releases on tab closure.
 * Fail closed rather than claiming a localStorage read/write is an atomic cross-tab lock. */
export async function acquireWalletLock(label: string): Promise<boolean> {
  if (localBusy) return false
  if (typeof navigator === 'undefined' || !navigator.locks) {
    toast.error('Use a modern browser with Web Locks support over HTTPS to safely sign payments.')
    return false
  }
  localBusy = true
  set({ busy: true, label })
  return new Promise<boolean>((resolve) => {
    void navigator.locks.request(NAME, { ifAvailable: true, mode: 'exclusive' }, async (lock) => {
      if (!lock) {
        localBusy = false
        set({ busy: false, label: '' })
        toast.error('Another Seylofi tab has a wallet operation running. Finish it first.')
        resolve(false)
        return
      }
      await new Promise<void>((done) => {
        release = done
        resolve(true)
      })
    }).catch(() => {
      localBusy = false
      set({ busy: false, label: '' })
      toast.error('Could not acquire the wallet lock. Try again.')
      resolve(false)
    })
  })
}

export function releaseWalletLock() {
  const done = release
  release = undefined
  localBusy = false
  set({ busy: false, label: '' })
  done?.()
}

export function useWalletLock(): LockState {
  return useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => { listeners.delete(listener) } },
    () => state,
    () => state,
  )
}
