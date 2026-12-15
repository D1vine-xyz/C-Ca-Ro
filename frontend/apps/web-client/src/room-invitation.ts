import { roomCodeSchema } from '@caro/shared-types/online'

export interface RoomInvitation {
  code: string
  server: string | null
}

export function roomCode(value: unknown): string | null {
  const result = roomCodeSchema.safeParse(value)
  return result.success ? result.data : null
}

export function parseRoomInvitation(value: string): RoomInvitation | null {
  const normalized = value.trim()
  const direct = roomCode(normalized)
  if (direct) return { code: direct, server: null }
  try {
    const url = new URL(normalized)
    if (url.username || url.password || url.searchParams.getAll('room').length !== 1) return null
    const code = roomCode(url.searchParams.get('room'))
    if (!code) return null
    if (url.protocol === 'http:' || url.protocol === 'https:') return { code, server: url.origin }
    if (url.protocol === 'caro:' && url.hostname === 'join' && !url.port && !url.hash
        && (url.pathname === '' || url.pathname === '/') && url.searchParams.getAll('server').length <= 1) {
      return { code, server: url.searchParams.get('server') }
    }
  } catch { /* A malformed invitation cannot open a room. */ }
  return null
}

export function webRoomInvitation(base: string, code: string): string {
  const url = new URL('./', base)
  url.searchParams.set('room', code)
  return url.href
}

export function externalWebInvitation(value: string, currentOrigin: string, inviteBase: string): string | null {
  const invitation = parseRoomInvitation(value)
  if (!invitation?.server) return null

  const url = new URL(value)
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  if (url.origin === currentOrigin || url.origin === new URL(inviteBase).origin) return null
  return url.href
}

export function appRoomInvitation(web: string, code: string): string {
  const parameters = new URLSearchParams({ room: code, server: new URL(web).origin })
  return `caro://join?${parameters.toString()}`
}

export function localInviteHost(url: URL): boolean {
  const host = url.hostname
  return host === 'localhost' || host === '[::1]' || /^127(?:\.\d+){3}$/.test(host) || host === '10.0.2.2' || host === '10.0.3.2'
}
