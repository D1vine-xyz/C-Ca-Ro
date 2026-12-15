import { describe, expect, it } from 'vitest'
import { appRoomInvitation, externalWebInvitation, localInviteHost, parseRoomInvitation, webRoomInvitation } from '../src/room-invitation'

describe('room invitations', () => {
  it('keeps the same room code across the browser, app handoff and code entry', () => {
    const web = webRoomInvitation('http://192.168.1.20:4190/?account=1', 'T9X7M2')
    expect(web).toBe('http://192.168.1.20:4190/?room=T9X7M2')
    const invite = { code: 'T9X7M2', server: 'http://192.168.1.20:4190' }
    expect(parseRoomInvitation(web)).toEqual(invite)
    expect(parseRoomInvitation(appRoomInvitation(web, invite.code))).toEqual(invite)
    expect(parseRoomInvitation(' t9x7m2 ')).toEqual({ code: 'T9X7M2', server: null })
  })

  it.each([
    'AB0DE1',
    'https://player:secret@example.com/?room=T9X7M2',
    'https://example.com/?room=T9X7M2&room=T9X7M3',
    'caro://settings?room=T9X7M2',
    'caro://join/other?room=T9X7M2',
    'caro://join?room=T9X7M2&server=A&server=B',
    'ftp://example.com/?room=T9X7M2',
  ])('rejects an invalid link %s', value => {
    expect(parseRoomInvitation(value)).toBeNull()
  })

  it('distinguishes emulator and loopback aliases from shareable hostnames', () => {
    expect(localInviteHost(new URL('http://10.0.2.2:4190/'))).toBe(true)
    expect(localInviteHost(new URL('http://127.0.0.1:4190/'))).toBe(true)
    expect(localInviteHost(new URL('http://192.168.1.20:4190/'))).toBe(false)
  })

  it('opens a pasted web invitation on its own server while accepting local codes and aliases', () => {
    const origin = 'http://127.0.0.1:4192'
    const publicUrl = 'http://192.168.1.20:4192/'
    const external = 'http://192.168.1.20:4193/caro/?room=T9X7M2'
    expect(externalWebInvitation(` ${external} `, origin, publicUrl)).toBe(external)
    expect(externalWebInvitation(webRoomInvitation(origin, 'T9X7M2'), origin, publicUrl)).toBeNull()
    expect(externalWebInvitation(webRoomInvitation(publicUrl, 'T9X7M2'), origin, publicUrl)).toBeNull()
    expect(externalWebInvitation('T9X7M2', origin, publicUrl)).toBeNull()
    expect(externalWebInvitation('https://player:secret@example.com/?room=T9X7M2', origin, publicUrl)).toBeNull()
    expect(externalWebInvitation('caro://join?room=T9X7M2&server=https://example.com', origin, publicUrl)).toBeNull()
  })
})
