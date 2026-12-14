import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { App as CapacitorApp } from '@capacitor/app'
import { t, useLocale } from './i18n'
import { App } from './app'
import { useGameAccess } from './game-access'
import { challengeToken } from './challenge-link'
import ChallengePage from './challenge'
import { nativeApp, parseServerOrigin, saveServerOrigin, useServerOrigin } from './mobile-server'
import { parseRoomInvitation, roomCode } from './room-invitation'
import type { RoomInvitation } from './room-invitation'
import { Dialog } from './dialogs'
import { WelcomePage } from './welcome-page'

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

function rememberOnlineScreen(): void {
  try { sessionStorage.setItem(screenKey, 'online') } catch { /* Online still works for the current page. */ }
}

function initialInvitation(): RoomInvitation | null {
  const code = roomCode(new URLSearchParams(location.search).get('room'))
  return code ? { code, server: null } : null
}

function returnAfterSignIn(): void {
  const url = new URL(location.href)
  url.searchParams.delete('account')
  url.searchParams.set('play', '1')
  location.replace(url.href)
}

function returnAfterSignOut(): void {
  clearOnlineScreen()
  location.replace(location.pathname)
}

function showsWelcome(): boolean {
  const parameters = new URLSearchParams(location.search)
  return !nativeApp && challengeToken(location.hash) === null
    && !['play', 'account', 'room', 'lan'].some(key => parameters.has(key))
}

export function RootApp() {
  const locale = useLocale()
  useEffect(() => {
    document.documentElement.lang = locale
    document.querySelector('meta[name="description"]')?.setAttribute('content', t('Chơi cờ Caro với bạn bè trên cùng máy hoặc đấu AI, kể cả khi mất mạng.'))
  }, [locale])
  const [welcome, setWelcome] = useState(showsWelcome)
  useEffect(() => {
    if (!welcome) return
    const updatePage = () => setWelcome(showsWelcome())
    window.addEventListener('hashchange', updatePage)
    return () => window.removeEventListener('hashchange', updatePage)
  }, [welcome])

  return welcome ? <WelcomePage /> : <GameApp />
}

function GameApp() {
  const serverOrigin = useServerOrigin()
  const { access, requireLogin } = useGameAccess(serverOrigin)
  const [online, setOnline] = useState(initialScreen)
  const [token, setToken] = useState(() => challengeToken(location.hash))
  const [invitation, setInvitation] = useState(initialInvitation)
  const [pendingInvite, setPendingInvite] = useState<{ code: string; server: string } | null>(null)
  const [inviteError, setInviteError] = useState(false)
  useEffect(() => {
    const syncChallenge = () => setToken(challengeToken(location.hash))
    window.addEventListener('hashchange', syncChallenge)
    return () => window.removeEventListener('hashchange', syncChallenge)
  }, [])
  function openOnline(): void {
    rememberOnlineScreen()
    setOnline(true)
  }
  function leaveOnline(): void {
    clearOnlineScreen()
    const url = new URL(location.href)
    url.searchParams.delete('room')
    url.searchParams.delete('lan')
    url.searchParams.set('play', '1')
    history.replaceState(null, '', url)
    setInvitation(null)
    setOnline(false)
  }

  const showInvitation = useCallback((invite: RoomInvitation) => {
    const url = new URL(location.href)
    url.search = ''
    url.hash = ''
    url.searchParams.set('room', invite.code)
    history.replaceState(null, '', url)
    setToken(null)
    setInvitation(invite)
    rememberOnlineScreen()
    setOnline(true)
  }, [])

  const openInvitation = useCallback((invite: RoomInvitation) => {
    if (invite.server !== null) {
      const server = parseServerOrigin(invite.server)
      if (!server) {
        setInviteError(true)
        return
      }
      if (server !== useServerOrigin.getState()) {
        setPendingInvite({ code: invite.code, server })
        return
      }
    }
    showInvitation(invite)
  }, [showInvitation])

  useEffect(() => {
    if (!nativeApp) return
    let disposed = false
    let receivedEvent = false
    function openUrl(value: string): void {
      const invite = parseRoomInvitation(value)
      if (invite) {
        openInvitation(invite)
        return
      }
      try {
        const external = new URL(value)
        if (!['http:', 'https:'].includes(external.protocol) || external.username || external.password) return
        const puzzle = challengeToken(external.hash)
        if (puzzle === null) return
        const local = new URL(location.href)
        local.search = ''
        local.hash = external.hash
        history.replaceState(null, '', local)
        setToken(puzzle)
      } catch { /* Ignore URLs outside Caro's invite routes. */ }
    }
    const listener = CapacitorApp.addListener('appUrlOpen', ({ url }) => {
      if (disposed) return
      receivedEvent = true
      openUrl(url)
    })
    void listener.then(async () => {
      const launch = await CapacitorApp.getLaunchUrl()
      if (!disposed && !receivedEvent && launch?.url) openUrl(launch.url)
    }).catch(() => { /* Caro can still open an invitation pasted into the lobby. */ })
    return () => {
      disposed = true
      void listener.then(handle => handle.remove()).catch(() => {})
    }
  }, [openInvitation])

  let screen
  if (access === 'checking') screen = <main className="app" role="status">{t("Đang kiểm tra phiên…")}</main>
  else if (access !== 'signed-in' || new URLSearchParams(location.search).has('account')) {
    screen = <Suspense fallback={<main className="app">{t("Đang mở tài khoản…")}</main>}>
      <AccountPage key={serverOrigin} onSignedIn={returnAfterSignIn} onSignedOut={nativeApp ? requireLogin : returnAfterSignOut}
        loginRequired={access !== 'signed-in'} serverUnavailable={access === 'unreachable'} />
    </Suspense>
  } else if (token !== null) screen = <ChallengePage key={token} token={token} />
  else if (online) {
    screen = <Suspense fallback={<main className="app online-loading">{t("Đang mở sảnh online…")}</main>}>
      <OnlineApp key={serverOrigin} exit={leaveOnline} invitation={invitation} openInvitation={openInvitation} onSessionExpired={requireLogin} />
    </Suspense>
  } else screen = <App openOnline={cudaOrigin ? undefined : openOnline} />

  return <>{screen}
    {pendingInvite && <Dialog className="server-invite-dialog" name={t('Đổi máy chủ để mở lời mời?')} close={() => setPendingInvite(null)}>
      <div className="form-stack">
        <p>{t('Phòng {code} trên máy chủ', { code: pendingInvite.code })} <strong>{pendingInvite.server}</strong></p>
        {serverOrigin && <p>{t('Đổi máy chủ sẽ ngắt kết nối online hiện tại.')}</p>}
        <button className="primary" type="button" onClick={() => {
          saveServerOrigin(pendingInvite.server)
          showInvitation(pendingInvite)
          setPendingInvite(null)
        }}>{t('Dùng máy chủ này')}</button>
      </div>
    </Dialog>}
    {inviteError && <Dialog className="server-invite-dialog" name={t('Không mở được lời mời')} close={() => setInviteError(false)}>
      <p>{t('Địa chỉ máy chủ chưa hợp lệ.')}</p>
    </Dialog>}
  </>
}
