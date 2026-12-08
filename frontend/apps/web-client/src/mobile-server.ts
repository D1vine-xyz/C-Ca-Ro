import { Capacitor, registerPlugin } from '@capacitor/core'
import { tokenSchema } from '@caro/shared-types/online'
import { create } from 'zustand'

export const nativeApp = Capacitor.isNativePlatform()
export const debugHttp = import.meta.env.VITE_CARO_ALLOW_HTTP === '1'

const serverKey = 'caro-mobile-server'
const webGuestKey = 'caro-online-guest'

interface SecureStorage {
  get(options: { key: string }): Promise<{ value: string | null }>
  set(options: { key: string; value: string }): Promise<void>
  remove(options: { key: string }): Promise<void>
}

const secureStorage = registerPlugin<SecureStorage>('CaroSecureStorage')

function localAddress(host: string): boolean {
  if (host === 'localhost' || host === '[::1]') return true
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(host)) return false
  const [first, second] = host.split('.').map(Number)
  return first === 127 || first === 10 || (first === 172 && second !== undefined && second >= 16 && second <= 31)
    || (first === 192 && second === 168)
}

export function parseServerOrigin(value: string, allowLocalHttp = debugHttp): string | null {
  try {
    const url = new URL(value.trim())
    if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null
    if (url.protocol === 'https:' || (allowLocalHttp && url.protocol === 'http:' && localAddress(url.hostname))) return url.origin
  } catch { /* The settings form reports invalid addresses. */ }
  return null
}

function initialServer(): string | null {
  if (!nativeApp) return null
  const fallback = parseServerOrigin(import.meta.env.VITE_CARO_SERVER_URL ?? '')
  try {
    const stored = localStorage.getItem(serverKey)
    return stored === null ? fallback : parseServerOrigin(stored)
  } catch { return fallback }
}

export const useServerOrigin = create<string | null>(initialServer)

export function saveServerOrigin(origin: string | null): void {
  try { localStorage.setItem(serverKey, origin ?? '') } catch { /* The address still applies for this run. */ }
  useServerOrigin.setState(origin, true)
}

type Identity = 'session' | 'guest'

export async function loadIdentity(kind: Identity, origin = useServerOrigin.getState()): Promise<string | undefined> {
  let value: string | null
  if (nativeApp) {
    if (!origin) return undefined
    const stored = await secureStorage.get({ key: `${kind}:${origin}` })
    value = stored.value
  } else {
    if (kind === 'session') return undefined
    try { value = sessionStorage.getItem(webGuestKey) } catch { return undefined }
  }
  const token = tokenSchema.safeParse(value)
  return token.success ? token.data : undefined
}

export async function saveIdentity(kind: Identity, value: string | null, origin = useServerOrigin.getState()): Promise<void> {
  if (nativeApp) {
    if (!origin) return
    const key = `${kind}:${origin}`
    if (value) await secureStorage.set({ key, value })
    else await secureStorage.remove({ key })
  } else if (kind === 'guest') {
    try {
      if (value) sessionStorage.setItem(webGuestKey, value)
      else sessionStorage.removeItem(webGuestKey)
    } catch { /* Existing web sessions can continue without session storage. */ }
  }
}

export async function apiFetch(path: `/api/caro/${string}`, init: RequestInit = {}, options: {
  origin?: string | null
  signIn?: boolean
  authenticated?: boolean
} = {}): Promise<Response> {
  if (!nativeApp) return fetch(path, init)
  const origin = options.origin === undefined ? useServerOrigin.getState() : options.origin
  if (!origin) throw new Error('Caro server address is missing')
  const headers = new Headers(init.headers)
  if (options.signIn) headers.set('X-Caro-Session', 'bearer')
  if (options.authenticated) {
    const session = await loadIdentity('session', origin)
    if (session) headers.set('Authorization', `Bearer ${session}`)
  }
  return fetch(origin + path, { ...init, headers, credentials: 'omit', redirect: 'error' })
}
