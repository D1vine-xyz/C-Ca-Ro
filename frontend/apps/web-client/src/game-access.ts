import { useCallback, useEffect, useState } from 'react'
import { hydrate } from './model'
import { accountResponseSchema } from '@caro/shared-types/online'
import { apiFetch, nativeApp } from './mobile-server'
import { withRequestTimeout } from './request-timeout'

type Access = 'checking' | 'signed-out' | 'signed-in' | 'unreachable'
const sessionChangeKey = 'caro-session-change'

export function notifySessionChange(): void {
  if (nativeApp) return
  // Only invalidate other tabs. The server is the sole source of identity.
  try { localStorage.setItem(sessionChangeKey, String(Date.now())) }
  catch { /* Focus and periodic checks still work with storage disabled. */ }
}

export function useGameAccess(origin: string | null, enabled: boolean) {
  const [verified, setVerified] = useState<{ origin: string | null; access: Access }>()
  const [revision, setRevision] = useState(0)
  const requireLogin = useCallback(() => {
    setVerified({ origin, access: 'signed-out' })
    setRevision(value => value + 1)
  }, [origin])

  useEffect(() => {
    if (!enabled || (nativeApp && !origin)) {
      setVerified(undefined)
      return
    }
    const controller = new AbortController()
    let pending = false

    async function checkSession() {
      if (pending || controller.signal.aborted) return
      pending = true
      try {
        const { account } = await withRequestTimeout(controller.signal, 5000, async signal => {
          const response = await apiFetch('/api/caro/auth/session', { signal, cache: 'no-store' }, { origin, authenticated: true })
          if (response.status === 401 || response.status === 403) return { account: null }
          if (!response.ok) throw new Error('Session check failed')
          return accountResponseSchema.parse(await response.json() as unknown)
        })
        if (controller.signal.aborted) return
        if (account) {
          // Account email is unique and immutable. A display name can change.
          const key = JSON.stringify([origin ?? location.origin, account.email.toLowerCase()])
          await hydrate(key)
        }
        if (!controller.signal.aborted) setVerified({ origin, access: account ? 'signed-in' : 'signed-out' })
      } catch {
        if (!controller.signal.aborted) setVerified(current => current?.origin === origin && current.access === 'signed-in'
          ? current
          : { origin, access: 'unreachable' })
      } finally { pending = false }
    }

    function invalidate() {
      // An older in-flight response must not reopen the board after logout.
      controller.abort()
      setVerified(undefined)
      setRevision(value => value + 1)
    }
    function storageChanged(event: StorageEvent) {
      if (!nativeApp && (event.key === sessionChangeKey || event.key === null)) invalidate()
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted) invalidate()
    }
    function visible() {
      if (document.visibilityState === 'visible') void checkSession()
    }
    void checkSession()
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void checkSession()
    }, 60_000)
    window.addEventListener('storage', storageChanged)
    window.addEventListener('pageshow', restore)
    document.addEventListener('visibilitychange', visible)
    window.addEventListener('focus', checkSession)
    window.addEventListener('online', checkSession)
    return () => {
      controller.abort()
      window.clearInterval(timer)
      window.removeEventListener('storage', storageChanged)
      window.removeEventListener('pageshow', restore)
      document.removeEventListener('visibilitychange', visible)
      window.removeEventListener('focus', checkSession)
      window.removeEventListener('online', checkSession)
    }
  }, [origin, revision, enabled])

  return {
    access: nativeApp && !origin ? 'signed-out' : verified?.origin === origin ? verified.access : 'checking',
    requireLogin,
  } as const
}
