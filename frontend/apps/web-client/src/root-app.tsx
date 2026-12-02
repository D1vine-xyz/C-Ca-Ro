import { lazy, Suspense, useState } from 'react'
import { App } from './app'

const OnlineApp = lazy(() => import('./online-app'))
const cudaOrigin = document.documentElement.dataset.caroCompute === 'cuda'
const screenKey = 'caro-online-screen'

function initialScreen(): boolean {
  if (cudaOrigin) return false
  if (new URLSearchParams(location.search).has('room')) return true
  try { return sessionStorage.getItem(screenKey) === 'online' } catch { return false }
}

export function RootApp() {
  const [online, setOnline] = useState(initialScreen)
  function openOnline(): void {
    try { sessionStorage.setItem(screenKey, 'online') } catch { /* Online still works for the current page. */ }
    setOnline(true)
  }
  function leaveOnline(): void {
    try { sessionStorage.removeItem(screenKey) } catch { /* No stored screen to remove. */ }
    const url = new URL(location.href)
    url.searchParams.delete('room')
    history.replaceState(null, '', url)
    setOnline(false)
  }
  return online
    ? <Suspense fallback={<main className="app online-loading">Đang mở sảnh online…</main>}><OnlineApp exit={leaveOnline} /></Suspense>
    : <App openOnline={cudaOrigin ? undefined : openOnline} />
}
