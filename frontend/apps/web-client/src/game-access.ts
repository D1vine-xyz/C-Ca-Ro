import { useCallback, useEffect, useState } from 'react'
import { hydrate } from './model'
import { accountResponseSchema } from '@caro/shared-types/online'
import { apiFetch, nativeApp } from './mobile-server'
import { withRequestTimeout } from './request-timeout'

type Access = 'checking' | 'signed-out' | 'signed-in' | 'unreachable'

export function useGameAccess(origin: string | null, enabled: boolean) {
  const [verified, setVerified] = useState<{ origin: string | null; access: Access }>()
  const [revision, setRevision] = useState(0)
  const requireLogin = useCallback(() => {
    setVerified({ origin, access: 'signed-out' })
    setRevision(value => value + 1)
  }, [origin])

  useEffect(() => {
    if (!enabled || (nativeApp && !origin)) return
    const controller = new AbortController()
    let pending = false

    async function checkSession() {
      if (pending || controller.signal.aborted) return
      pending = true
      try {
        const { account } = await withRequestTimeout(controller.signal, 5000, async signal => {
          const response = await apiFetch('/api/caro/auth/session', { signal, cache: 'no-store' }, { origin, authenticated: true })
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

    void checkSession()
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void checkSession()
    }, 60_000)
    window.addEventListener('pageshow', checkSession)
    window.addEventListener('focus', checkSession)
    window.addEventListener('online', checkSession)
    return () => {
      controller.abort()
      window.clearInterval(timer)
      window.removeEventListener('pageshow', checkSession)
      window.removeEventListener('focus', checkSession)
      window.removeEventListener('online', checkSession)
    }
  }, [origin, revision, enabled])

  return {
    access: nativeApp && !origin ? 'signed-out' : verified?.origin === origin ? verified.access : 'checking',
    requireLogin,
  } as const
}
