import { useEffect, useState } from 'react'
import { accountAvatarSchema, accountResponseSchema } from '@caro/shared-types/online'

export function WifiLink({ href }: { href: string }) {
  return <a className="bar-link bar-wifi" href={href}>
    <span className="wifi-icon" aria-hidden="true" />
    Chơi qua Wi-Fi
  </a>
}

export function AccountLink() {
  const [initial, setInitial] = useState('')
  const [avatar, setAvatar] = useState<string | null>(null)

  useEffect(() => {
    let request: AbortController | undefined
    async function refresh() {
      request?.abort()
      const controller = new AbortController()
      request = controller
      try {
        const response = await fetch('/api/caro/auth/session', { signal: controller.signal })
        if (!response.ok) return
        const { account } = accountResponseSchema.parse(await response.json() as unknown)
        if (controller.signal.aborted) return
        setInitial(account?.username.match(/\p{L}/u)?.[0]?.toLocaleUpperCase('vi') ?? '')
        if (!account) {
          setAvatar(null)
          return
        }
        const image = await fetch('/api/caro/auth/avatar', { signal: controller.signal })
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
  }, [])

  return <a className="bar-link bar-account" href="?account=1" aria-label="Tài khoản" title="Tài khoản">
    {avatar ? <img src={avatar} alt="" width={32} height={32} onError={() => setAvatar(null)} />
      : initial ? <span aria-hidden="true">{initial}</span> : <span className="account-icon" aria-hidden="true" />}
  </a>
}
