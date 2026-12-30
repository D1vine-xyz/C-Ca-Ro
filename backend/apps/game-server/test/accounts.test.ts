import { randomBytes, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it, describe, vi } from 'vitest'
import { accountResponseSchema, nativeAccountResponseSchema, onlineSyncSchema } from '@caro/shared-types/online'
import { io } from 'socket.io-client'
import { Timeline } from '@caro/game-core'
import { tokenDigest } from '../src/accounts.js'
import { gameServer } from '../src/app.js'
import { matchPage, matchRecord, matchSummary, playerStats } from '../src/history.js'
import { openQueue } from '../src/queue.js'
import { openRepository } from '../src/repository.js'

async function legacyGuest(repo: Awaited<ReturnType<typeof openRepository>>) {
  const id = randomUUID()
  const token = randomBytes(32).toString('base64url')
  await repo.create({ id, username: 'QA_' + id.slice(0, 16), eloRating: 1200, wins: 0, losses: 0, draws: 0 }, tokenDigest(token))
  return { id, token }
}

const url = process.env.CARO_AUTH_TEST_DATABASE_URL
describe.skipIf(!url)('accounts in Microsoft SQL Server', () => {
  let app: Awaited<ReturnType<typeof gameServer>>
  let repo: Awaited<ReturnType<typeof openRepository>>
  let guestId: string | undefined
  beforeAll(async () => {
    repo = await openRepository(url)
    app = await gameServer({ repository: repo, queue: await openQueue(undefined) })
  })
  afterAll(async () => {
    try {
      if (guestId) await repo.database?.query('DELETE FROM dbo.users WHERE id=?', guestId)
    } finally { await app?.close() }
  })
  it('upgrades the same guest, protects credentials, logs in and revokes the session', async () => {
    const guest = await legacyGuest(repo)
    guestId = guest.id
    await repo.database!.query('UPDATE dbo.users SET eloRating=1250,wins=3 WHERE id=?', guestId)
    const key = randomUUID().slice(0, 8)
    const letters = key.replace(/\d/g, digit => String.fromCharCode(103 + Number(digit)))
    const username = 'Guest_ Mèo Caro! ' + letters
    const email = 'qa_' + key + '@example.test'
    const password = randomBytes(20).toString('hex')
    const post = (action: string, payload: Record<string, string>, cookie = '') => app.inject({
      method: 'POST', url: '/api/caro/auth/' + action, payload, headers: { cookie },
    })
    for (const invalidName of ['Caro 123', 'Mèo 🐱', 'Caro ❤️']) {
      expect((await post('register', { email, username: invalidName, password, guestToken: guest.token })).statusCode).toBe(400)
    }
    const registered = await post('register', { email, username: ' ' + username + ' ', password, guestToken: guest.token })
    expect(registered.statusCode).toBe(201)
    expect(registered.headers['set-cookie']).toContain('HttpOnly')
    const [user] = await repo.database!.query<{passwordHash:string}>('SELECT LOWER(CONVERT(char(36),id)) AS id,username,isGuest,wins,eloRating,passwordHash FROM dbo.users WHERE email=?', email)
    if (!user) throw new Error('Missing account')
    expect(user).toMatchObject({ id: guestId, username, isGuest: false, wins: 3, eloRating: 1250 })
    expect(user.passwordHash).toBeTruthy()
    expect(user.passwordHash).not.toContain(password)
    for (const [candidate, fields] of [
      [{ email, username, password }, ['username', 'email']],
      [{ email, username: 'QA_' + letters + '_alt', password }, ['email']],
      [{ email: 'alt_' + email, username, password }, ['username']],
    ] as const) {
      const conflict = await post('register', candidate)
      expect(conflict.statusCode).toBe(409)
      expect(conflict.json()).toEqual({ error: 'account-conflict', fields })
    }
    expect((await post('login', { email, password: 'wrong-password' })).statusCode).toBe(401)
    const loggedIn = await post('login', { email: email.toUpperCase(), password })
    expect(loggedIn.statusCode).toBe(200)
    const cookie = String(loggedIn.headers['set-cookie']).split(';')[0]!
    const session = async () => accountResponseSchema.parse((await app.inject({ url: '/api/caro/auth/session', headers: { cookie } })).json()).account
    expect(await session()).toEqual({ email, username })
    const newName = 'Mèo Đổi Tên! ' + letters
    const rename = (name: string, sessionCookie: string) => app.inject({
      method: 'PATCH', url: '/api/caro/auth/profile', payload: { username: name }, headers: { cookie: sessionCookie },
    })
    expect((await rename(newName, '')).statusCode).toBe(401)
    expect((await rename('Name123', cookie)).statusCode).toBe(400)
    expect(await session()).toEqual({ email, username })
    const updated = await rename(newName, cookie)
    expect(updated.statusCode).toBe(200)
    expect(await session()).toEqual({ email, username: newName })
    expect(await repo.database!.query('SELECT 1 AS saved FROM dbo.users WHERE id=? AND username=?', guestId, newName)).toEqual([{ saved: 1 }])
    expect((await post('logout', {}, cookie)).statusCode).toBe(200)
    expect(await session()).toBeNull()
  })

  it('keeps previously saved names that differ only by emoji distinct', async () => {
    const key = randomUUID().slice(0, 12)
    const entries = ['😺', '🚀'].map(emoji => ({
      id: randomUUID(), username: 'QA ' + key + ' ' + emoji, eloRating: 1200, wins: 0, losses: 0, draws: 0,
    }))
    const createdIds: string[] = []
    try {
      for (const entry of entries) {
        const hash = randomBytes(32).toString('hex')
        await repo.create(entry, hash)
        createdIds.push(entry.id)
        expect(await repo.verify(hash)).toEqual(entry)
      }
    } finally {
      for (const id of createdIds) await repo.database?.query('DELETE FROM dbo.users WHERE id=?', id)
    }
  })

  it('uses the same revocable SQL session for native REST and WebSocket', async () => {
    const origin = 'capacitor://localhost'
    const key = randomUUID()
    const email = 'native_' + key + '@example.test'
    const username = 'App ' + key.slice(0, 12).replace(/\d/g, digit => String.fromCharCode(97 + Number(digit)))
    const password = randomBytes(18).toString('hex')
    const headers = { origin, 'x-caro-session': 'bearer' }
    const address = await app.listen({ host: '127.0.0.1', port: 0 })
    const socket = io(address, { autoConnect: false, reconnection: false, transports: ['websocket'], extraHeaders: { origin } })
    try {
      const registered = await app.inject({ method: 'POST', url: '/api/caro/auth/register', headers, payload: { email, password, username } })
      expect(registered.statusCode).toBe(201)
      expect(registered.headers['set-cookie']).toBeUndefined()
      const signup = nativeAccountResponseSchema.parse(registered.json())
      const login = await app.inject({ method: 'POST', url: '/api/caro/auth/login', headers, payload: { email, password } })
      const { sessionToken } = nativeAccountResponseSchema.parse(login.json())
      expect(login.headers['set-cookie']).toBeUndefined()
      expect(sessionToken).not.toBe(signup.sessionToken)
      const authorization = 'Bearer ' + sessionToken
      const session = async (headers: Record<string, string>) => accountResponseSchema.parse(
        (await app.inject({ url: '/api/caro/auth/session', headers })).json()).account
      expect(await session({ origin, authorization })).toEqual({ email, username })
      expect(await session({ origin, cookie: 'caro_session=' + sessionToken })).toBeNull()
      expect(await session({ authorization: 'invalid', cookie: 'caro_session=' + sessionToken })).toBeNull()
      socket.auth = { sessionToken }
      const sync = new Promise<unknown>(resolve => socket.once('caro:sync', resolve))
      socket.connect()
      const snapshot = await sync
      expect(onlineSyncSchema.parse(snapshot).profile.username).toBe(username)
      const disconnected = new Promise<void>(resolve => socket.once('disconnect', () => resolve()))
      const logout = await app.inject({ method: 'POST', url: '/api/caro/auth/logout', headers: { origin, authorization }, payload: {} })
      expect(logout.statusCode).toBe(200)
      await disconnected
      expect(await session({ origin, authorization })).toBeNull()
      const guest = await legacyGuest(repo)
      try {
        for (const auth of [{}, { token: guest.token }, { sessionToken }]) {
          socket.auth = auth
          const failure = new Promise<Error>(resolve => socket.once('connect_error', resolve))
          socket.connect()
          expect(await failure).toMatchObject({ message: 'invalid-session' })
        }
      } finally { await repo.database!.query('DELETE FROM dbo.users WHERE id=?', guest.id) }
    } finally {
      socket.disconnect()
      await repo.database!.query('DELETE FROM dbo.users WHERE email=?', email)
    }
  })

  it('rotates single-use recovery codes, requires the password and invalidates all sessions', async () => {
    const email = randomUUID() + '@example.test'
    const username = 'Code ' + randomBytes(8).toString('hex').replace(/\d/g, d => 'abcdefghij'.charAt(Number(d)))
    const password = randomBytes(12).toString('hex')
    const next = randomBytes(13).toString('hex')
    const post = (action: string, payload: Record<string,string>, cookie = '') => app.inject({
      method: 'POST', url: '/api/caro/auth/' + action, payload, headers: { cookie },
    })
    try {
      const registered = await post('register', { email, username, password })
      const cookie = String(registered.headers['set-cookie']).split(';')[0]!
      const other = String((await post('login', { email, password })).headers['set-cookie']).split(';')[0]!
      expect((await post('recovery-code', { password })).statusCode).toBe(401)
      expect((await post('recovery-code', { password: next }, cookie)).statusCode).toBe(401)
      const issue = async () => (await post('recovery-code', { password }, cookie)).json<{code: string}>().code
      const old = await issue()
      const code = await issue()
      expect(code).toMatch(/^[A-F0-9]{32}$/)
      const reset = (value: string) => post('reset-password', { email, code: value, password: next })
      expect((await reset(old)).statusCode).toBe(400)
      const results = await Promise.all([reset(code), reset(code)])
      expect(results.map(r => r.statusCode).sort()).toEqual([200, 400])
      for (const value of [cookie, other]) {
        expect((await app.inject({ url: '/api/caro/auth/session', headers: { cookie: value } })).json()).toEqual({ account: null })
      }
      expect((await post('login', { email, password })).statusCode).toBe(401)
      expect((await post('login', { email, password: next })).statusCode).toBe(200)
    } finally { await repo.database!.query('DELETE FROM dbo.users WHERE email=?', email) }
  })

  it('issues expiring mail codes with indistinguishable replies and no external network', async () => {
    const email = randomUUID() + '@example.test'
    const password = randomBytes(12).toString('hex')
    const username = 'Mail ' + randomBytes(8).toString('hex').replace(/\d/g, d => 'abcdefghij'.charAt(Number(d)))
    const outbox: string[] = []
    vi.stubEnv('CARO_RESEND_API_KEY', 'test-only')
    vi.stubEnv('CARO_MAIL_FROM', 'sender@example.test')
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      const message = JSON.parse(String(init.body)) as { text: string; to: string[] }
      if (message.to[0] === email) outbox.push(message.text.split('\n')[3]!)
      return Response.json({ id: 'test' })
    })
    const post = (action: string, payload: Record<string, string>) =>
      app.inject({ method: 'POST', url: '/api/caro/auth/' + action, payload })
    try {
      expect((await post('register', { email, username, password })).statusCode).toBe(201)
      const absent = await post('forgot-password', { email: randomUUID() + '@example.test' })
      const existing = await post('forgot-password', { email })
      expect(existing.statusCode).toBe(202)
      expect(existing.body).toBe(absent.body)
      expect(existing.json()).toEqual({ ok: true })
      await vi.waitFor(() => expect(outbox.length).toBe(1))
      await repo.database!.query(`UPDATE r SET issuedAt=DATEADD(hour,-1,SYSUTCDATETIME()),
        expiresAt=DATEADD(minute,-5,SYSUTCDATETIME()) FROM dbo.account_recovery r
        JOIN dbo.users u ON u.id=r.userId WHERE u.email=?`, email)
      expect((await post('reset-password', { email, code: outbox[0]!, password })).statusCode).toBe(400)
      await post('forgot-password', { email })
      await vi.waitFor(() => expect(outbox.length).toBe(2))
      expect((await post('reset-password', { email, code: outbox[1]!, password })).statusCode).toBe(200)
    } finally {
      vi.unstubAllEnvs()
      vi.unstubAllGlobals()
      await repo.database!.query('DELETE FROM dbo.users WHERE email=?', email)
    }
  })

  it('records ranked results once and stores a draw without a winner', async () => {
    const db = repo.database!
    const makeGuest = () => {
      const id = randomUUID()
      return { id, username: 'QA_' + id.slice(0, 12), eloRating: 1200, wins: 0, losses: 0, draws: 0 }
    }
    const first = makeGuest()
    const second = makeGuest()
    const match = { id: randomUUID(), code: 'ABCDEF', mode: 'ranked', first: first.id,
      second: second.id, record: new Timeline().record(), endedAt: Date.now(),
      result: { winner: 'first', reason: 'resign' } } as const
    const draw = { ...match, endedAt: match.endedAt + 1000, id: randomUUID(), result: { winner: null, reason: 'agreement' } } as const
    try {
      for (const guest of [first, second]) await repo.create(guest, randomBytes(32).toString('hex'))
      await repo.finish(match)
      const [winner] = await repo.finish(match)
      expect(winner).toMatchObject({ id: first.id, wins: 1, eloRating: 1216 })
      const players = await repo.finish(draw)
      expect(players.map(player => player.draws)).toEqual([1, 1])
      const [row] = await db.query<{winnerId: string | null; record: string}>(
        'SELECT winnerId,record FROM dbo.matches WHERE id=?', draw.id)
      expect(row?.winnerId).toBeNull()
      expect(JSON.parse(row!.record)).toEqual(draw.record)
      const outsider = randomUUID()
      expect((await app.inject('/api/caro/matches')).statusCode).toBe(401)
      expect((await app.inject('/api/caro/matches/' + match.id)).statusCode).toBe(401)
      expect((await app.inject('/api/caro/matches/' + match.id + '/summary')).statusCode).toBe(401)
      expect(await matchSummary(db, outsider, match.id)).toBeNull()
      expect(await matchSummary(db, first.id, match.id)).toEqual({ firstAvatar: null, secondAvatar: null, delta: 16, after: 1216 })
      expect(await matchSummary(db, second.id, draw.id)).toMatchObject({ delta: 1, after: 1185 })
      expect((await app.inject('/api/caro/stats')).statusCode).toBe(401)
      const stats = await playerStats(db, first.id, { mode: 'ranked', period: '30' })
      // The 1216 player gives back one point on the draw against 1184.
      expect(stats).toMatchObject({ wins: 1, losses: 0, draws: 1, best: 1, delta: 15 })
      expect(stats.streak).toBe(stats.recent.startsWith('W') ? 1 : 0)
      expect(stats.peak).toBe(1216)
      expect(stats.trend.map(x => x.rating)).toEqual([1215, 1216])
      expect(stats.sides).toEqual([{ stone: 1, wins: 1, total: 2 }])
      expect(stats.rivals).toEqual([{ username: second.username, wins: 1, draws: 1, total: 2 }])
      expect((await playerStats(db, second.id, { mode: 'all', period: '7' })).sides)
        .toEqual([{ stone: 2, wins: 0, total: 2 }])
      expect(await playerStats(db, second.id, { mode: 'all', period: 'all' })).toMatchObject({
        wins: 0, losses: 1, draws: 1, best: 0, streak: 0, delta: -15,
      })
      expect(await playerStats(db, first.id, { mode: 'private', period: 'all' })).toMatchObject({ recent: '', best: 0 })
      const firstPage = await matchPage(db, first.id)
      expect(firstPage.items).toHaveLength(2)
      expect(firstPage.items.find(item => item.id === match.id)).toMatchObject({
        opponent: second.username, outcome: 'win', delta: 16,
      })
      const secondPage = await matchPage(db, second.id)
      expect(secondPage.items.find(item => item.id === match.id)).toMatchObject({ outcome: 'loss', delta: -16 })
      expect((await matchPage(db, second.id, secondPage.items[0]!.id)).items).toEqual(secondPage.items.slice(1))
      expect((await matchPage(db, outsider)).items).toEqual([])
      expect(await matchRecord(db, second.id, draw.id)).toEqual(draw.record)
      expect(await matchRecord(db, outsider, draw.id)).toBeNull()
    } finally {
      await db.query('DELETE FROM dbo.matches WHERE id IN (?,?)', match.id, draw.id)
      await db.query('DELETE FROM dbo.users WHERE id IN (?,?)', first.id, second.id)
    }
  })
})
