import { randomBytes, randomUUID } from 'node:crypto'
import { io } from 'socket.io-client'
import type { Socket } from 'socket.io-client'
import { expect, it } from 'vitest'
import { Timeline, defaultConfig } from '@caro/game-core'
import { onlineSyncSchema, socialSchema, turnDuelStateSchema } from '@caro/shared-types/online'
import { openRepository } from '../src/repository.js'
import { openQueue } from '../src/queue.js'
import { gameServer } from '../src/app.js'

const url = process.env.CARO_AUTH_TEST_DATABASE_URL
const path = '/api/caro/turn-duel'

it.skipIf(!url)('authorizes a saved puzzle, hides picks through reconnect and releases both players on reveal or timeout', async () => {
  const repo = await openRepository(url)
  let now = Date.now()
  const app = await gameServer({ repository: repo, queue: await openQueue(undefined), clock: () => now })
  const address = await app.listen({ port: 0, host: '127.0.0.1' })
  const db = repo.database!
  const emails: string[] = []
  const sockets: Socket[] = []
  const matchId = randomUUID()

  async function register() {
    const email = randomUUID() + '@example.test'
    emails.push(email)
    const username = 'Turn ' + randomBytes(8).toString('hex').replace(/\d/g, d => 'abcdefghij'.charAt(Number(d)))
    const response = await app.inject({ method: 'POST', url: '/api/caro/auth/register',
      payload: { username, email, password: randomBytes(14).toString('hex') } })
    expect(response.statusCode).toBe(201)
    const headers = { cookie: String(response.headers['set-cookie']).split(';')[0]! }
    const socket = io(address, { autoConnect: false, reconnection: false, transports: ['websocket'], extraHeaders: headers })
    sockets.push(socket)
    const connect = () => new Promise<string>((resolve, reject) => {
      socket.once('connect_error', reject)
      socket.once('caro:sync', (message: unknown) => resolve(onlineSyncSchema.parse(message).profile.id))
      socket.connect()
    })
    const id = await connect()
    return { username, id, socket, connect,
      friends: (payload: object) => app.inject({ method: 'POST', url: '/api/caro/friends', headers, payload }),
      list: async () => socialSchema.parse((await app.inject({ url: '/api/caro/friends', headers })).json()).entries,
      send: (payload: object) => app.inject({ method: 'POST', url: path, headers, payload }),
      state: async () => turnDuelStateSchema.parse((await app.inject({ url: path, headers })).json()).duel,
    }
  }
  try {
    const a = await register()
    const b = await register()
    const c = await register()
    const line = new Timeline(defaultConfig, now - 1000)
    for (const cell of 'H8 E4 J9 E5 H10 E6 K5 E7 M12 E8'.split(' ')) {
      expect(line.dispatch({ type: 'place', at: line.state.lastEventAt + 1, actor: line.state.turn!.seat,
        row: Number(cell.slice(1)) - 1, col: cell.charCodeAt(0) - 65 }).ok).toBe(true)
    }
    await repo.finish({ id: matchId, mode: 'ranked', code: 'ABC234', first: a.id, second: c.id,
      record: line.record(), endedAt: now, result: { winner: 'second', reason: 'five' } })
    const score = await repo.get(a.id)
    expect((await app.inject(path)).statusCode).toBe(401)
    expect((await a.friends({ type: 'request', username: b.username })).statusCode).toBe(200)
    const friendshipId = (await b.list())[0]!.id
    const invite = { type: 'invite', matchId, friendshipId, prefixLength: 6 }
    expect((await a.send(invite)).statusCode).toBe(403)
    expect((await b.friends({ type: 'accept', id: friendshipId })).statusCode).toBe(200)
    expect((await b.send(invite)).statusCode).toBe(404) // b never played that match
    expect((await a.send({ ...invite, prefixLength: 7 })).statusCode).toBe(409)
    const notified = new Promise<void>(resolve => b.socket.once('caro:turn-duel', () => resolve()))
    expect((await a.send(invite)).statusCode).toBe(200)
    await notified
    const incoming = await b.state()
    expect(incoming).toMatchObject({ phase: 'pending', side: 'received', peer: a.username, prefix: null })
    const id = incoming!.id
    const accept = { type: 'accept', id }
    expect((await a.send(accept)).statusCode).toBe(403)
    expect(await c.state()).toBeNull()
    expect((await c.send(accept)).statusCode).toBe(409)
    expect((await b.send(accept)).statusCode).toBe(200)
    expect(await b.state()).toMatchObject({ phase: 'playing', deadline: now + 45_000,
      prefix: { commands: line.record().commands.slice(0, 6) } })
    expect(await a.socket.timeout(2000).emitWithAck('caro:command', { type: 'queue', enabled: true }))
      .toEqual({ ok: false, error: 'busy' })
    const pick = { type: 'pick', id, move: { row: 6, col: 4 } }
    const missed = { ...pick, move: { row: 4, col: 10 } }
    expect((await a.send({ ...pick, move: { row: 3, col: 4 } })).statusCode).toBe(409)
    expect((await a.send(pick)).statusCode).toBe(200)
    const solves = () => db.query<{ total: number }>('SELECT COUNT(*) AS total FROM dbo.solved_turn_duels WHERE matchId=?', matchId)
    expect(await solves()).toEqual([{ total: 0 }])
    a.socket.disconnect()
    expect(await b.state()).toMatchObject({ locked: false, other: null, otherVerdict: null })
    expect(await a.connect()).toBe(a.id)
    expect(await a.state()).toMatchObject({ locked: true, mine: pick.move, mineVerdict: null, other: null })
    expect((await a.send(pick)).statusCode).toBe(200)
    expect((await a.send(missed)).statusCode).toBe(409)
    expect((await b.send(missed)).statusCode).toBe(200)
    expect(await solves()).toEqual([{ total: 1 }])
    expect(await a.state()).toMatchObject({ phase: 'revealed', mineVerdict: 'blocked', other: missed.move, otherVerdict: 'threat' })
    expect((await a.send({ type: 'dismiss', id })).statusCode).toBe(200)
    expect(await a.state()).toBeNull()
    expect(await b.state()).toMatchObject({ mineVerdict: 'threat', other: pick.move, otherVerdict: 'blocked' })
    expect((await b.send({ type: 'dismiss', id })).statusCode).toBe(200)

    expect((await a.send(invite)).statusCode).toBe(200)
    const next = (await b.state())!.id
    expect((await b.send({ ...accept, id: next })).statusCode).toBe(200)
    expect((await a.send({ ...pick, id: next })).statusCode).toBe(200)
    now += 45_000
    expect((await b.send({ ...missed, id: next })).statusCode).toBe(409)
    expect(await b.state()).toMatchObject({ phase: 'revealed', mine: null, mineVerdict: null, otherVerdict: 'blocked' })
    now += 120_000
    expect(await a.state()).toBeNull()
    expect((await a.send(invite)).statusCode).toBe(200)
    now += 60_000
    expect(await b.state()).toBeNull()
    expect(await repo.get(a.id)).toEqual(score)
  } finally {
    for (const socket of sockets) socket.disconnect()
    await db.query('DELETE FROM dbo.matches WHERE id=?', matchId)
    for (const email of emails) {
      await db.query('DELETE f FROM dbo.friendships f JOIN dbo.users u ON u.id IN (f.userA,f.userB) WHERE u.email=?', email)
      await db.query('DELETE FROM dbo.users WHERE email=?', email)
    }
    await app.close()
  }
}, 20_000)
