import { lazy, Suspense, useEffect, useState } from 'react'
import { App } from './app'
import { challengeToken } from './challenge-link'
import ChallengePage from './challenge'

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
    return <Suspense fallback={<main className="app">Đang mở tài khoản…</main>}>
      <AccountPage onRegistered={returnHomeAfterRegistration} />
    </Suspense>
  }
  return online
    ? <Suspense fallback={<main className="app online-loading">Đang mở sảnh online…</main>}><OnlineApp exit={leaveOnline} /></Suspense>
    : <App openOnline={cudaOrigin ? undefined : openOnline} />
}
