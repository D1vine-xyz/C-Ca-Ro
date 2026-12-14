import { t } from './i18n'
import { useEffect, useState } from 'react'
import { accountAvatarSchema, accountResponseSchema } from '@caro/shared-types/online'
import { apiFetch, useServerOrigin } from './mobile-server'

export function AccountLink() {
  const origin = useServerOrigin()
  const [initial, setInitial] = useState('')
  const [avatar, setAvatar] = useState<string | null>(null)

  useEffect(() => {
    let request: AbortController | undefined
    async function refresh() {
      request?.abort()
      const controller = new AbortController()
      request = controller
      try {
        const response = await apiFetch('/api/caro/auth/session', { signal: controller.signal }, { origin, authenticated: true })
        if (!response.ok) return
        const { account } = accountResponseSchema.parse(await response.json() as unknown)
        if (controller.signal.aborted) return
        setInitial(account?.username.match(/\p{L}/u)?.[0]?.toLocaleUpperCase('vi') ?? '')
        if (!account) {
          setAvatar(null)
          return
        }
        const image = await apiFetch('/api/caro/auth/avatar', { signal: controller.signal }, { origin, authenticated: true })
        const data = image.ok ? accountAvatarSchema.parse(await image.json() as unknown).avatar : null
        if (!controller.signal.aborted) setAvatar(data)
      } catch { /* The account link remains available when the network is down. */ }
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted) void refresh()
    }
    void refresh()
    window.addEventListener('pageshow', restore)
    return () => {
      request?.abort()
      window.removeEventListener('pageshow', restore)
    }
  }, [origin])

  return <a className="bar-link bar-account" href="?play=1&account=1" aria-label={t("Tài khoản")} title={t("Tài khoản")}>
    {avatar ? <img src={avatar} alt="" width={32} height={32} onError={() => setAvatar(null)} />
      : initial ? <span aria-hidden="true">{initial}</span> : <span className="account-icon" aria-hidden="true" />}
  </a>
}
