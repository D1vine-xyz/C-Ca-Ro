import { lazy, Suspense, useEffect, useState } from 'react'
import { t, useLocale } from './i18n'
import { App } from './app'
import { challengeToken } from './challenge-link'
import ChallengePage from './challenge'
import { useServerOrigin } from './mobile-server'

const OnlineApp = lazy(() => import('./online-app'))
const AccountPage = lazy(() => import('./account'))
const cudaOrigin = document.documentElement.dataset.caroCompute === 'cuda'
const screenKey = 'caro-online-screen'

function initialScreen(): boolean {
  if (cudaOrigin) return false
  const parameters = new URLSearchParams(location.search)
  if (parameters.has('room') || parameters.has('lan')) return true
  try { return sessionStorage.getItem(screenKey) === 'online' } catch { return false }
}

function clearOnlineScreen(): void {
  try { sessionStorage.removeItem(screenKey) } catch { /* No stored screen to remove. */ }
}

function returnHomeAfterRegistration(): void {
  clearOnlineScreen()
  const url = new URL(location.href)
  url.search = ''
  url.hash = ''
  location.replace(url.href)
}

export function RootApp() {
  const locale = useLocale()
  const serverOrigin = useServerOrigin()
  useEffect(() => {
    document.documentElement.lang = locale
    document.querySelector('meta[name="description"]')?.setAttribute('content', t('Chơi cờ Caro với bạn bè trên cùng máy hoặc đấu AI, kể cả khi mất mạng.'))
  }, [locale])
  const [online, setOnline] = useState(initialScreen)
  const [token, setToken] = useState(() => challengeToken(location.hash))
  useEffect(() => {
    const syncChallenge = () => setToken(challengeToken(location.hash))
    window.addEventListener('hashchange', syncChallenge)
    return () => window.removeEventListener('hashchange', syncChallenge)
  }, [])
  function openOnline(): void {
    try { sessionStorage.setItem(screenKey, 'online') } catch { /* Online still works for the current page. */ }
    setOnline(true)
  }
  function leaveOnline(): void {
    clearOnlineScreen()
    const url = new URL(location.href)
    url.searchParams.delete('room')
    url.searchParams.delete('lan')
    history.replaceState(null, '', url)
    setOnline(false)
  }
  if (token !== null) return <ChallengePage key={token} token={token} />
  if (!cudaOrigin && new URLSearchParams(location.search).has('account')) {
    return <Suspense fallback={<main className="app">{t("Đang mở tài khoản…")}</main>}>
      <AccountPage key={serverOrigin} onRegistered={returnHomeAfterRegistration} />
    </Suspense>
  }
  return online
    ? <Suspense fallback={<main className="app online-loading">{t("Đang mở sảnh online…")}</main>}><OnlineApp key={serverOrigin} exit={leaveOnline} /></Suspense>
    : <App openOnline={cudaOrigin ? undefined : openOnline} />
}
